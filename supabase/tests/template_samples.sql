-- Receipt template samples (migration 20261220000006).
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

-- Helper that exists only inside this transaction: runs a statement as the current
-- role and requires it to fail with the given SQLSTATE.
create function public.test_expect_sqlstate(p_sql text, p_state text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_state then
      raise exception 'FAIL: expected sqlstate % but got % (%) for: %', p_state, sqlstate, sqlerrm, p_sql;
    end if;
    return;
  end;
  raise exception 'FAIL: expected sqlstate % but the statement succeeded: %', p_state, p_sql;
end;
$$;

-- ===== Two vendors =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets', 'other', '+2348031234567', '1 Test Street')::text, true);
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion', 'other', '+2348039999999', '5 Market Road')::text, true);
reset role;

-- Carol is staff at Alice's business.
insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid, 'user_test_carol', 'staff');

-- ===== No session: refused =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')),
  '28000');
reset role;

-- ===== Alice (owner of a PENDING vendor) can begin an upload =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.sample_1', (select o_sample_id::text from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/png', 1000)), true);
select set_config('test.path_1', (select storage_path from public.receipt_template_samples where id = current_setting('test.sample_1')::uuid), true);
reset role;

do $$
declare r public.receipt_template_samples%rowtype;
begin
  select * into r from public.receipt_template_samples where id = current_setting('test.sample_1')::uuid;
  if r.status <> 'pending_upload' then raise exception 'FAIL: new sample status is %', r.status; end if;
  if r.storage_path <> current_setting('test.vendor_a') || '/template-samples/' || r.id::text || '.png' then
    raise exception 'FAIL: unexpected storage path';
  end if;
  if r.uploaded_by <> 'user_test_alice' then raise exception 'FAIL: wrong uploader'; end if;
end $$;

-- ===== Input validation =====
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'application/pdf', 1000)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 0)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 10485761)$q$, current_setting('test.vendor_a')), '22023');
reset role;

-- ===== Other vendors and staff cannot use or see Alice's samples =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.complete_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.sample_1')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.reject_template_sample_upload(%L::uuid)$q$, current_setting('test.sample_1')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.remove_template_sample(%L::uuid)$q$, current_setting('test.sample_1')), '42501');
do $$
declare n int;
begin
  select count(*) into n from public.receipt_template_samples;
  if n <> 0 then raise exception 'FAIL: bob can see % sample row(s) that are not his', n; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.receipt_template_samples;
  if n <> 1 then raise exception 'FAIL: staff should see the vendor''s 1 sample, saw %', n; end if;
end $$;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '42501');
reset role;

-- ===== Clients cannot write the table directly =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$insert into public.receipt_template_samples (vendor_id, uploaded_by, storage_path, mime_type, size_bytes)
            values (%L::uuid, 'user_test_alice', %L, 'image/png', 10)$q$,
         current_setting('test.vendor_a'), current_setting('test.vendor_a') || '/template-samples/x.png'),
  '42501');
select public.test_expect_sqlstate(
  format($q$update public.receipt_template_samples set status = 'uploaded' where id = %L::uuid$q$, current_setting('test.sample_1')),
  '42501');
select public.test_expect_sqlstate(
  format($q$delete from public.receipt_template_samples where id = %L::uuid$q$, current_setting('test.sample_1')),
  '42501');
reset role;

-- ===== Completing =====
set local role authenticated;
-- The type must match what was declared.
select public.test_expect_sqlstate(
  format($q$select public.complete_template_sample_upload(%L::uuid, 'image/jpeg', 1000)$q$, current_setting('test.sample_1')), '22023');
select public.complete_template_sample_upload(current_setting('test.sample_1')::uuid, 'image/png', 2048);
-- Completing twice is refused.
select public.test_expect_sqlstate(
  format($q$select public.complete_template_sample_upload(%L::uuid, 'image/png', 2048)$q$, current_setting('test.sample_1')), 'P0001');
reset role;

