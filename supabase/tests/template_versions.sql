-- Template versions and approve_template (migration 20261220000008).
-- Run AFTER applying every migration in supabase/migrations, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final result row. Any failure raises an exception starting
-- with FAIL.

begin;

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

create function public.test_assert(p_ok boolean, p_msg text)
returns void
language plpgsql
as $$
begin
  if p_ok is not true then
    raise exception 'FAIL: %', p_msg;
  end if;
end;
$$;

-- A minimal definition. p_header_prov and p_table_prov are the provenance objects of
-- one header element (key biz_name) and of the item table.
create function public.test_def(p_header_prov jsonb, p_table_prov jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'documentType', 'invoice',
    'name', 'Test template',
    'header', jsonb_build_array(
      jsonb_build_object('key', 'biz_name', 'kind', 'text', 'provenance', p_header_prov)
    ),
    'itemTable', jsonb_build_object(
      'columns', jsonb_build_array(
        jsonb_build_object('key', 'qty', 'provenance',
          '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb)
      ),
      'provenance', p_table_prov
    )
  );
$$;

create function public.test_clean_def()
returns jsonb
language sql
as $$
  select public.test_def(
    '{"source":"seen","confidence":0.95,"needsConfirmation":false}'::jsonb,
    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb
  );
$$;

-- ===== Two vendors, one staff member =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets', 'other', '+2348031234567', '1 Test Street')::text, true);
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion', 'other', '+2348039999999', '5 Market Road')::text, true);
reset role;

insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid, 'user_test_carol', 'staff');

-- ===== Alice: one succeeded run, one failed run, one running run =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r record; v_run uuid;
begin
  select * into r from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/png', 1000);
  perform public.complete_template_sample_upload(r.o_sample_id, 'image/png', 1000);
  perform set_config('test.sample_1', r.o_sample_id::text, true);
  select * into r from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/png', 1000);
  perform public.complete_template_sample_upload(r.o_sample_id, 'image/png', 1000);
  perform set_config('test.sample_2', r.o_sample_id::text, true);

  v_run := public.begin_template_analysis(current_setting('test.sample_1')::uuid);
  perform public.complete_template_analysis(v_run, '{"x":1}'::jsonb, 'test-model');
  perform set_config('test.run_ok', v_run::text, true);

  v_run := public.begin_template_analysis(current_setting('test.sample_2')::uuid);
  perform public.fail_template_analysis(v_run, 'timeout');
  perform set_config('test.run_failed', v_run::text, true);

  v_run := public.begin_template_analysis(current_setting('test.sample_2')::uuid);
  perform set_config('test.run_running', v_run::text, true);
end $$;
reset role;

-- ===== Bob: one succeeded run (for the cross-vendor checks) =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r record; v_run uuid;
begin
  select * into r from public.begin_template_sample_upload(current_setting('test.vendor_b')::uuid, 'image/png', 1000);
  perform public.complete_template_sample_upload(r.o_sample_id, 'image/png', 1000);
  v_run := public.begin_template_analysis(r.o_sample_id);
  perform public.complete_template_analysis(v_run, '{"x":1}'::jsonb, 'test-model');
  perform set_config('test.run_bob', v_run::text, true);
end $$;
reset role;

-- ===== No session: refused =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a')),
  '28000');
reset role;

-- ===== Anonymous role: no table access, no function access =====
set local role anon;
select public.test_expect_sqlstate('select * from public.template_versions', '42501');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a')),
  '42501');
reset role;

-- ===== Staff and other vendors cannot approve =====
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a')),
  '42501');
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a')),
  '42501');
select public.test_expect_sqlstate(
  'select * from public.approve_template(null, null, public.test_clean_def(), array[]::text[])', '42501');
reset role;

-- ===== Alice: run checks =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
-- a run of another vendor
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, %L, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a'), current_setting('test.run_bob')),
  '42501');
-- an unknown run
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, %L, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a'), gen_random_uuid()),
  '42501');
-- a failed run and a run still running
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, %L, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a'), current_setting('test.run_failed')),
  '55000');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, %L, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a'), current_setting('test.run_running')),
  '55000');

-- ===== Alice: definition checks =====
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, null, array[]::text[])', current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, %L::jsonb, array[]::text[])', current_setting('test.vendor_a'), '[1,2]'), '22023');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def() || %L::jsonb, array[]::text[])', current_setting('test.vendor_a'), '{"schemaVersion":2}'), '22023');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def() || %L::jsonb, array[]::text[])', current_setting('test.vendor_a'), '{"documentType":"receipt"}'), '22023');
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def() || %L::jsonb, array[]::text[])', current_setting('test.vendor_a'), '{"schemaVersion":"1"}'), '22023');

