-- Phase 4, task 1: business category and contact profile.
--
-- Categories are rows, not code, so the platform is not tied to gadget shops
-- and a new category is a data change. Vendors get a category, a phone number
-- and an address. create_vendor now takes these, and the old one-argument
-- version is dropped so a vendor can no longer be created without them.
--
-- Columns on vendors are nullable only because rows created before this
-- migration have no value; create_vendor requires all three for new vendors.
-- Phone numbers are stored in E.164 form (+ and 8 to 15 digits). The app
-- normalises what people type (spaces, dashes) before it reaches the database.

create table public.vendor_categories (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text not null check (char_length(btrim(label)) between 1 and 80),
  sort_order smallint not null default 100
);

alter table public.vendor_categories enable row level security;
alter table public.vendor_categories force row level security;

-- Reference data: any signed-in user may read it. Nobody can change it from a
-- client; categories are added by migration or the service role.
create policy vendor_categories_select_authenticated on public.vendor_categories
  for select to authenticated
  using (true);

revoke all on table public.vendor_categories from public, anon, authenticated;
grant select on public.vendor_categories to authenticated;

insert into public.vendor_categories (code, label, sort_order) values
  ('electronics_gadgets', 'Electronics & Gadgets', 10),
  ('fashion_apparel',     'Fashion & Apparel',     20),
  ('supermarket',         'Supermarket & Groceries', 30),
  ('pharmacy',            'Pharmacy & Health',     40),
  ('restaurant_food',     'Restaurant & Food',     50),
  ('general_retail',      'General Retail',        60),
  ('service_business',    'Service Business',      70),
  ('other',               'Other',                 999);

alter table public.vendors
  add column category_code text references public.vendor_categories (code),
  add column phone text
    constraint vendors_phone_e164 check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  add column address text
    constraint vendors_address_length check (char_length(btrim(address)) between 1 and 300);

create index vendors_category_code_idx on public.vendors (category_code);

-- Owners may edit the business profile. status stays unwritable by clients.
grant update (category_code, phone, address) on public.vendors to authenticated;

-- Replace the one-argument create_vendor.
drop function public.create_vendor(text);

create function public.create_vendor(
  p_name text,
  p_category_code text,
  p_phone text,
  p_address text
)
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
  if p_category_code is null
     or not exists (select 1 from public.vendor_categories c where c.code = p_category_code) then
    raise exception 'unknown category' using errcode = '22023';
  end if;
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid phone number' using errcode = '22023';
  end if;
  if p_address is null or char_length(btrim(p_address)) not between 1 and 300 then
    raise exception 'invalid address' using errcode = '22023';
  end if;

  insert into public.vendors (name, category_code, phone, address)
    values (btrim(p_name), p_category_code, p_phone, btrim(p_address))
    returning id into v_vendor;
  insert into public.vendor_members (vendor_id, user_id, role)
    values (v_vendor, v_user, 'owner');
  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id)
    values (v_vendor, v_user, 'user', 'vendor.created', 'vendor', v_vendor::text);
  return v_vendor;
end;
$$;

revoke all on function public.create_vendor(text, text, text, text) from public, anon;
grant execute on function public.create_vendor(text, text, text, text) to authenticated;
