-- Phase 5, task 1: receipt template samples.
--
-- A vendor owner uploads a photo or scan of one of their existing receipts. It is
-- stored privately in the receipt-samples bucket (created in Phase 2) and recorded
-- here. The AI analysis that reads it arrives in a later task; nothing here calls
-- an AI provider.
--
-- Upload flow (see src/app/template/sample/actions.ts):
--   1. begin_template_sample_upload()    creates a pending row and the storage path
--   2. the browser uploads straight to Storage through a signed upload URL
--   3. the server checks the stored file's real bytes, then calls
--      complete_template_sample_upload() or reject_template_sample_upload()
-- Clients have no INSERT, UPDATE or DELETE on the table. Every change goes through
-- these audited functions, and the storage path is built here, never by the browser.
--
-- Pending vendors may upload (sample upload is part of onboarding). Suspended
-- vendors may not.

create table public.receipt_template_samples (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  uploaded_by text not null check (char_length(uploaded_by) between 1 and 255),
  -- <vendor_id>/template-samples/<id>.<ext>, the same vendor-first convention
  -- the storage policies rely on.
  storage_path text not null unique,
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  -- Declared size while pending; replaced by the real stored size on completion.
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  status text not null default 'pending_upload'
    check (status in ('pending_upload', 'uploaded', 'rejected', 'removed')),
  created_at timestamptz not null default now(),
  uploaded_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint receipt_template_samples_path_in_vendor_folder
    check (storage_path like vendor_id::text || '/template-samples/%'),
  constraint receipt_template_samples_uploaded_has_time
    check (status <> 'uploaded' or uploaded_at is not null)
);

-- "This vendor's samples, newest first" and the per-vendor limit check.
create index receipt_template_samples_vendor_status_idx
  on public.receipt_template_samples (vendor_id, status, created_at desc);

create trigger receipt_template_samples_set_updated_at
  before update on public.receipt_template_samples
  for each row execute function public.set_updated_at();

alter table public.receipt_template_samples enable row level security;
alter table public.receipt_template_samples force row level security;

-- Members of the vendor can read its samples. No client write policies.
create policy receipt_template_samples_select_member on public.receipt_template_samples
  for select to authenticated
  using (public.is_vendor_member(vendor_id));

revoke all on table public.receipt_template_samples from public, anon, authenticated;
grant select on public.receipt_template_samples to authenticated;

