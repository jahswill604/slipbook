-- Invoice header details tests (Phase 5, PR 2): save_vendor_invoice_details().
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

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

-- ===== Direct writes are closed =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    insert into public.vendor_invoice_details (vendor_id, email) values (current_setting('test.vendor_a')::uuid, 'a@b.co');
    raise exception 'FAIL: direct insert allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- ===== Owner saves; values are trimmed and blanks become null =====
select public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, '  shop@example.com ', ' Phones and more ', array['+2348055550000','+2348066660000'], '', '  Bank X 0000000000 ', '', 'USD');
reset role;

do $$
declare d record; n int; a record;
begin
  select * into d from public.vendor_invoice_details where vendor_id = current_setting('test.vendor_a')::uuid;
  if d.email <> 'shop@example.com' or d.tagline <> 'Phones and more' or d.tax_id is not null or d.footer_note is not null
     or d.payment_details <> 'Bank X 0000000000' or d.currency <> 'USD' or cardinality(d.extra_phones) <> 2 then
    raise exception 'FAIL: stored wrong: %', row_to_json(d);
  end if;
  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.invoice_details_updated';
  if n <> 1 then raise exception 'FAIL: expected 1 audit entry, got %', n; end if;
  select * into a from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.invoice_details_updated';
  -- Field names only: no values in the log.
  if a.metadata::text like '%shop@example.com%' or a.metadata::text like '%Bank X%' or a.metadata::text like '%2348055550000%' then
    raise exception 'FAIL: audit holds values: %', a.metadata;
  end if;
end $$;

-- ===== No change writes nothing; a partial change logs only that field =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, 'shop@example.com', 'Phones and more', array['+2348055550000','+2348066660000'], null, 'Bank X 0000000000', null, 'USD');
select public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, 'shop@example.com', 'New tagline', array['+2348055550000','+2348066660000'], null, 'Bank X 0000000000', null, 'USD');
reset role;
do $$ declare n int; f jsonb; begin
  select count(*) into n from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.invoice_details_updated';
  if n <> 2 then raise exception 'FAIL: audit count %', n; end if;
  select metadata->'fields' into f from public.audit_logs where vendor_id = current_setting('test.vendor_a')::uuid and action = 'vendor.invoice_details_updated' order by id desc limit 1;
  if f <> '["tagline"]'::jsonb then raise exception 'FAIL: fields %', f; end if;
end $$;

-- ===== Members read their own vendor; staff cannot save; other vendors see nothing =====
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.vendor_invoice_details;
  if n <> 1 then raise exception 'FAIL: staff sees % rows', n; end if;
  begin
    perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, null, 'NGN');
    raise exception 'FAIL: staff saved';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.vendor_invoice_details;
  if n <> 0 then raise exception 'FAIL: bob sees % rows', n; end if;
  begin
    perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, null, 'NGN');
    raise exception 'FAIL: bob saved to vendor A';
  exception when insufficient_privilege then null; end;
  begin perform public.save_vendor_invoice_details(null, null, null, '{}', null, null, null, 'NGN'); raise exception 'FAIL: null vendor';
  exception when insufficient_privilege then null; end;
  begin perform public.save_vendor_invoice_details(gen_random_uuid(), null, null, '{}', null, null, null, 'NGN'); raise exception 'FAIL: unknown vendor';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ===== Invalid input is refused =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, 'not-an-email', null, '{}', null, null, null, 'NGN'); raise exception 'FAIL: bad email';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, repeat('a',101), '{}', null, null, null, 'NGN'); raise exception 'FAIL: long tagline';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, array['08031234567'], null, null, null, 'NGN'); raise exception 'FAIL: local phone';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, array['+2348000000001','+2348000000002','+2348000000003','+2348000000004'], null, null, null, 'NGN'); raise exception 'FAIL: 4 phones';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', repeat('a',61), null, null, 'NGN'); raise exception 'FAIL: long tax id';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, repeat('a',301), null, 'NGN'); raise exception 'FAIL: long payment';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, repeat('a',301), 'NGN'); raise exception 'FAIL: long footer';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, null, 'naira'); raise exception 'FAIL: bad currency';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

do $$ declare d record; begin
  select * into d from public.vendor_invoice_details where vendor_id = current_setting('test.vendor_a')::uuid;
  if d.tagline <> 'New tagline' or d.currency <> 'USD' then raise exception 'FAIL: rejected calls changed the row: %', row_to_json(d); end if;
end $$;

-- ===== No subject claim, anonymous =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, null, 'NGN'); raise exception 'FAIL: worked without sub';
  exception when sqlstate '28000' then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ begin
  begin perform public.save_vendor_invoice_details(current_setting('test.vendor_a')::uuid, null, null, '{}', null, null, null, 'NGN'); raise exception 'FAIL: anon called it';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'ALL VENDOR INVOICE DETAILS TESTS PASSED' as result;

rollback;
