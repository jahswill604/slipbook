-- Phase 5 (new direction), task 1: business branding.
--
-- The invoice template is now GENERATED from the vendor's own details instead of
-- copying the layout of an uploaded sample. This migration stores those details:
-- a contact email, a tagline, a WhatsApp number and a LOGO that the owner uploads
-- separately (never taken from a sample photo).
--
-- Logo flow (see src/app/settings/branding/actions.ts):
--   1. begin_vendor_logo_upload()  checks the owner and builds the storage path
--   2. the browser uploads straight to the private vendor-logos bucket
--   3. the server checks the stored file's real bytes, then calls set_vendor_logo()
--   4. the server deletes the previous logo file, if there was one
-- Clients have no UPDATE privilege on the new columns. Every change goes through
-- the audited functions below. Audit metadata holds field NAMES and the file type
-- only: never the email, phone number, tagline or storage path.

alter table public.vendors
  add column email text,
  add column tagline text,
  add column whatsapp_phone text,
  add column logo_path text,
  add column logo_mime_type text,
  add constraint vendors_email_format
    check (email is null or (char_length(email) <= 254
           and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  add constraint vendors_tagline_length
    check (tagline is null or char_length(btrim(tagline)) between 1 and 120),
  add constraint vendors_whatsapp_e164
    check (whatsapp_phone is null or whatsapp_phone ~ '^\+[1-9][0-9]{7,14}$'),
  add constraint vendors_logo_mime
    check (logo_mime_type is null or logo_mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  add constraint vendors_logo_pair
    check ((logo_path is null) = (logo_mime_type is null)),
  add constraint vendors_logo_path_in_folder
    check (logo_path is null or logo_path like id::text || '/logo/%');

-- ===== update_vendor_branding =====
-- Owner only, refused for suspended vendors. A blank value clears the field.
-- Saving without changes is a no-op: no write, no audit entry.
create function public.update_vendor_branding(
  p_vendor_id uuid,
  p_email text,
  p_tagline text,
  p_whatsapp_phone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_old public.vendors%rowtype;
  v_email text := lower(nullif(btrim(p_email), ''));
  v_tagline text := nullif(btrim(p_tagline), '');
  v_whatsapp text := nullif(btrim(p_whatsapp_phone), '');
  v_changed text[] := '{}';
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can edit the business branding' using errcode = '42501';
  end if;
  if v_email is not null
     and (char_length(v_email) > 254
          or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if v_tagline is not null and char_length(v_tagline) > 120 then
    raise exception 'invalid tagline' using errcode = '22023';
  end if;
  if v_whatsapp is not null and v_whatsapp !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid whatsapp number' using errcode = '22023';
  end if;

  select * into v_old from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'only the owner can edit the business branding' using errcode = '42501';
  end if;
  if v_old.status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  if v_old.email is distinct from v_email then v_changed := array_append(v_changed, 'email'); end if;
  if v_old.tagline is distinct from v_tagline then v_changed := array_append(v_changed, 'tagline'); end if;
  if v_old.whatsapp_phone is distinct from v_whatsapp then v_changed := array_append(v_changed, 'whatsapp_phone'); end if;

  if cardinality(v_changed) = 0 then
    return;
  end if;

  update public.vendors
    set email = v_email, tagline = v_tagline, whatsapp_phone = v_whatsapp
    where id = p_vendor_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (p_vendor_id, v_user, 'user', 'vendor.branding_updated', 'vendor', p_vendor_id::text,
            jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;

-- ===== begin_vendor_logo_upload =====
-- Owner only. Builds the storage path (a fresh id every time, so a replaced logo is
-- never served from a cache) but changes nothing: the logo is only recorded once the
-- server has checked the stored file.
create function public.begin_vendor_logo_upload(
  p_vendor_id uuid,
  p_mime_type text,
  p_size_bytes bigint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_ext text;
  v_status public.vendor_status;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can upload a logo' using errcode = '42501';
  end if;

  v_ext := case p_mime_type
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/webp' then 'webp'
  end;
  if v_ext is null then
    raise exception 'unsupported file type' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 2097152 then
    raise exception 'invalid file size' using errcode = '22023';
  end if;

  select v.status into v_status from public.vendors v where v.id = p_vendor_id;
  if v_status is null then
    raise exception 'only the owner can upload a logo' using errcode = '42501';
  end if;
  if v_status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  return p_vendor_id::text || '/logo/' || gen_random_uuid()::text || '.' || v_ext;
end;
$$;

-- ===== set_vendor_logo =====
-- Called by the server after it has read the stored file and confirmed its real
-- content. Refuses a path that is not exactly <vendor>/logo/<uuid>.<ext> for the
-- declared type, and a path with no stored file behind it. Returns the previous
-- logo path (or null) so the server can delete that file.
create function public.set_vendor_logo(
  p_vendor_id uuid,
  p_storage_path text,
  p_mime_type text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_old public.vendors%rowtype;
  v_ext text;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can set the logo' using errcode = '42501';
  end if;

  v_ext := case p_mime_type
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/webp' then 'webp'
  end;
  if v_ext is null then
    raise exception 'unsupported file type' using errcode = '22023';
  end if;
  if p_storage_path is null
     or p_storage_path !~ ('^' || p_vendor_id::text
                           || '/logo/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.'
                           || v_ext || '$') then
    raise exception 'invalid logo path' using errcode = '22023';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'vendor-logos' and o.name = p_storage_path
  ) then
    raise exception 'logo file not found' using errcode = '22023';
  end if;

  select * into v_old from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'only the owner can set the logo' using errcode = '42501';
  end if;
  if v_old.status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  update public.vendors
    set logo_path = p_storage_path, logo_mime_type = p_mime_type
    where id = p_vendor_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (p_vendor_id, v_user, 'user', 'vendor.logo_set', 'vendor', p_vendor_id::text,
            jsonb_build_object('mime_type', p_mime_type));

  return v_old.logo_path;
end;
$$;

-- ===== remove_vendor_logo =====
-- Returns the removed logo path (or null if there was none). Repeating it does nothing.
create function public.remove_vendor_logo(p_vendor_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_old public.vendors%rowtype;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can remove the logo' using errcode = '42501';
  end if;

  select * into v_old from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'only the owner can remove the logo' using errcode = '42501';
  end if;
  if v_old.status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;
  if v_old.logo_path is null then
    return null;
  end if;

  update public.vendors set logo_path = null, logo_mime_type = null where id = p_vendor_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (p_vendor_id, v_user, 'user', 'vendor.logo_removed', 'vendor', p_vendor_id::text);

  return v_old.logo_path;
end;
$$;

revoke all on function public.update_vendor_branding(uuid, text, text, text) from public, anon;
revoke all on function public.begin_vendor_logo_upload(uuid, text, bigint) from public, anon;
revoke all on function public.set_vendor_logo(uuid, text, text) from public, anon;
revoke all on function public.remove_vendor_logo(uuid) from public, anon;
grant execute on function public.update_vendor_branding(uuid, text, text, text) to authenticated;
grant execute on function public.begin_vendor_logo_upload(uuid, text, bigint) to authenticated;
grant execute on function public.set_vendor_logo(uuid, text, text) to authenticated;
grant execute on function public.remove_vendor_logo(uuid) to authenticated;

-- ===== storage: the vendor-logos bucket =====
-- Private. JPEG, PNG and WebP only (no SVG: an SVG can carry script). 2 MB limit.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('vendor-logos', 'vendor-logos', false, 2097152,
    array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Members read their own vendor's logo (the server signs short-lived URLs for display).
create policy vendor_logos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'vendor-logos'
    and public.is_vendor_member(public.storage_vendor_id(name))
  );

-- Only the OWNER of a vendor that is not suspended uploads, and only under <vendor>/logo/.
create policy vendor_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'vendor-logos'
    and public.is_vendor_owner(public.storage_vendor_id(name))
    and public.can_write_vendor_files(public.storage_vendor_id(name))
    and name like public.storage_vendor_id(name)::text || '/logo/%'
  );

-- The owner may delete logo files (a replaced or removed logo, or a failed upload).
-- A logo is branding, not a business record, so unlike samples it is safe to delete.
create policy vendor_logos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'vendor-logos'
    and public.is_vendor_owner(public.storage_vendor_id(name))
    and name like public.storage_vendor_id(name)::text || '/logo/%'
  );
