-- Phase 4, task 3 follow-up: a suspended vendor cannot edit its business profile.
-- Enforced here, in the database, not only in the UI. Pilot activation and
-- suspension are controlled by the platform admin, so a suspended business must
-- not be able to change the name, phone or address it is identified by.
-- create or replace keeps the existing grants (authenticated only).

create or replace function public.update_vendor_profile(
  p_vendor_id uuid,
  p_name text,
  p_category_code text,
  p_phone text,
  p_address text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_old public.vendors%rowtype;
  v_name text := btrim(p_name);
  v_address text := btrim(p_address);
  v_changed text[] := '{}';
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can edit the business profile' using errcode = '42501';
  end if;
  if p_name is null or char_length(v_name) not between 1 and 120 then
    raise exception 'invalid vendor name' using errcode = '22023';
  end if;
  if p_category_code is null
     or not exists (select 1 from public.vendor_categories c where c.code = p_category_code) then
    raise exception 'unknown category' using errcode = '22023';
  end if;
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid phone number' using errcode = '22023';
  end if;
  if p_address is null or char_length(v_address) not between 1 and 300 then
    raise exception 'invalid address' using errcode = '22023';
  end if;

  select * into v_old from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'only the owner can edit the business profile' using errcode = '42501';
  end if;

  -- 55000 (object_not_in_prerequisite_state) lets the app tell "suspended"
  -- apart from "not the owner" (42501) without parsing messages.
  if v_old.status = 'suspended' then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  if v_old.name is distinct from v_name then v_changed := array_append(v_changed, 'name'); end if;
  if v_old.category_code is distinct from p_category_code then v_changed := array_append(v_changed, 'category'); end if;
  if v_old.phone is distinct from p_phone then v_changed := array_append(v_changed, 'phone'); end if;
  if v_old.address is distinct from v_address then v_changed := array_append(v_changed, 'address'); end if;

  -- Saving without changes is a no-op: no write, no audit entry.
  if cardinality(v_changed) = 0 then
    return;
  end if;

  update public.vendors
    set name = v_name,
        category_code = p_category_code,
        phone = p_phone,
        address = v_address
    where id = p_vendor_id;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (p_vendor_id, v_user, 'user', 'vendor.profile_updated', 'vendor', p_vendor_id::text,
            jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;
