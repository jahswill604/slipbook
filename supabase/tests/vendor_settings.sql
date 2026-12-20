-- Business profile edit tests (Phase 4, task 3): update_vendor_profile().
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

-- ===== Setup: alice owns A, bob owns B, carol is staff of A =====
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

-- ===== Direct edits are closed =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    update public.vendors set phone = '+2348055550000' where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner edited the profile directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.vendors set name = 'x' where id = current_setting('test.vendor_a')::uuid;
    raise exception 'FAIL: owner renamed directly';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== Owner edits through the function (values are trimmed) =====
select public.update_vendor_profile(current_setting('test.vendor_a')::uuid, '  Alice Gadgets Ltd ', 'general_retail', '+2348055550000', '  99 New Road  ');
reset role;

do $$
declare v record; n int; a record;
begin
  select * into v from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if v.name <> 'Alice Gadgets Ltd' or v.category_code <> 'general_retail' or v.phone <> '+2348055550000' or v.address <> '99 New Road' then
    raise exception 'FAIL: edit not stored or not trimmed: %', row_to_json(v);
  end if;
  if v.status <> 'pending' then raise exception 'FAIL: status changed'; end if;

  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated';
  if n <> 1 then raise exception 'FAIL: expected 1 audit entry, got %', n; end if;
  select * into a from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated';
  if a.actor_user_id <> 'user_test_alice' or a.actor_type <> 'user' then raise exception 'FAIL: audit actor wrong'; end if;
  if a.metadata->'fields' <> '["name","category","phone","address"]'::jsonb then raise exception 'FAIL: audit fields wrong: %', a.metadata; end if;
  -- Field names only: no new values in the log.
  if a.metadata::text like '%99 New Road%' or a.metadata::text like '%2348055550000%' or a.metadata::text like '%Ltd%' then raise exception 'FAIL: audit holds values'; end if;
end $$;

-- ===== Saving with no change writes nothing; a partial change logs only that field =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'Alice Gadgets Ltd', 'general_retail', '+2348055550000', '99 New Road');
select public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'Alice Gadgets Ltd', 'general_retail', '+2348066660000', '99 New Road');
reset role;
do $$
declare n int; f jsonb;
begin
  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated';
  if n <> 2 then raise exception 'FAIL: no-op wrote audit or partial did not: %', n; end if;
  select metadata->'fields' into f from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.profile_updated' order by id desc limit 1;
  if f <> '["phone"]'::jsonb then raise exception 'FAIL: partial fields wrong: %', f; end if;
end $$;

-- ===== The owner can read the entries; staff cannot =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.audit_logs where action = 'vendor.profile_updated';
  if n <> 2 then raise exception 'FAIL: owner sees % profile audit rows', n; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  begin
    perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'staff edit', 'other', '+2348000000000', 'x');
    raise exception 'FAIL: staff edited the profile';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.audit_logs;
  if n <> 0 then raise exception 'FAIL: staff reads audit rows'; end if;
end $$;
reset role;

-- ===== Other vendors, unknown ids and invalid input are rejected =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.update_vendor_profile(current_setting('test.vendor_b')::uuid, 'hacked', 'other', '+2348000000000', 'x');
    raise exception 'FAIL: alice edited vendor B';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_vendor_profile(null, 'x', 'other', '+2348000000000', 'x');
    raise exception 'FAIL: null vendor id accepted';
  exception when insufficient_privilege then null;
  end;
  begin perform public.update_vendor_profile(gen_random_uuid(), 'x', 'other', '+2348000000000', 'x'); raise exception 'FAIL: unknown vendor accepted';
  exception when insufficient_privilege then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, '  ', 'other', '+2348000000000', 'x'); raise exception 'FAIL: blank name';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, repeat('a',121), 'other', '+2348000000000', 'x'); raise exception 'FAIL: long name';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'nope', '+2348000000000', 'x'); raise exception 'FAIL: bad category';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', null, '+2348000000000', 'x'); raise exception 'FAIL: null category';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '08031234567', 'x'); raise exception 'FAIL: local phone';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', null, 'x'); raise exception 'FAIL: null phone';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '+2348000000000', '   '); raise exception 'FAIL: blank address';
  exception when invalid_parameter_value then null; end;
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '+2348000000000', repeat('a',301)); raise exception 'FAIL: long address';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

do $$
declare v record; b record; n int;
begin
  select * into v from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if v.name <> 'Alice Gadgets Ltd' or v.phone <> '+2348066660000' then raise exception 'FAIL: rejected calls changed A: %', row_to_json(v); end if;
  select * into b from public.vendors where id = current_setting('test.vendor_b')::uuid;
  if b.name <> 'Bob Fashion' or b.phone <> '+2348039999999' then raise exception 'FAIL: B changed'; end if;
  select count(*) into n from public.audit_logs where action = 'vendor.profile_updated' and vendor_id in (current_setting('test.vendor_a')::uuid, current_setting('test.vendor_b')::uuid);
  if n <> 2 then raise exception 'FAIL: rejected calls wrote audit rows: %', n; end if;
end $$;

-- ===== No subject claim, anonymous =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '+2348000000000', 'x'); raise exception 'FAIL: worked without sub';
  exception when sqlstate '28000' then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ begin
  begin perform public.update_vendor_profile(current_setting('test.vendor_a')::uuid, 'x', 'other', '+2348000000000', 'x'); raise exception 'FAIL: anon called it';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'ALL VENDOR SETTINGS TESTS PASSED' as result;

rollback;