-- ===== begin =====
-- Owner only. Builds the storage path, enforces the per-vendor limit of 5 samples
-- (uploaded ones plus pending ones from the last hour) and records the pending row.
-- The vendor row is locked so two simultaneous uploads cannot both pass the limit.
create function public.begin_template_sample_upload(
  p_vendor_id uuid,
  p_mime_type text,
  p_size_bytes bigint
)
returns table (o_sample_id uuid, o_storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_id uuid := gen_random_uuid();
  v_ext text;
  v_status public.vendor_status;
  v_count int;
  v_path text;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can upload a template sample' using errcode = '42501';
  end if;

  v_ext := case p_mime_type
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/webp' then 'webp'
    when 'image/heic' then 'heic'
  end;
  if v_ext is null then
    raise exception 'unsupported file type' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 10485760 then
    raise exception 'invalid file size' using errcode = '22023';
  end if;

  select v.status into v_status from public.vendors v where v.id = p_vendor_id for update;
  if v_status is null then
    raise exception 'only the owner can upload a template sample' using errcode = '42501';
  end if;
  if v_status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  select count(*) into v_count
  from public.receipt_template_samples s
  where s.vendor_id = p_vendor_id
    and (s.status = 'uploaded'
         or (s.status = 'pending_upload' and s.created_at > now() - interval '1 hour'));
  if v_count >= 5 then
    raise exception 'sample limit reached' using errcode = '54000';
  end if;

  v_path := p_vendor_id::text || '/template-samples/' || v_id::text || '.' || v_ext;
  insert into public.receipt_template_samples
    (id, vendor_id, uploaded_by, storage_path, mime_type, size_bytes)
  values
    (v_id, p_vendor_id, v_user, v_path, p_mime_type, p_size_bytes);

  o_sample_id := v_id;
  o_storage_path := v_path;
  return next;
end;
$$;

-- ===== complete =====
-- Called by the server after it has read the stored file and confirmed that its
-- real content matches the declared type. Audit metadata holds size and type only:
-- never the storage path, file name or anything from the receipt.
create function public.complete_template_sample_upload(
  p_sample_id uuid,
  p_mime_type text,
  p_size_bytes bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_row public.receipt_template_samples%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_row from public.receipt_template_samples where id = p_sample_id for update;
  if not found or not public.is_vendor_owner(v_row.vendor_id) then
    raise exception 'only the owner can complete a template sample' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_row.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_row.status <> 'pending_upload' then
    raise exception 'sample is not awaiting upload';
  end if;
  if p_mime_type is distinct from v_row.mime_type then
    raise exception 'file type does not match' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 10485760 then
    raise exception 'invalid file size' using errcode = '22023';
  end if;

  update public.receipt_template_samples
    set status = 'uploaded', size_bytes = p_size_bytes, uploaded_at = now()
    where id = p_sample_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (v_row.vendor_id, v_user, 'user', 'template_sample.uploaded', 'template_sample', p_sample_id::text,
            jsonb_build_object('size_bytes', p_size_bytes, 'mime_type', v_row.mime_type));
end;
$$;

-- ===== reject =====
-- The server calls this when the stored file fails the byte check. Repeating the call
-- on an already rejected sample does nothing.
create function public.reject_template_sample_upload(p_sample_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_row public.receipt_template_samples%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_row from public.receipt_template_samples where id = p_sample_id for update;
  if not found or not public.is_vendor_owner(v_row.vendor_id) then
    raise exception 'only the owner can reject a template sample' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_row.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_row.status = 'rejected' then
    return;
  end if;
  if v_row.status <> 'pending_upload' then
    raise exception 'sample is not awaiting upload';
  end if;

  update public.receipt_template_samples set status = 'rejected' where id = p_sample_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (v_row.vendor_id, v_user, 'user', 'template_sample.rejected', 'template_sample', p_sample_id::text);
end;
$$;

-- ===== remove =====
-- Soft removal: the row stays for the audit trail, the file is deleted by the server
-- right after (see the storage policy below). Repeating the call does nothing.
create function public.remove_template_sample(p_sample_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_row public.receipt_template_samples%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_row from public.receipt_template_samples where id = p_sample_id for update;
  if not found or not public.is_vendor_owner(v_row.vendor_id) then
    raise exception 'only the owner can remove a template sample' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(v_row.vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_row.status = 'removed' then
    return;
  end if;
  if v_row.status <> 'uploaded' then
    raise exception 'only an uploaded sample can be removed';
  end if;

  update public.receipt_template_samples set status = 'removed' where id = p_sample_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (v_row.vendor_id, v_user, 'user', 'template_sample.removed', 'template_sample', p_sample_id::text);
end;
$$;

revoke all on function public.begin_template_sample_upload(uuid, text, bigint) from public, anon;
revoke all on function public.complete_template_sample_upload(uuid, text, bigint) from public, anon;
revoke all on function public.reject_template_sample_upload(uuid) from public, anon;
revoke all on function public.remove_template_sample(uuid) from public, anon;
grant execute on function public.begin_template_sample_upload(uuid, text, bigint) to authenticated;
grant execute on function public.complete_template_sample_upload(uuid, text, bigint) to authenticated;
grant execute on function public.reject_template_sample_upload(uuid) to authenticated;
grant execute on function public.remove_template_sample(uuid) to authenticated;

-- ===== storage: cleanup of files that must not stay =====
-- Phase 2 gave clients no delete policy. The server now needs to delete a file that
-- failed the byte check, an upload that never finished, or a sample the owner removed.
-- This policy allows exactly that: the vendor's OWNER, on an object whose sample row is
-- pending, rejected or removed. An uploaded (live) sample's file cannot be deleted by
-- a client, so the original receipt stays preserved until the owner removes it.
create policy vendor_sample_cleanup_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'receipt-samples'
    and exists (
      select 1
      from public.receipt_template_samples s
      where s.storage_path = name
        and s.status in ('pending_upload', 'rejected', 'removed')
        and public.is_vendor_owner(s.vendor_id)
    )
  );
