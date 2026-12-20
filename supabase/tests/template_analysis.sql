-- Template analysis runs (migration 20261220000007).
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

-- ===== Alice (owner of a PENDING vendor) has two uploaded samples =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r record;
begin
  select * into r from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/png', 1000);
  perform public.complete_template_sample_upload(r.o_sample_id, 'image/png', 1000);
  perform set_config('test.sample_1', r.o_sample_id::text, true);
  select * into r from public.begin_template_sample_upload(current_setting('test.vendor_a')::uuid, 'image/png', 1000);
  perform public.complete_template_sample_upload(r.o_sample_id, 'image/png', 1000);
  perform set_config('test.sample_2', r.o_sample_id::text, true);
end $$;
reset role;

-- ===== No session: refused =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '28000');
reset role;

-- ===== Other vendors and staff cannot analyse Alice's sample =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '42501');
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '42501');
reset role;

-- A sample id that does not exist is refused the same way (no information leak).
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  $q$select public.begin_template_analysis('00000000-0000-0000-0000-000000000000'::uuid)$q$, '42501');

-- ===== Alice starts a run; a second start is refused while it runs =====
select set_config('test.run_1', public.begin_template_analysis(current_setting('test.sample_1')::uuid)::text, true);
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '55006');
reset role;

do $$
declare r public.template_analysis_runs%rowtype;
begin
  select * into r from public.template_analysis_runs where id = current_setting('test.run_1')::uuid;
  if r.status <> 'running' then raise exception 'FAIL: new run status is %', r.status; end if;
  if r.vendor_id <> current_setting('test.vendor_a')::uuid then raise exception 'FAIL: run has the wrong vendor'; end if;
  if r.requested_by <> 'user_test_alice' then raise exception 'FAIL: wrong requester'; end if;
end $$;

-- ===== Completing =====
set local role authenticated;
-- Only a JSON object is accepted, and a model name is required.
select public.test_expect_sqlstate(
  format($q$select public.complete_template_analysis(%L::uuid, '[1]'::jsonb, 'model-x')$q$, current_setting('test.run_1')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.complete_template_analysis(%L::uuid, '{"a":1}'::jsonb, '')$q$, current_setting('test.run_1')), '22023');
reset role;

-- Bob cannot complete Alice's run.
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.complete_template_analysis(%L::uuid, '{"a":1}'::jsonb, 'model-x')$q$, current_setting('test.run_1')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.fail_template_analysis(%L::uuid, 'timeout')$q$, current_setting('test.run_1')), '42501');
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.complete_template_analysis(
  current_setting('test.run_1')::uuid, '{"source":"ai","definition":{"x":1}}'::jsonb, 'model-x');
-- Completing twice is refused.
select public.test_expect_sqlstate(
  format($q$select public.complete_template_analysis(%L::uuid, '{"a":1}'::jsonb, 'model-x')$q$, current_setting('test.run_1')), 'P0001');
reset role;

do $$
declare r public.template_analysis_runs%rowtype; meta jsonb; n int;
begin
  select * into r from public.template_analysis_runs where id = current_setting('test.run_1')::uuid;
  if r.status <> 'succeeded' or r.model <> 'model-x' or r.result is null or r.finished_at is null then
    raise exception 'FAIL: completed run not recorded correctly';
  end if;
  select count(*) into n from public.audit_logs
    where action = 'template_analysis.started' and target_id = current_setting('test.run_1');
  if n <> 1 then raise exception 'FAIL: expected 1 started audit entry, found %', n; end if;
  select metadata into meta from public.audit_logs
    where action = 'template_analysis.succeeded' and target_id = current_setting('test.run_1');
  if meta is null then raise exception 'FAIL: no template_analysis.succeeded audit entry'; end if;
  if meta ? 'result' or meta ? 'definition' then raise exception 'FAIL: audit metadata holds the result'; end if;
  if meta ->> 'model' <> 'model-x' then raise exception 'FAIL: audit model is wrong'; end if;
end $$;

-- ===== Reading: members see their vendor's runs, other vendors do not =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.template_analysis_runs;
  if n <> 0 then raise exception 'FAIL: bob can see % run(s) that are not his', n; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.template_analysis_runs;
  if n <> 1 then raise exception 'FAIL: staff should see the vendor''s 1 run, saw %', n; end if;