-- ===== Alice: flagged items must be confirmed =====
-- needsConfirmation true on a header element
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"seen","confidence":0.95,"needsConfirmation":true}'::jsonb,
                    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb), array[]::text[])$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
-- inferred, even though the flag says false: the database applies the rule itself
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"inferred","confidence":0.95,"needsConfirmation":false}'::jsonb,
                    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb), array[]::text[])$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
-- low confidence, flag says false
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"seen","confidence":0.5,"needsConfirmation":false}'::jsonb,
                    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb), array[]::text[])$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
-- a flagged item table is confirmed by the key itemTable
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"seen","confidence":0.95,"needsConfirmation":false}'::jsonb,
                    '{"source":"inferred","confidence":0.9,"needsConfirmation":true}'::jsonb), array['biz_name'])$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
-- confirming a different key does not help; null confirmations do not help
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"seen","confidence":0.95,"needsConfirmation":true}'::jsonb,
                    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb), array['qty'])$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
select public.test_expect_sqlstate(
  format($q$select * from public.approve_template(%L, %L,
    public.test_def('{"source":"seen","confidence":0.95,"needsConfirmation":true}'::jsonb,
                    '{"source":"seen","confidence":0.9,"needsConfirmation":false}'::jsonb), null)$q$,
    current_setting('test.vendor_a'), current_setting('test.run_ok')),
  '23514');
-- a rejected approval leaves nothing behind
select public.test_assert(
  (select count(*) from public.template_versions where vendor_id = current_setting('test.vendor_a')::uuid) = 0,
  'a refused approval created a version');

-- ===== Alice: approvals, numbering and superseding =====
do $$
declare r record; v_def jsonb;
begin
  -- version 1: from a succeeded run, one flagged header element and a flagged table, both confirmed
  v_def := public.test_def('{"source":"seen","confidence":0.95,"needsConfirmation":true}'::jsonb,
                           '{"source":"inferred","confidence":0.9,"needsConfirmation":true}'::jsonb);
  select * into r from public.approve_template(
    current_setting('test.vendor_a')::uuid, current_setting('test.run_ok')::uuid, v_def,
    array['biz_name', 'itemTable', 'not_a_flagged_key']);
  perform public.test_assert(r.o_version_number = 1, 'first version should be number 1');
  perform set_config('test.version_1', r.o_version_id::text, true);

  perform public.test_assert(
    (select confirmed_keys from public.template_versions where id = r.o_version_id) = array['biz_name', 'itemTable'],
    'only the flagged keys should be recorded as confirmed');
  perform public.test_assert(
    (select definition from public.template_versions where id = r.o_version_id) = v_def,
    'the stored definition should equal the approved one');
  perform public.test_assert(
    (select source_run_id from public.template_versions where id = r.o_version_id) = current_setting('test.run_ok')::uuid,
    'the version should record its analysis run');

  -- version 2: the standard layout, no run, nothing flagged
  select * into r from public.approve_template(
    current_setting('test.vendor_a')::uuid, null, public.test_clean_def(), array[]::text[]);
  perform public.test_assert(r.o_version_number = 2, 'second version should be number 2');
  perform set_config('test.version_2', r.o_version_id::text, true);
  perform public.test_assert(
    (select source_run_id from public.template_versions where id = r.o_version_id) is null,
    'a standard-layout version has no run');
  perform public.test_assert(
    (select confirmed_keys from public.template_versions where id = r.o_version_id) = '{}',
    'nothing flagged means no confirmed keys');
end $$;

do $$
begin
  perform public.test_assert(
    (select status from public.template_versions where id = current_setting('test.version_1')::uuid) = 'superseded',
    'version 1 should be superseded');
  perform public.test_assert(
    (select superseded_at from public.template_versions where id = current_setting('test.version_1')::uuid) is not null,
    'version 1 should have a superseded time');
  perform public.test_assert(
    (select status from public.template_versions where id = current_setting('test.version_2')::uuid) = 'active',
    'version 2 should be active');
  perform public.test_assert(
    (select count(*) from public.template_versions
      where vendor_id = current_setting('test.vendor_a')::uuid and status = 'active') = 1,
    'exactly one version should be active');
end $$;

-- ===== Clients cannot write the table directly =====
select public.test_expect_sqlstate(
  format($q$insert into public.template_versions (vendor_id, version_number, definition, approved_by)
            values (%L, 9, '{}'::jsonb, 'user_test_alice')$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set definition = '{}'::jsonb where id = %L$q$, current_setting('test.version_2')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set status = 'active', superseded_at = null where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$delete from public.template_versions where id = %L$q$, current_setting('test.version_2')), '42501');
reset role;

-- ===== Reads: staff of the vendor see its versions; other vendors see none =====
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
select public.test_assert((select count(*) from public.template_versions) = 2, 'staff should see the vendor''s two versions');
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_assert((select count(*) from public.template_versions) = 0, 'another vendor must not see any version');
reset role;

