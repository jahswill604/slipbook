-- Tenant isolation tests for the tenant core migration.
-- Run AFTER applying supabase/migrations/20261219000001_tenant_core.sql, in a
-- DEVELOPMENT Supabase project only (SQL editor or psql as the postgres role).
-- Everything runs in one transaction and is rolled back at the end.
-- Success = the final NOTICE line. Any failure raises an exception starting
-- with FAIL.
--
-- Note: inserting into auth.users with only (id, email) works on current
-- Supabase; if your project requires more columns, add them to the seed.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'alice@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b2', 'bob@test.invalid'),
  ('00000000-0000-0000-0000-0000000000c3', 'carol@test.invalid');

-- Alice creates vendor A.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_a', public.create_vendor('Alice Gadgets')::text, true);
reset role;

-- Bob creates vendor B.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.vendor_b', public.create_vendor('Bob Fashion')::text, true);
reset role;

-- Carol is staff (not owner) of vendor A. Seeded as postgres.
insert into public.vendor_members (vendor_id, user_id, role)
values (current_setting('test.vendor_a')::uuid,
        '00000000-0000-0000-0000-0000000000c3', 'staff');

-- ===== Alice (owner of A) =====
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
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

do $$
declare n int;
begin
  update public.vendors set name = 'hacked'
    where id = current_setting('test.vendor_b')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: alice updated vendor B'; end if;

  update public.vendors set name = 'Alice Gadgets Ltd'
    where id = current_setting('test.vendor_a')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: owner could not rename own vendor'; end if;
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
    values (current_setting('test.vendor_b')::uuid,
            '00000000-0000-0000-0000-0000000000a1', 'owner');
    raise exception 'FAIL: alice added herself to vendor B';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.vendor_members set role = 'owner'
      where user_id = '00000000-0000-0000-0000-0000000000c3';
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
    perform public.create_vendor('   ');
    raise exception 'FAIL: blank vendor name accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

-- ===== Carol (staff of A) =====
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;

do $$
declare n int;
begin
  select count(*) into n from public.vendors;
  if n <> 1 then raise exception 'FAIL: carol sees % vendors, expected 1', n; end if;

  update public.vendors set name = 'staff rename'
    where id = current_setting('test.vendor_a')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: staff member renamed the vendor'; end if;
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
    perform public.create_vendor('anon vendor');
    raise exception 'FAIL: anon can call create_vendor';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin raise notice 'ALL TENANT ISOLATION TESTS PASSED'; end $$;

rollback;
