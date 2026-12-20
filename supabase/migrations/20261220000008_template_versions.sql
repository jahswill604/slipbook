-- Phase 5, task 2e: approved template versions and the audited approve_template function.
--
-- A version is one approved invoice template definition. Approving is the owner's
-- decision, never the AI's: nothing in this migration reads or writes the AI result
-- directly. The app validates the definition against the definition schema first
-- (the real content check); the database enforces the rules that must hold even if a
-- client calls the function directly:
--
--   * owner only, vendor not suspended, vendor taken from the arguments and checked
--     against the caller's ownership, never trusted from the definition
--   * the analysis run, when given, belongs to the same vendor and succeeded
--   * every flagged item (needs confirmation, inferred, or confidence below 0.7)
--     must be listed as confirmed, otherwise approval is refused
--   * versions are numbered per vendor (1, 2, 3 ...), one active at a time; approving
--     a new version marks the previous active one superseded in the same transaction
--   * an approved definition never changes. Only status and superseded_at can change.
--
-- The definition holds layout only, no customer data. Audit entries hold ids and
-- counts, never the definition.
--
-- Limit: at most 20 approvals per vendor in 24 hours.

create table public.template_versions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  version_number int not null check (version_number >= 1),
  status text not null default 'active' check (status in ('active', 'superseded')),
  definition jsonb not null check (
    jsonb_typeof(definition) = 'object' and pg_column_size(definition) <= 200000
  ),
  schema_version int not null default 1 check (schema_version >= 1),
  -- Null for the standard layout (no analysis) and after the run's sample is erased.
  source_run_id uuid references public.template_analysis_runs (id) on delete set null,
  -- The flagged item keys the owner confirmed. Empty when nothing was flagged.
  confirmed_keys text[] not null default '{}',
  approved_by text not null check (char_length(approved_by) between 1 and 255),
  approved_at timestamptz not null default now(),
  superseded_at timestamptz,
  constraint template_versions_vendor_number_unique unique (vendor_id, version_number),
  constraint template_versions_superseded_iff_timestamp
    check ((status = 'superseded') = (superseded_at is not null))
);

create index template_versions_vendor_approved_idx
  on public.template_versions (vendor_id, approved_at desc);
-- One active version per vendor.
create unique index template_versions_one_active_per_vendor
  on public.template_versions (vendor_id) where status = 'active';

-- Approved versions are immutable: only the active -> superseded change is allowed,
-- and source_run_id may be cleared when the run is erased with its sample. Deleting a
-- version is allowed only while its vendor is being erased.
create function public.template_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.vendors v where v.id = old.vendor_id) then
      raise exception 'approved template versions cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;

  if new.id is distinct from old.id
     or new.vendor_id is distinct from old.vendor_id
     or new.version_number is distinct from old.version_number
     or new.definition is distinct from old.definition
     or new.schema_version is distinct from old.schema_version
     or new.confirmed_keys is distinct from old.confirmed_keys
     or new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at
     or (new.source_run_id is distinct from old.source_run_id and new.source_run_id is not null)
     or (old.status = 'superseded' and new.status is distinct from old.status)
     or (old.superseded_at is not null and new.superseded_at is distinct from old.superseded_at) then
    raise exception 'approved template versions are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger template_versions_guard
  before update or delete on public.template_versions
  for each row execute function public.template_versions_guard();

alter table public.template_versions enable row level security;
alter table public.template_versions force row level security;

create policy template_versions_select_member on public.template_versions
  for select to authenticated
  using (public.is_vendor_member(vendor_id));

revoke all on table public.template_versions from public, anon, authenticated;
grant select on public.template_versions to authenticated;

-- ===== approve =====
-- Owner only. Returns the new version's id and number.
create function public.approve_template(
  p_vendor_id uuid,
  p_run_id uuid,
  p_definition jsonb,
  p_confirmed_keys text[]
)
returns table (o_version_id uuid, o_version_number int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_run public.template_analysis_runs%rowtype;
  v_flagged text[];
  v_missing text[];
  v_previous uuid;
  v_number int;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can approve a template' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(p_vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  -- Serialise approvals for this vendor so version numbers cannot collide.
  perform 1 from public.vendors where id = p_vendor_id for update;

  if p_definition is null
     or jsonb_typeof(p_definition) <> 'object'
     or pg_column_size(p_definition) > 200000 then
    raise exception 'invalid template definition' using errcode = '22023';
  end if;
  if p_definition -> 'schemaVersion' is distinct from to_jsonb(1)
     or p_definition -> 'documentType' is distinct from to_jsonb('invoice'::text) then
    raise exception 'unsupported template definition' using errcode = '22023';
  end if;
  if p_confirmed_keys is not null and cardinality(p_confirmed_keys) > 200 then
    raise exception 'too many confirmed items' using errcode = '22023';
  end if;

  if p_run_id is not null then
    select * into v_run from public.template_analysis_runs where id = p_run_id;
    if not found or v_run.vendor_id <> p_vendor_id then
      raise exception 'analysis run not found for this vendor' using errcode = '42501';
    end if;
    if v_run.status <> 'succeeded' then
      raise exception 'analysis did not succeed' using errcode = '55000';
    end if;
  end if;

  if (select count(*) from public.template_versions t
      where t.vendor_id = p_vendor_id and t.approved_at > now() - interval '24 hours') >= 20 then
    raise exception 'approval limit reached' using errcode = '54000';
  end if;

  -- Every flagged item must be confirmed. The database applies the flag rule itself
  -- (it does not trust the needsConfirmation value alone). 0.7 mirrors
  -- LIMITS.confidenceThreshold in src/lib/templates/definition.ts.
  select coalesce(array_agg(distinct k order by k), '{}') into v_flagged
  from (
    select coalesce(
             o ->> 'key',
             case when o ? 'columns' then 'itemTable' else '(unnamed item)' end
           ) as k
    from jsonb_path_query(
      p_definition,
      'lax $.** ? (@.provenance.needsConfirmation == true
                   || @.provenance.source == "inferred"
                   || @.provenance.confidence < 0.7)'
    ) as o
  ) f;

  select coalesce(array_agg(k order by k), '{}') into v_missing
  from unnest(v_flagged) as k
  where k <> all (coalesce(p_confirmed_keys, '{}'));
  if cardinality(v_missing) > 0 then
    raise exception 'unconfirmed items: %', array_to_string(v_missing, ', ')
      using errcode = '23514';
  end if;

  select t.id into v_previous
  from public.template_versions t
  where t.vendor_id = p_vendor_id and t.status = 'active'
  for update;

  select coalesce(max(t.version_number), 0) + 1 into v_number
  from public.template_versions t
  where t.vendor_id = p_vendor_id;

  if v_previous is not null then
    update public.template_versions
      set status = 'superseded', superseded_at = now()
      where id = v_previous;
  end if;

  insert into public.template_versions (
    vendor_id, version_number, definition, source_run_id, confirmed_keys, approved_by
  ) values (
    p_vendor_id, v_number, p_definition, p_run_id, v_flagged, v_user
  ) returning id into v_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (p_vendor_id, v_user, 'user', 'template.approved', 'template_version', v_id::text,
            jsonb_build_object(
              'version_number', v_number,
              'schema_version', 1,
              'source_run_id', p_run_id,
              'confirmed_count', cardinality(v_flagged),
              'superseded_version_id', v_previous
            ));

  return query select v_id, v_number;
end;
$$;

revoke all on function public.approve_template(uuid, uuid, jsonb, text[]) from public, anon;
grant execute on function public.approve_template(uuid, uuid, jsonb, text[]) to authenticated;
