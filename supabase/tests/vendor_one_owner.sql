-- One business per account, enforced by the database (migration 20261220000005).
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

-- ===== Alice creates her business =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets', 'other', '+2348031234567', '1 Test Street')::text, true);

-- ===== A second create_vendor call by the same user is refused, and leaves nothing behind =====
do $$
begin
  begin
    perform public.create_vendor('Alice Second', 'other', '+2348031234567', '2 Test Street');
    raise exception 'FAIL: the same user created a second business';
  exception when unique_violation then null;
  end;
end $$;
reset role;

do $$
declare n int;
begin
  select count(*) into n from public.vendors where name = 'Alice Second';
  if n <> 0 then raise exception 'FAIL: a refused second business left % vendor row(s)', n; end if;
  select count(*) into n from public.vendor_members where user_id = 'user_test_alice' and role = 'owner';
  if n <> 1 then raise exception 'FAIL: alice has % owner memberships, expected 1', n; end if;
end $$;

-- ===== Another user is unaffected =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion', 'other', '+2348039999999', '5 Market Road')::text, true);
reset role;

-- ===== The rule is about owners: the same user can still be staff elsewhere =====
insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_b')::uuid, 'user_test_alice', 'staff');

-- ===== ...but cannot be made a second owner, even by a privileged insert =====
do $$
begin
  begin
    insert into public.vendor_members (vendor_id, user_id, role)
    values (current_setting('test.vendor_b')::uuid, 'user_test_alice', 'owner');
    raise exception 'FAIL: a second owner membership was inserted for the same user';
  exception when unique_violation then null;
  end;
end $$;

select 'ALL ONE OWNER PER USER TESTS PASSED' as result;

rollback;
