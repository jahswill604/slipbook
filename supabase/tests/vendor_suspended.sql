-- Suspended vendors cannot edit their profile (Phase 4, task 3 follow-up).
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

-- ===== Setup: alice owns A, carol is staff of A =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets', 'electronics_gadgets', '+2348031234567', '12 Computer Village, Ikeja')::text, true);
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion', 'fashion_apparel', '+2348039999999', '5 Market Road')::text, true);
reset role;

insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid, 'user_test_carol', 'staff');

select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.update_vendor_profile(current_setting('test.vendor_a')::uuid, '  Alice Gadgets Ltd ', 'general_retail', '+2348066660000', '  99 New Road  ');
reset role;

-- ===== A suspended vendor cannot edit its profile =====
update public.vendors set status = 'suspended' where id = current_setting('test.vendor_a')::uuid;

select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'Suspended Edit', 'general_retail', '+2348077770000', '1 Blocked Street');
    raise exception 'FAIL: suspended vendor edited its profile';
  exception when sqlstate '55000' then null; end;
  -- Even a no-change save is refused, so the answer never depends on the values.
  begin
    perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'Alice Gadgets Ltd', 'general_retail', '+2348066660000', '99 New Road');
    raise exception 'FAIL: suspended vendor no-op save accepted';
  exception when sqlstate '55000' then null; end;
end $$;
reset role;

-- Staff of a suspended vendor still get the ownership refusal, not a status leak.
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '+2348000000000', 'x');
    raise exception 'FAIL: staff of suspended vendor edited';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$
declare v record; n int;
begin
  select * into v from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if v.name <> 'Alice Gadgets Ltd' or v.phone <> '+2348066660000' or v.address <> '99 New Road' then
    raise exception 'FAIL: suspended attempt changed the profile: %', row_to_json(v);
  end if;
  if v.status <> 'suspended' then raise exception 'FAIL: status changed'; end if;
  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated';
  if n <> 1 then raise exception 'FAIL: suspended attempts wrote audit rows: %', n; end if;
end $$;

-- Reactivated, the owner can edit again.
update public.vendors set status = 'active' where id = current_setting('test.vendor_a')::uuid;
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'Alice Reactivated', 'general_retail', '+2348066660000', '99 New Road');
reset role;
do $$ declare n int; begin
  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated';
  if n <> 2 then raise exception 'FAIL: reactivated edit not logged: %', n; end if;
end $$;

select 'SUSPENDED VENDOR TESTS PASSED' as result;

rollback;
