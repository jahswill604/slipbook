-- Phase 3, task 4a: identify users by their Clerk user id.
--
-- Clerk user ids are strings such as 'user_2abc...', not UUIDs, and Clerk users
-- do not exist in auth.users. So:
--   * user references become text with no foreign key,
--   * policies and helpers read the user id from the verified JWT `sub` claim
--     through public.current_user_id() instead of auth.uid() (which casts to uuid
--     and would raise an error for a Clerk token).
-- Tenant rules are unchanged: only the way the caller is identified changes.
-- Both affected tables were empty on the dev project when this was written.

-- The caller's id from the verified token, or NULL when there is none.
create function public.current_user_id()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif((select auth.jwt() ->> 'sub'), '');
$$;

revoke all on function public.current_user_id() from public, anon;
grant execute on function public.current_user_id() to authenticated;

-- vendor_members.user_id: uuid referencing auth.users -> text, no foreign key.
alter table public.vendor_members
  drop constraint vendor_members_user_id_fkey;
alter table public.vendor_members
  alter column user_id type text using user_id::text;
alter table public.vendor_members
  add constraint vendor_members_user_id_length
  check (char_length(user_id) between 1 and 255);

-- audit_logs.actor_user_id: uuid -> text (it never had a foreign key).
alter table public.audit_logs
  alter column actor_user_id type text using actor_user_id::text;

-- Helpers and create_vendor, rewritten to use the token's user id.
-- CREATE OR REPLACE keeps the existing grants.
create or replace function public.is_vendor_member(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vendor_members m
    where m.vendor_id = p_vendor_id
      and m.user_id = (select public.current_user_id())
  );
$$;

create or replace function public.is_vendor_owner(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vendor_members m
    where m.vendor_id = p_vendor_id
      and m.user_id = (select public.current_user_id())
      and m.role = 'owner'
  );
$$;

create or replace function public.can_write_vendor_files(p_vendor_id uuid)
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
      and m.user_id = (select public.current_user_id())
      and v.status <> 'suspended'
  );
$$;

create or replace function public.create_vendor(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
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
