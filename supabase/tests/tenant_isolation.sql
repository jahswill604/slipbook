-- Tenant isolation tests for the tenant core migrations.
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Users are identified by Clerk-style text ids taken from the JWT `sub` claim;
-- no auth.users rows are needed.
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets', 'other', '+2348031234567', '1 Test Street')::text, true);
reset role;

select set_config('request.jwt.claims',
  '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion', 'other', '+2348031234567', '1 Test Street')::text, true);
reset role;

insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid, 'user_test_carol', 'staff');

-- The creator is stored as owner under her text id.
do $$
declare n int;
begin
  select count(*) into n from public.vendor_members
    where user_id = 'user_test_alice' and role = 'owner'
      and vendor_id = current_setting('test.vendor_a')::uuid;
  if n <> 1 then raise exception 'FAIL: alice is not recorded as owner of A by her text id'; end if;
end $$;

-- ===== Alice (owner of A) =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.vendors;
  if n <> 1 then raise exception 'FAIL: alice sees % vendors, expected 1', n; end if;

  select count(*) into n from public.vendors
    where id = current_setting('test.vendor_b')::uuid;
  if n <> 0 then raise exception 'FAIL: alice can read vendor B'; end if;

  select count(*) into n from public.vendor_members;
  if n <> 2 then raise exception 'FAIL: alice sees % memberships, expected 2 (self + carol)', n; end if;

  select count(*) into n from public.vendor_members
    where vendor_id = current_setting('test.vendor_b')::uuid;
  if n <> 0 then raise exception 'FAIL: alice can read vendor B members'; end if;
end $$;

-- Clients cannot UPDATE vendors directly any more; the owner edits through
-- update_vendor_profile() (detailed tests in vendor_settings.sql).
do $$
begin
  begin
    update public.vendors set name = 'hacked'
      where id = current_setting('test.vendor_b')::uuid;
    raise exception 'FAIL: alice updated vendor B directly';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.vendors set name = 'Alice Gadgets Ltd'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner updated own vendor directly';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.update_vendor_profile(current_setting('test.vendor_b')::uuid,
      'hacked', 'other', '+2348031234567', '1 Test Street');
    raise exception 'FAIL: alice edited vendor B through the function';
  exception when insufficient_privilege then null;
  end;

  perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid,
    'Alice Gadgets Ltd', 'other', '+2348031234567', '1 Test Street');
  if (select name from public.vendors where id = current_setting('test.vendor_a')::uuid)
       <> 'Alice Gadgets Ltd' then
    raise exception 'FAIL: owner could not rename own vendor';
  end if;
end $$;

do $$
begin
  begin
    update public.vendors set status = 'active'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner changed vendor status';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.vendors (name) values ('direct insert');
    raise exception 'FAIL: client inserted a vendor directly';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.vendor_members (vendor_id, user_id, role)
    values (current_setting('test.vendor_b')::uuid, 'user_test_alice', 'owner');
    raise exception 'FAIL: alice added herself to vendor B';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.vendor_members set role = 'owner'
      where user_id = 'user_test_carol';
    raise exception 'FAIL: client changed a membership role';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.vendor_members;
    raise exception 'FAIL: client deleted memberships';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$
begin
  begin
    perform public.create_vendor('   ', 'other', '+2348031234567', '1 Test Street');
    raise exception 'FAIL: blank vendor name accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

-- ===== Carol (staff of A) =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.vendors;
  if n <> 1 then raise exception 'FAIL: carol sees % vendors, expected 1', n; end if;

  begin
    update public.vendors set name = 'staff rename'
      where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: staff member renamed the vendor directly';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid,
      'staff rename', 'other', '+2348031234567', '1 Test Street');
    raise exception 'FAIL: staff member renamed the vendor through the function';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ===== Authenticated role but no subject claim =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.vendors;
  if n <> 0 then raise exception 'FAIL: token without sub sees % vendors', n; end if;

  select count(*) into n from public.vendor_members;
  if n <> 0 then raise exception 'FAIL: token without sub sees % memberships', n; end if;

  begin
    perform public.create_vendor('no subject', 'other', '+2348031234567', '1 Test Street');
    raise exception 'FAIL: create_vendor worked without a sub claim';
  exception when sqlstate '28000' then null;
  end;
end $$;
reset role;

-- ===== Anonymous =====
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

do $$
begin
  begin
    perform count(*) from public.vendors;
    raise exception 'FAIL: anon can read vendors';
  exception when insufficient_privilege then null;
  end;

  begin
    perform count(*) from public.vendor_members;
    raise exception 'FAIL: anon can read vendor_members';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.create_vendor('anon vendor', 'other', '+2348031234567', '1 Test Street');
    raise exception 'FAIL: anon can call create_vendor';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.current_user_id();
    raise exception 'FAIL: anon can call current_user_id';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'ALL TENANT ISOLATION TESTS PASSED' as result;

rollback;
