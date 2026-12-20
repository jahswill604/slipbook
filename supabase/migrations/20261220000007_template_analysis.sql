-- Phase 5, task 2: AI analysis runs for template samples.
--
-- A run is one attempt to read the printed layout of an uploaded sample. The app
-- creates a run (status running), asks the AI provider, validates the answer, then
-- records the validated definition (succeeded) or a failure code (failed). The
-- table holds NO customer data: the AI is told to describe the printed layout only,
-- and the definition is checked against a fixed schema before it is stored.
--
-- Clients have no INSERT, UPDATE or DELETE. Every change goes through the audited
-- functions below. Audit entries hold ids, the model name and the schema version,
-- never the result itself.
--
-- Limits: one running run per sample; at most 5 runs per sample and 20 per vendor
-- in 24 hours. A run left running for more than 5 minutes (for example because the
-- server stopped) is closed as failed with code 'timeout' the next time the owner
-- starts one for that sample.

create table public.template_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  sample_id uuid not null references public.receipt_template_samples (id) on delete cascade,
  requested_by text not null check (char_length(requested_by) between 1 and 255),
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed')),
  schema_version int not null default 1 check (schema_version >= 1),
  model text check (model is null or char_length(model) between 1 and 200),
  result jsonb,
  failure_code text check (
    failure_code is null or failure_code in (
      'not_configured', 'unsupported_type', 'rate_limited', 'provider_unavailable',
      'provider_error', 'invalid_output', 'timeout', 'image_unavailable'
    )
  ),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint template_analysis_runs_result_iff_succeeded
    check ((status = 'succeeded') = (result is not null)),
  constraint template_analysis_runs_failure_iff_failed
    check ((status = 'failed') = (failure_code is not null)),
  constraint template_analysis_runs_finished_when_done
    check (status = 'running' or finished_at is not null)
);

create index template_analysis_runs_vendor_created_idx
  on public.template_analysis_runs (vendor_id, created_at desc);
create index template_analysis_runs_sample_created_idx
  on public.template_analysis_runs (sample_id, created_at desc);
-- Two simultaneous analyses of one sample cannot both start.
create unique index template_analysis_runs_one_running_per_sample
  on public.template_analysis_runs (sample_id) where status = 'running';

create trigger template_analysis_runs_set_updated_at
  before update on public.template_analysis_runs
  for each row execute function public.set_updated_at();

alter table public.template_analysis_runs enable row level security;
alter table public.template_analysis_runs force row level security;

create policy template_analysis_runs_select_member on public.template_analysis_runs
  for select to authenticated
  using (public.is_vendor_member(vendor_id));

revoke all on table public.template_analysis_runs from public, anon, authenticated;
grant select on public.template_analysis_runs to authenticated;

-- ===== begin =====
-- Owner only. The vendor comes from the sample row, never from the caller.
create function public.begin_template_analysis(p_sample_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_sample public.receipt_template_samples%rowtype;
  v_id uuid;
  v_vendor_count int;
  v_sample_count int;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_sample from public.receipt_template_samples where id = p_sample_id for update;
  if not found or not public.is_vendor_owner(v_sample.vendor_id) then
    raise exception 'only the owner can analyse a template sample' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_sample.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_sample.status <> 'uploaded' then
    raise exception 'sample is not available';
  end if;

  -- Close a run that was left running (server stopped, request cut off).
  update public.template_analysis_runs
    set status = 'failed', failure_code = 'timeout', finished_at = now()
    where sample_id = p_sample_id
      and status = 'running'
      and created_at < now() - interval '5 minutes';

  if exists (
    select 1 from public.template_analysis_runs r
    where r.sample_id = p_sample_id and r.status = 'running'
  ) then
    raise exception 'analysis already running' using errcode = '55006';
  end if;

  select count(*) into v_vendor_count
  from public.template_analysis_runs r
  where r.vendor_id = v_sample.vendor_id and r.created_at > now() - interval '24 hours';
  select count(*) into v_sample_count
  from public.template_analysis_runs r
  where r.sample_id = p_sample_id and r.created_at > now() - interval '24 hours';
  if v_vendor_count >= 20 or v_sample_count >= 5 then
    raise exception 'analysis limit reached' using errcode = '54000';
  end if;

  insert into public.template_analysis_runs (vendor_id, sample_id, requested_by)
    values (v_sample.vendor_id, p_sample_id, v_user)
    returning id into v_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (v_sample.vendor_id, v_user, 'user', 'template_analysis.started', 'template_analysis', v_id::text);

  return v_id;
end;
$$;

-- ===== complete =====
-- Records a validated definition. The app validates the AI's answer against the
-- definition schema before calling this; the database checks only that it is a
-- JSON object of sensible size.
create function public.complete_template_analysis(
  p_run_id uuid,
  p_result jsonb,
  p_model text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_run public.template_analysis_runs%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_run from public.template_analysis_runs where id = p_run_id for update;
  if not found or not public.is_vendor_owner(v_run.vendor_id) then
    raise exception 'only the owner can complete an analysis' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_run.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_run.status <> 'running' then
    raise exception 'analysis is not running';
  end if;
  if p_result is null or jsonb_typeof(p_result) <> 'object' or pg_column_size(p_result) > 200000 then
    raise exception 'invalid analysis result' using errcode = '22023';
  end if;
  if p_model is null or char_length(p_model) not between 1 and 200 then
    raise exception 'invalid model name' using errcode = '22023';
  end if;

  update public.template_analysis_runs
    set status = 'succeeded', result = p_result, model = p_model, finished_at = now()
    where id = p_run_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (v_run.vendor_id, v_user, 'user', 'template_analysis.succeeded', 'template_analysis', p_run_id::text,
            jsonb_build_object('model', p_model, 'schema_version', v_run.schema_version));
end;
$$;

-- ===== fail =====
-- Records why a run failed. Repeating the call on an already failed run does nothing.
create function public.fail_template_analysis(p_run_id uuid, p_failure_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_run public.template_analysis_runs%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_run from public.template_analysis_runs where id = p_run_id for update;
  if not found or not public.is_vendor_owner(v_run.vendor_id) then
    raise exception 'only the owner can fail an analysis' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_run.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if p_failure_code is null or p_failure_code not in (
    'not_configured', 'unsupported_type', 'rate_limited', 'provider_unavailable',
    'provider_error', 'invalid_output', 'timeout', 'image_unavailable'
  ) then
    raise exception 'invalid failure code' using errcode = '22023';
  end if;
  if v_run.status = 'failed' then
    return;
  end if;
  if v_run.status <> 'running' then
    raise exception 'analysis is not running';
  end if;

  update public.template_analysis_runs
    set status = 'failed', failure_code = p_failure_code, finished_at = now()
    where id = p_run_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (v_run.vendor_id, v_user, 'user', 'template_analysis.failed', 'template_analysis', p_run_id::text,
            jsonb_build_object('failure_code', p_failure_code));
end;
$$;

revoke all on function public.begin_template_analysis(uuid) from public, anon;
revoke all on function public.complete_template_analysis(uuid, jsonb, text) from public, anon;
revoke all on function public.fail_template_analysis(uuid, text) from public, anon;
grant execute on function public.begin_template_analysis(uuid) to authenticated;
grant execute on function public.complete_template_analysis(uuid, jsonb, text) to authenticated;
grant execute on function public.fail_template_analysis(uuid, text) to authenticated;