do $$
declare r public.receipt_template_samples%rowtype; meta jsonb;
begin
  select * into r from public.receipt_template_samples where id = current_setting('test.sample_1')::uuid;
  if r.status <> 'uploaded' or r.size_bytes <> 2048 or r.uploaded_at is null then
    raise exception 'FAIL: completed sample not recorded correctly';
  end if;
  select metadata into meta from public.audit_logs
    where action = 'template_sample.uploaded' and vendor_id = current_setting('test.vendor_a')::uuid;
  if meta is null then raise exception 'FAIL: no template_sample.uploaded audit entry'; end if;
  if meta ? 'storage_path' or meta ? 'file_name' then raise exception 'FAIL: audit metadata holds a path or file name'; end if;
  if (meta ->> 'size_bytes')::int <> 2048 then raise exception 'FAIL: audit size is wrong'; end if;
end $$;

-- ===== Per-vendor limit of 5 =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r record; i int;
begin
  for i in 1..4 loop
    select * into r from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/webp', 1000);
    perform public.complete_template_sample_upload(r.o_sample_id, 'image/webp', 1000);
  end loop;
end $$;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '54000');
reset role;

-- The limit is per vendor: Bob is not affected.
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select * from public.begin_template_sample_upload(current_setting('test.vendor_b')::uuid, 'image/jpeg', 1000);
reset role;

-- ===== Removing frees a slot, and repeating it is harmless =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.remove_template_sample(current_setting('test.sample_1')::uuid);
select public.remove_template_sample(current_setting('test.sample_1')::uuid);
select set_config('test.sample_6', (select o_sample_id::text from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/jpeg', 1000)), true);
reset role;

do $$
declare n int;
begin
  select count(*) into n from public.audit_logs
    where action = 'template_sample.removed' and target_id = current_setting('test.sample_1');
  if n <> 1 then raise exception 'FAIL: expected 1 removed audit entry, found %', n; end if;
end $$;

-- ===== Rejecting a pending sample, and repeating it =====
set local role authenticated;
select public.reject_template_sample_upload(current_setting('test.sample_6')::uuid);
select public.reject_template_sample_upload(current_setting('test.sample_6')::uuid);
-- A live sample cannot be "rejected".
select public.test_expect_sqlstate(
  format($q$select public.reject_template_sample_upload(%L::uuid)$q$,
         (select id::text from public.receipt_template_samples where status = 'uploaded' limit 1)), 'P0001');
reset role;

-- ===== Storage: clients may delete only pending, rejected or removed files =====
-- Direct deletes from storage.objects are normally blocked in favour of the Storage
-- API; this flag lets the test exercise the row-level policy itself.
select set_config('storage.allow_delete_query', 'true', true);

insert into storage.objects (bucket_id, name)
select 'receipt-samples', storage_path from public.receipt_template_samples
where id in (current_setting('test.sample_1')::uuid, current_setting('test.sample_6')::uuid);
insert into storage.objects (bucket_id, name)
select 'receipt-samples', storage_path from public.receipt_template_samples where status = 'uploaded' and vendor_id = current_setting('test.vendor_a')::uuid limit 1;

-- Bob (another vendor) deletes nothing.
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  delete from storage.objects where bucket_id = 'receipt-samples';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: bob deleted % object(s) of another vendor', n; end if;
end $$;
reset role;

-- Carol (staff) deletes nothing.
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  delete from storage.objects where bucket_id = 'receipt-samples';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: staff deleted % object(s)', n; end if;
end $$;
reset role;

-- Alice deletes the removed and rejected files, but not the live one.
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  delete from storage.objects where bucket_id = 'receipt-samples';
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'FAIL: alice should delete exactly 2 cleanup files, deleted %', n; end if;
end $$;
reset role;

do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'receipt-samples';
  if n <> 1 then raise exception 'FAIL: the live sample file must remain, % file(s) left', n; end if;
end $$;

-- ===== A suspended vendor cannot upload, complete or remove =====
update public.vendors set status = 'suspended' where id = current_setting('test.vendor_a')::uuid;

set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select * from public.begin_template_sample_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '55000');
select public.test_expect_sqlstate(
  format($q$select public.remove_template_sample(%L::uuid)$q$,
         (select id::text from public.receipt_template_samples where status = 'uploaded' limit 1)), '55000');
reset role;

select 'ALL TEMPLATE SAMPLE TESTS PASSED' as result;

rollback;