-- ===== Immutability holds even for the table owner (the trigger) =====
select public.test_expect_sqlstate(
  format($q$update public.template_versions set definition = '{}'::jsonb where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set version_number = 7 where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set confirmed_keys = '{}' where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set status = 'active', superseded_at = null where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_versions set superseded_at = now() + interval '1 day' where id = %L$q$, current_setting('test.version_1')), '42501');
select public.test_expect_sqlstate(
  format($q$delete from public.template_versions where id = %L$q$, current_setting('test.version_1')), '42501');

-- A version cannot be pointed at a different analysis run, and a second active version
-- cannot exist even if the function is bypassed.
select public.test_expect_sqlstate(
  format($q$update public.template_versions set source_run_id = %L where id = %L$q$,
    current_setting('test.run_ok'), current_setting('test.version_2')), '42501');
select public.test_expect_sqlstate(
  format($q$insert into public.template_versions (vendor_id, version_number, definition, approved_by)
            values (%L, 99, '{}'::jsonb, 'user_test_alice')$q$, current_setting('test.vendor_a')), '23505');

-- Grants: clients may only read.
select public.test_assert(
  has_table_privilege('authenticated', 'public.template_versions', 'SELECT')
  and not has_table_privilege('authenticated', 'public.template_versions', 'INSERT')
  and not has_table_privilege('authenticated', 'public.template_versions', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.template_versions', 'DELETE')
  and not has_table_privilege('authenticated', 'public.template_versions', 'TRUNCATE')
  and not has_table_privilege('anon', 'public.template_versions', 'SELECT'),
  'clients should have read access only');

-- ===== Audit entries: ids and counts only, never the definition =====
select public.test_assert(
  (select count(*) from public.audit_logs
    where vendor_id = current_setting('test.vendor_a')::uuid and action = 'template.approved') = 2,
  'two template.approved audit entries expected');
select public.test_assert(
  (select metadata ->> 'version_number' from public.audit_logs
    where target_id = current_setting('test.version_2') and action = 'template.approved') = '2'
  and (select metadata ->> 'superseded_version_id' from public.audit_logs
    where target_id = current_setting('test.version_2') and action = 'template.approved') = current_setting('test.version_1'),
  'audit entry should record the version number and the version it superseded');
select public.test_assert(
  (select metadata ->> 'confirmed_count' from public.audit_logs
    where target_id = current_setting('test.version_1') and action = 'template.approved') = '2',
  'audit entry should record how many items were confirmed');
select public.test_assert(
  not exists (select 1 from public.audit_logs
    where action = 'template.approved'
      and (metadata ? 'definition' or metadata::text like '%biz_name%' or metadata::text like '%Test template%')),
  'audit entries must not contain the definition');

-- ===== Suspended vendor cannot approve =====
update public.vendors set status = 'suspended' where id = current_setting('test.vendor_a')::uuid;
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_a')),
  '55000');
reset role;
update public.vendors set status = 'pending' where id = current_setting('test.vendor_a')::uuid;

-- ===== Approval limit: 20 per vendor in 24 hours (Bob) =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$
declare i int; r record;
begin
  for i in 1..20 loop
    select * into r from public.approve_template(
      current_setting('test.vendor_b')::uuid, null, public.test_clean_def(), array[]::text[]);
    perform public.test_assert(r.o_version_number = i, 'numbers should count up per vendor');
  end loop;
end $$;
select public.test_expect_sqlstate(
  format('select * from public.approve_template(%L, null, public.test_clean_def(), array[]::text[])', current_setting('test.vendor_b')),
  '54000');
select public.test_assert(
  (select count(*) from public.template_versions where status = 'active') = 1,
  'Bob should still have exactly one active version');
reset role;

-- ===== Erasure: removing a sample keeps the version; removing the vendor removes versions =====
delete from public.receipt_template_samples where id = current_setting('test.sample_1')::uuid;
select public.test_assert(
  exists (select 1 from public.template_versions
           where id = current_setting('test.version_1')::uuid and source_run_id is null),
  'erasing the sample should keep the version and clear its run link');
select public.test_assert(
  (select definition from public.template_versions where id = current_setting('test.version_1')::uuid) is not null,
  'the approved definition should survive erasure of the sample');

delete from public.vendors where id = current_setting('test.vendor_a')::uuid;
select public.test_assert(
  not exists (select 1 from public.template_versions where vendor_id = current_setting('test.vendor_a')::uuid),
  'erasing a vendor should erase its template versions');
select public.test_assert(
  exists (select 1 from public.template_versions where vendor_id = current_setting('test.vendor_b')::uuid),
  'erasing one vendor must not touch another vendor''s versions');

select 'ALL TEMPLATE VERSION TESTS PASSED' as result;

rollback;
