-- Vendor category and profile tests (Phase 4, task 1).
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

-- ===== Setup: alice owns A, bob owns B, carol is staff of A =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a',
  public.create_vendor('Alice Gadgets', 'electronics_gadgets', '+2348031234567', '  12 Computer Village, Ikeja  ')::text, true);
reset role;

select set_config('request.jwt.claims',
  '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b',
  public.create_vendor('Bob Fashion', 'fashion_apparel', '+2348039999999', '5 Market Road')::text, true);
reset role;

insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid, 'user_test_carol', 'staff');

-- ===== create_vendor stores the profile (trimmed) =====
do $$
declare v record;
begin
  select * into v from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if v.category_code <> 'electronics_gadgets' then raise exception 'FAIL: category not stored'; end if;
  if v.phone <> '+2348031234567' then raise exception 'FAIL: phone not stored'; end if;
  if v.address <> '12 Computer Village, Ikeja' then raise exception 'FAIL: address not trimmed or stored, got [%]', v.address; end if;
  if v.status <> 'pending' then raise exception 'FAIL: new vendor is not pending'; end if;
end $$;

-- The one-argument create_vendor no longer exists.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'create_vendor' and p.pronargs = 1
  ) then raise exception 'FAIL: one-argument create_vendor still exists'; end if;
end $$;

-- ===== create_vendor validation =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_dave","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  begin
    perform public.create_vendor('Dave', 'not_a_category', '+2348031234567', 'x');
    raise exception 'FAIL: unknown category accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', null, '+2348031234567', 'x');
    raise exception 'FAIL: null category accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', 'other', '08031234567', 'x');
    raise exception 'FAIL: local-format phone accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', 'other', '+234 803 123 4567', 'x');
    raise exception 'FAIL: phone with spaces accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', 'other', null, 'x');
    raise exception 'FAIL: null phone accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', 'other', '+2348031234567', '   ');
    raise exception 'FAIL: blank address accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.create_vendor('Dave', 'other', '+2348031234567', repeat('a', 301));
    raise exception 'FAIL: 301-character address accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- None of the rejected calls left a vendor behind.
do $$
declare n int;
begin
  select count(*) into n from public.vendor_members where user_id = 'user_test_dave';
  if n <> 0 then raise exception 'FAIL: a rejected create_vendor left % membership(s)', n; end if;
end $$;
reset role;

-- ===== Categories are readable reference data, not client-writable =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.vendor_categories;
  if n < 8 then raise exception 'FAIL: authenticated sees only % categories', n; end if;

  select count(*) into n from public.vendor_categories where code = 'other';
  if n <> 1 then raise exception 'FAIL: the "other" category is missing'; end if;

  begin
    insert into public.vendor_categories (code, label) values ('hacked', 'Hacked');
    raise exception 'FAIL: client inserted a category';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.vendor_categories set label = 'x';
    raise exception 'FAIL: client updated a category';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.vendor_categories;
    raise exception 'FAIL: client deleted categories';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== Alice (owner of A) edits the profile =====
do $$
declare n int; v record;
begin
  update public.vendors
    set phone = '+2348055550000', address = '99 New Road', category_code = 'general_retail'
    where id = current_setting('test.vendor_a')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: owner could not edit own profile'; end if;

  select * into v from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if v.phone <> '+2348055550000' or v.address <> '99 New Road' or v.category_code <> 'general_retail' then
    raise exception 'FAIL: profile edit did not stick';
  end if;

  update public.vendors set phone = '+2340000000000'
    where id = current_setting('test.vendor_b')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: alice edited vendor B''s profile'; end if;
end $$;

do $$
begin
  begin
    update public.vendors set category_code = 'not_a_category'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner set an unknown category';
  exception when foreign_key_violation then null;
  end;

  begin
    update public.vendors set phone = '12345'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner set an invalid phone';
  exception when check_violation then null;
  end;

  begin
    update public.vendors set address = ''
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner set a blank address';
  exception when check_violation then null;
  end;

  begin
    update public.vendors set status = 'active'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner changed vendor status';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ===== Carol (staff of A) cannot edit the profile =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  update public.vendors set phone = '+2348000000000', address = 'staff edit'
    where id = current_setting('test.vendor_a')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: staff member edited the profile'; end if;
end $$;
reset role;

-- ===== Anonymous =====
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

do $$
begin
  begin
    perform count(*) from public.vendor_categories;
    raise exception 'FAIL: anon can read categories';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.create_vendor('anon', 'other', '+2348031234567', 'x');
    raise exception 'FAIL: anon can call create_vendor';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'ALL VENDOR PROFILE TESTS PASSED' as result;

rollback;
