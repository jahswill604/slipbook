-- Storage and audit tests. Run AFTER every migration, in a DEVELOPMENT project.
-- Users are Clerk-style text ids from the JWT `sub` claim; no auth.users rows.
-- One transaction, rolled back at the end. Success = final result row;
-- any failure raises an exception starting with FAIL.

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

insert into storage.objects (bucket_id, name)
values ('receipt-images', current_setting('test.vendor_b') || '/bob-receipt.jpg');

-- ===== postgres-level checks =====
do $$
declare n int;
begin
  select count(*) into n from storage.buckets
    where id in ('receipt-samples','receipt-images','receipt-pdfs') and public = false;
  if n <> 3 then raise exception 'FAIL: expected 3 private buckets, found %', n; end if;

  select count(*) into n from public.audit_logs where action = 'vendor.created';
  if n <> 2 then raise exception 'FAIL: create_vendor wrote % audit rows, expected 2', n; end if;

  select count(*) into n from public.audit_logs
    where action = 'vendor.created' and actor_user_id = 'user_test_alice';
  if n <> 1 then raise exception 'FAIL: audit row does not carry alice text id (% found)', n; end if;

  begin
    update public.audit_logs set action = 'tampered';
    raise exception 'FAIL: audit_logs row was updated';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.audit_logs;
    raise exception 'FAIL: audit_logs row was deleted';
  exception when insufficient_privilege then null;
  end;
  begin
    truncate public.audit_logs;
    raise exception 'FAIL: audit_logs was truncated';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== Alice (owner of A) =====
select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.audit_logs;
  if n <> 1 then raise exception 'FAIL: alice sees % audit rows, expected 1', n; end if;

  select count(*) into n from public.audit_logs
    where vendor_id = current_setting('test.vendor_b')::uuid;
  if n <> 0 then raise exception 'FAIL: alice reads vendor B audit log'; end if;

  begin
    insert into public.audit_logs (actor_type, action) values ('user', 'forged');
    raise exception 'FAIL: client inserted an audit row';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.audit_logs set action = 'x';
    raise exception 'FAIL: client updated an audit row';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.audit_logs;
    raise exception 'FAIL: client deleted an audit row';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$
declare n int;
begin
  insert into storage.objects (bucket_id, name)
    values ('receipt-images', current_setting('test.vendor_a') || '/a1.jpg');
  insert into storage.objects (bucket_id, name)
    values ('receipt-samples', current_setting('test.vendor_a') || '/sample.png');

  begin
    insert into storage.objects (bucket_id, name)
      values ('receipt-images', current_setting('test.vendor_b') || '/evil.jpg');
    raise exception 'FAIL: alice uploaded into vendor B folder';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('receipt-pdfs', current_setting('test.vendor_a') || '/forged.pdf');
    raise exception 'FAIL: client uploaded a PDF';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('receipt-images', 'junk/x.jpg');
    raise exception 'FAIL: non-uuid folder accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('receipt-images', 'root.jpg');
    raise exception 'FAIL: root-level object accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('some-other-bucket', current_setting('test.vendor_a') || '/x.jpg');
    raise exception 'FAIL: upload to unrelated bucket accepted';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  select count(*) into n from storage.objects;
  if n <> 2 then raise exception 'FAIL: alice sees % objects, expected 2', n; end if;

  select count(*) into n from storage.objects
    where name like current_setting('test.vendor_b') || '/%';
  if n <> 0 then raise exception 'FAIL: alice sees vendor B objects'; end if;

  begin
    update storage.objects set name = current_setting('test.vendor_a') || '/renamed.jpg';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: client updated storage objects'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from storage.objects;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: client deleted storage objects'; end if;
  exception when insufficient_privilege then null;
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
  select count(*) into n from public.audit_logs;
  if n <> 0 then raise exception 'FAIL: staff reads audit log (% rows)', n; end if;

  insert into storage.objects (bucket_id, name)
    values ('receipt-images', current_setting('test.vendor_a') || '/carol.jpg');

  select count(*) into n from storage.objects;
  if n <> 3 then raise exception 'FAIL: carol sees % objects, expected 3', n; end if;
end $$;
reset role;

-- ===== Authenticated role but no subject claim =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects;
  if n <> 0 then raise exception 'FAIL: token without sub sees % objects', n; end if;

  select count(*) into n from public.audit_logs;
  if n <> 0 then raise exception 'FAIL: token without sub reads % audit rows', n; end if;

  begin
    insert into storage.objects (bucket_id, name)
      values ('receipt-images', current_setting('test.vendor_a') || '/nosub.jpg');
    raise exception 'FAIL: token without sub uploaded a file';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ===== Suspended vendor cannot upload =====
update public.vendors set status = 'suspended'
  where id = current_setting('test.vendor_a')::uuid;

select set_config('request.jwt.claims',
  '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    insert into storage.objects (bucket_id, name)
      values ('receipt-images', current_setting('test.vendor_a') || '/late.jpg');
    raise exception 'FAIL: suspended vendor uploaded a file';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ===== Anonymous =====
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
declare n int;
begin
  begin
    select count(*) into n from storage.objects;
    if n <> 0 then raise exception 'FAIL: anon sees % objects', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('receipt-images', current_setting('test.vendor_a') || '/anon.jpg');
    raise exception 'FAIL: anon uploaded a file';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.audit_logs;
    raise exception 'FAIL: anon reads audit_logs';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'ALL STORAGE AND AUDIT TESTS PASSED' as result;

rollback;