end $$;
reset role;

-- ===== Clients cannot write the table directly =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$insert into public.template_analysis_runs (vendor_id, sample_id, requested_by)
            values (%L::uuid, %L::uuid, 'user_test_alice')$q$,
         current_setting('test.vendor_a'), current_setting('test.sample_1')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.template_analysis_runs set status = 'failed' where id = %L::uuid$q$, current_setting('test.run_1')), '42501');
select public.test_expect_sqlstate(
  format($q$delete from public.template_analysis_runs where id = %L::uuid$q$, current_setting('test.run_1')), '42501');
reset role;

-- ===== Failing a run, and repeating it =====
set local role authenticated;
select set_config('test.run_2', public.begin_template_analysis(current_setting('test.sample_1')::uuid)::text, true);
select public.test_expect_sqlstate(
  format($q$select public.fail_template_analysis(%L::uuid, 'not_a_real_code')$q$, current_setting('test.run_2')), '22023');
select public.fail_template_analysis(current_setting('test.run_2')::uuid, 'rate_limited');
select public.fail_template_analysis(current_setting('test.run_2')::uuid, 'rate_limited');
-- A failed run cannot then be completed.
select public.test_expect_sqlstate(
  format($q$select public.complete_template_analysis(%L::uuid, '{"a":1}'::jsonb, 'model-x')$q$, current_setting('test.run_2')), 'P0001');
reset role;

do $$
declare r public.template_analysis_runs%rowtype; n int;
begin
  select * into r from public.template_analysis_runs where id = current_setting('test.run_2')::uuid;
  if r.status <> 'failed' or r.failure_code <> 'rate_limited' or r.finished_at is null then
    raise exception 'FAIL: failed run not recorded correctly';
  end if;
  select count(*) into n from public.audit_logs
    where action = 'template_analysis.failed' and target_id = current_setting('test.run_2');
  if n <> 1 then raise exception 'FAIL: expected 1 failed audit entry, found %', n; end if;
end $$;

-- ===== Limit of 5 runs per sample in 24 hours =====
set local role authenticated;
do $$
declare i int; run_id uuid;
begin
  -- Two runs exist for sample 1; three more make five.
  for i in 1..3 loop
    run_id := public.begin_template_analysis(current_setting('test.sample_1')::uuid);
    perform public.fail_template_analysis(run_id, 'timeout');
  end loop;
end $$;
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '54000');
reset role;

-- ===== A run left running is closed as timed out, and a new one can start =====
set local role authenticated;
select set_config('test.run_s1', public.begin_template_analysis(current_setting('test.sample_2')::uuid)::text, true);
reset role;

update public.template_analysis_runs
  set created_at = now() - interval '10 minutes'
  where id = current_setting('test.run_s1')::uuid;

set local role authenticated;
select set_config('test.run_s2', public.begin_template_analysis(current_setting('test.sample_2')::uuid)::text, true);
reset role;

do $$
declare r public.template_analysis_runs%rowtype;
begin
  select * into r from public.template_analysis_runs where id = current_setting('test.run_s1')::uuid;
  if r.status <> 'failed' or r.failure_code <> 'timeout' then
    raise exception 'FAIL: stale run should be failed with timeout, is % / %', r.status, r.failure_code;
  end if;
  select * into r from public.template_analysis_runs where id = current_setting('test.run_s2')::uuid;
  if r.status <> 'running' then raise exception 'FAIL: the new run should be running'; end if;
end $$;

-- ===== A removed sample cannot be analysed =====
set local role authenticated;
select public.remove_template_sample(current_setting('test.sample_2')::uuid);
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_2')), 'P0001');
reset role;

-- ===== A suspended vendor cannot start an analysis =====
update public.vendors set status = 'suspended' where id = current_setting('test.vendor_a')::uuid;

set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.begin_template_analysis(%L::uuid)$q$, current_setting('test.sample_1')), '55000');
reset role;

select 'ALL TEMPLATE ANALYSIS TESTS PASSED' as result;

rollback;
