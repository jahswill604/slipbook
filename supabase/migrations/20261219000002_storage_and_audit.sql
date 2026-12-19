-- Phase 2, task 2: append-only audit log and private storage buckets with tenant-scoped policies.

-- ===== audit_logs =====
-- No FK to vendors on purpose: the history must survive vendor deletion.
-- metadata must never hold customer PII or secrets.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  vendor_id uuid,
  actor_user_id uuid,
  actor_type text not null check (actor_type in ('user', 'system', 'platform_admin')),
  action text not null check (char_length(action) between 1 and 100),
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_vendor_created_idx on public.audit_logs (vendor_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id);

create function public.audit_logs_block_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function public.audit_logs_block_mutation();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function public.audit_logs_block_mutation();

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- Only vendor owners can read their vendor's log. Writes are server-side only.
create policy audit_logs_select_owner on public.audit_logs
  for select to authenticated
  using (vendor_id is not null and public.is_vendor_owner(vendor_id));

revoke all on table public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;
revoke all on function public.audit_logs_block_mutation() from public, anon, authenticated;

-- create_vendor now records vendor.created (grants are preserved by REPLACE).
create or replace function public.create_vendor(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_vendor uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'invalid vendor name' using errcode = '22023';
  end if;

  insert into public.vendors (name) values (btrim(p_name)) returning id into v_vendor;
  insert into public.vendor_members (vendor_id, user_id, role)
    values (v_vendor, v_user, 'owner');
  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (v_vendor, v_user, 'user', 'vendor.created', 'vendor', v_vendor::text);
  return v_vendor;
end;
$$;

-- ===== storage =====
-- Path convention for every object: <vendor_id>/<anything>.
-- Returns the vendor id from the first path segment, or NULL if it is not a UUID.
create function public.storage_vendor_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when (storage.foldername(p_name))[1]
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
  end;
$$;

-- Members of a vendor that is not suspended may upload.
create function public.can_write_vendor_files(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vendor_members m
    join public.vendors v on v.id = m.vendor_id
    where m.vendor_id = p_vendor_id
      and m.user_id = (select auth.uid())
      and v.status <> 'suspended'
  );
$$;

revoke all on function public.storage_vendor_id(text) from public, anon;
revoke all on function public.can_write_vendor_files(uuid) from public, anon;
grant execute on function public.storage_vendor_id(text) to authenticated;
grant execute on function public.can_write_vendor_files(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipt-samples', 'receipt-samples', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('receipt-images', 'receipt-images', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('receipt-pdfs', 'receipt-pdfs', false, 10485760,
    array['application/pdf'])
on conflict (id) do nothing;

-- Members read their vendor's files in all three buckets.
create policy vendor_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('receipt-samples', 'receipt-images', 'receipt-pdfs')
    and public.is_vendor_member(public.storage_vendor_id(name))
  );

-- Members upload samples and receipt images into their own vendor folder only.
-- receipt-pdfs has no client insert policy: PDFs are written server-side.
-- No client update or delete policies: removal is server-side.
create policy vendor_uploads_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('receipt-samples', 'receipt-images')
    and public.can_write_vendor_files(public.storage_vendor_id(name))
  );
