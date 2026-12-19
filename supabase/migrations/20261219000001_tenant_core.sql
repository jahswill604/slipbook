-- Phase 2, task 1: tenant core.
-- Tables: vendors, vendor_members. Nothing else is created here.
-- Platform-admin access is intentionally NOT granted through RLS. It will be
-- done server-side with the service role and audit logging in Phase 11.

create type public.vendor_role as enum ('owner', 'staff');
create type public.vendor_status as enum ('pending', 'active', 'suspended');

-- Shared trigger function: keeps updated_at honest.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- New vendors start pending: pilot activation is manual (admin, Phase 11).
  status public.vendor_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger vendors_set_updated_at
  before update on public.vendors
  for each row execute function public.set_updated_at();

create table public.vendor_members (
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.vendor_role not null,
  created_at timestamptz not null default now(),
  primary key (vendor_id, user_id)
);

-- The primary key covers lookups by vendor_id. This covers "my vendors" lookups.
create index vendor_members_user_id_idx on public.vendor_members (user_id);

-- Membership helpers. SECURITY DEFINER so policies on vendor_members can use
-- them without recursing into their own RLS. search_path is pinned to empty
-- and every reference is schema-qualified.
create function public.is_vendor_member(p_vendor_id uuid)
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
      and m.user_id = (select auth.uid())
  );
$$;

create function public.is_vendor_owner(p_vendor_id uuid)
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
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  );
$$;

-- The only way a vendor comes into existence from a client session.
-- The caller becomes its owner. Runs as definer so the two inserts are atomic
-- and clients need no INSERT rights on either table.
create function public.create_vendor(p_name text)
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
  return v_vendor;
end;
$$;

-- Row Level Security. FORCE so even the table owner role is subject to it
-- (the service role and postgres still bypass via BYPASSRLS).
alter table public.vendors enable row level security;
alter table public.vendors force row level security;
alter table public.vendor_members enable row level security;
alter table public.vendor_members force row level security;

create policy vendors_select_member on public.vendors
  for select to authenticated
  using (public.is_vendor_member(id));

create policy vendors_update_owner on public.vendors
  for update to authenticated
  using (public.is_vendor_owner(id))
  with check (public.is_vendor_owner(id));

-- Members can see their teammates. No client INSERT/UPDATE/DELETE policies:
-- membership changes happen server-side (staff invites, Phase 4).
create policy vendor_members_select_same_vendor on public.vendor_members
  for select to authenticated
  using (public.is_vendor_member(vendor_id));

-- Least-privilege grants. Supabase grants broad default privileges on new
-- public objects, so revoke first, then grant only what is needed.
revoke all on table public.vendors from public, anon, authenticated;
revoke all on table public.vendor_members from public, anon, authenticated;

grant select on public.vendors to authenticated;
-- Owners may rename the business. status is NOT updatable by clients.
grant update (name) on public.vendors to authenticated;
grant select on public.vendor_members to authenticated;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.is_vendor_member(uuid) from public, anon;
revoke all on function public.is_vendor_owner(uuid) from public, anon;
revoke all on function public.create_vendor(text) from public, anon;
grant execute on function public.is_vendor_member(uuid) to authenticated;
grant execute on function public.is_vendor_owner(uuid) to authenticated;
grant execute on function public.create_vendor(text) to authenticated;
