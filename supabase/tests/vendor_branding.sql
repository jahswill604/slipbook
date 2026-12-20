-- Vendor branding (migration 20261220000009).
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

-- ===== Two vendors, plus staff at Alice's =====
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

-- ===== No session: refused =====
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'a@b.co', null, null)$q$, current_setting('test.vendor_a')), '28000');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '28000');
reset role;

-- ===== Alice saves branding =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.update_vendor_branding(current_setting('test.vendor_a')::uuid, '  Sales@AliceGadgets.NG ', ' Quality gadgets, fair prices ', '+2348031234567');
reset role;

do $$
declare r public.vendors%rowtype; meta jsonb;
begin
  select * into r from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if r.email <> 'sales@alicegadgets.ng' then raise exception 'FAIL: email not trimmed and lower-cased: %', r.email; end if;
  if r.tagline <> 'Quality gadgets, fair prices' then raise exception 'FAIL: tagline not trimmed'; end if;
  if r.whatsapp_phone <> '+2348031234567' then raise exception 'FAIL: whatsapp not saved'; end if;
  select metadata into meta from public.audit_logs
    where action = 'vendor.branding_updated' and vendor_id = r.id;
  if meta is null then raise exception 'FAIL: no vendor.branding_updated audit entry'; end if;
  if meta::text like '%alicegadgets%' or meta::text like '%Quality%' or meta::text like '%2348031234567%' then
    raise exception 'FAIL: audit metadata holds a value';
  end if;
  if jsonb_array_length(meta -> 'fields') <> 3 then raise exception 'FAIL: expected 3 changed field names'; end if;
end $$;

-- Saving the same values again writes nothing and adds no audit entry.
set local role authenticated;
select public.update_vendor_branding(current_setting('test.vendor_a')::uuid, 'sales@alicegadgets.ng', 'Quality gadgets, fair prices', '+2348031234567');
reset role;
do $$
declare n int;
begin
  select count(*) into n from public.audit_logs where action = 'vendor.branding_updated';
  if n <> 1 then raise exception 'FAIL: unchanged save added an audit entry (% total)', n; end if;
end $$;

-- Blank values clear the fields.
set local role authenticated;
select public.update_vendor_branding(current_setting('test.vendor_a')::uuid, '', '   ', null);
reset role;
do $$
declare r public.vendors%rowtype;
begin
  select * into r from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if r.email is not null or r.tagline is not null or r.whatsapp_phone is not null then
    raise exception 'FAIL: blank values did not clear the fields';
  end if;
end $$;

-- ===== Validation =====
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'not-an-email', null, null)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'a b@c.co', null, null)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, null, %L, null)$q$, current_setting('test.vendor_a'), repeat('x', 121)), '22023');
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, null, null, '08031234567')$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/svg+xml', 1000)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/heic', 1000)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 0)$q$, current_setting('test.vendor_a')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 2097153)$q$, current_setting('test.vendor_a')), '22023');
reset role;

-- ===== Other vendors and staff are refused =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'x@y.co', null, null)$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.remove_vendor_logo(%L::uuid)$q$, current_setting('test.vendor_a')), '42501');
reset role;

select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'x@y.co', null, null)$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '42501');
reset role;

-- ===== Clients cannot write the new columns directly =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$update public.vendors set email = 'x@y.co' where id = %L::uuid$q$, current_setting('test.vendor_a')), '42501');
select public.test_expect_sqlstate(
  format($q$update public.vendors set logo_path = 'x', logo_mime_type = 'image/png' where id = %L::uuid$q$, current_setting('test.vendor_a')), '42501');
reset role;

-- ===== Logo: path, then the stored file, then the record =====
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.logo_path_1', public.begin_vendor_logo_upload(current_setting('test.vendor_a')::uuid, 'image/png', 5000), true);
reset role;

do $$
begin
  if current_setting('test.logo_path_1') !~ ('^' || current_setting('test.vendor_a') || '/logo/[0-9a-f-]{36}\.png$') then
    raise exception 'FAIL: unexpected logo path %', current_setting('test.logo_path_1');
  end if;
  -- Beginning changes nothing.
  if (select logo_path from public.vendors where id = current_setting('test.vendor_a')::uuid) is not null then
    raise exception 'FAIL: begin_vendor_logo_upload recorded a logo';
  end if;
end $$;

-- Two calls never return the same path.
set local role authenticated;
do $$
begin
  if public.begin_vendor_logo_upload(current_setting('test.vendor_a')::uuid, 'image/png', 5000)
     = public.begin_vendor_logo_upload(current_setting('test.vendor_a')::uuid, 'image/png', 5000) then
    raise exception 'FAIL: logo paths repeat';
  end if;
end $$;

-- No file in storage yet: refused.
select public.test_expect_sqlstate(
  format($q$select public.set_vendor_logo(%L::uuid, %L, 'image/png')$q$, current_setting('test.vendor_a'), current_setting('test.logo_path_1')), '22023');
reset role;

-- The file arrives (inserted as postgres; the storage policy is tested further down).
insert into storage.objects (bucket_id, name) values ('vendor-logos', current_setting('test.logo_path_1'));

set local role authenticated;
-- A path that is not this vendor's, the wrong extension, or a free-form path: refused.
select public.test_expect_sqlstate(
  format($q$select public.set_vendor_logo(%L::uuid, %L, 'image/png')$q$, current_setting('test.vendor_a'),
         current_setting('test.vendor_b') || '/logo/0b7c1f0e-6f43-4c0e-9a55-3f2f6a1d9c11.png'), '22023');
select public.test_expect_sqlstate(
  format($q$select public.set_vendor_logo(%L::uuid, %L, 'image/jpeg')$q$, current_setting('test.vendor_a'), current_setting('test.logo_path_1')), '22023');
select public.test_expect_sqlstate(
  format($q$select public.set_vendor_logo(%L::uuid, %L, 'image/png')$q$, current_setting('test.vendor_a'),
         current_setting('test.vendor_a') || '/logo/../../secret.png'), '22023');
-- Success. There was no previous logo, so nothing comes back to delete.
do $$
declare old text;
begin
  old := public.set_vendor_logo(current_setting('test.vendor_a')::uuid, current_setting('test.logo_path_1'), 'image/png');
  if old is not null then raise exception 'FAIL: first logo returned an old path'; end if;
end $$;
reset role;

do $$
declare r public.vendors%rowtype; meta jsonb;
begin
  select * into r from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if r.logo_path <> current_setting('test.logo_path_1') or r.logo_mime_type <> 'image/png' then
    raise exception 'FAIL: logo not recorded';
  end if;
  select metadata into meta from public.audit_logs where action = 'vendor.logo_set' and vendor_id = r.id;
  if meta is null then raise exception 'FAIL: no vendor.logo_set audit entry'; end if;
  if meta::text like '%/logo/%' then raise exception 'FAIL: audit metadata holds a storage path'; end if;
end $$;

-- ===== Replacing the logo returns the old path =====
set local role authenticated;
select set_config('test.logo_path_2', public.begin_vendor_logo_upload(current_setting('test.vendor_a')::uuid, 'image/webp', 5000), true);
reset role;
insert into storage.objects (bucket_id, name) values ('vendor-logos', current_setting('test.logo_path_2'));
set local role authenticated;
do $$
declare old text;
begin
  old := public.set_vendor_logo(current_setting('test.vendor_a')::uuid, current_setting('test.logo_path_2'), 'image/webp');
  if old is distinct from current_setting('test.logo_path_1') then raise exception 'FAIL: replace did not return the old path'; end if;
end $$;
reset role;

-- ===== Bob cannot set a logo on Alice's business, even with a real file =====
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.set_vendor_logo(%L::uuid, %L, 'image/webp')$q$, current_setting('test.vendor_a'), current_setting('test.logo_path_2')), '42501');
reset role;

-- ===== Storage policies =====
select set_config('storage.allow_delete_query', 'true', true);

-- Bob cannot read, upload to, or delete in Alice's folder.
select set_config('request.jwt.claims', '{"sub":"user_test_bob","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'vendor-logos';
  if n <> 0 then raise exception 'FAIL: bob can see % logo file(s) of another vendor', n; end if;
  delete from storage.objects where bucket_id = 'vendor-logos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: bob deleted % logo file(s)', n; end if;
end $$;
select public.test_expect_sqlstate(
  format($q$insert into storage.objects (bucket_id, name) values ('vendor-logos', %L)$q$,
         current_setting('test.vendor_a') || '/logo/11111111-1111-1111-1111-111111111111.png'), '42501');
reset role;

-- Carol (staff) can read but cannot upload or delete.
select set_config('request.jwt.claims', '{"sub":"user_test_carol","role":"authenticated"}', true);
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'vendor-logos';
  if n <> 2 then raise exception 'FAIL: staff should see the vendor''s 2 logo files, saw %', n; end if;
  delete from storage.objects where bucket_id = 'vendor-logos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: staff deleted % logo file(s)', n; end if;
end $$;
select public.test_expect_sqlstate(
  format($q$insert into storage.objects (bucket_id, name) values ('vendor-logos', %L)$q$,
         current_setting('test.vendor_a') || '/logo/11111111-1111-1111-1111-111111111111.png'), '42501');
reset role;

-- Alice may upload only under her own /logo/ folder.
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('vendor-logos', current_setting('test.vendor_a') || '/logo/11111111-1111-1111-1111-111111111111.png', 'user_test_alice');
select public.test_expect_sqlstate(
  format($q$insert into storage.objects (bucket_id, name) values ('vendor-logos', %L)$q$,
         current_setting('test.vendor_a') || '/other/11111111-1111-1111-1111-111111111111.png'), '42501');
select public.test_expect_sqlstate(
  format($q$insert into storage.objects (bucket_id, name) values ('vendor-logos', %L)$q$,
         current_setting('test.vendor_b') || '/logo/11111111-1111-1111-1111-111111111111.png'), '42501');
-- ...and may delete her logo files.
do $$
declare n int;
begin
  delete from storage.objects where bucket_id = 'vendor-logos';
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'FAIL: alice should delete her 3 logo files, deleted %', n; end if;
end $$;
reset role;

-- ===== Removing the logo =====
set local role authenticated;
do $$
declare old text;
begin
  old := public.remove_vendor_logo(current_setting('test.vendor_a')::uuid);
  if old is distinct from current_setting('test.logo_path_2') then raise exception 'FAIL: remove did not return the logo path'; end if;
  -- Repeating it does nothing.
  if public.remove_vendor_logo(current_setting('test.vendor_a')::uuid) is not null then
    raise exception 'FAIL: second remove returned a path';
  end if;
end $$;
reset role;

do $$
declare r public.vendors%rowtype; n int;
begin
  select * into r from public.vendors where id = current_setting('test.vendor_a')::uuid;
  if r.logo_path is not null or r.logo_mime_type is not null then raise exception 'FAIL: logo not cleared'; end if;
  select count(*) into n from public.audit_logs where action = 'vendor.logo_removed' and vendor_id = r.id;
  if n <> 1 then raise exception 'FAIL: expected 1 vendor.logo_removed audit entry, found %', n; end if;
end $$;

-- ===== Table constraints hold even for the postgres role =====
select public.test_expect_sqlstate(
  format($q$update public.vendors set logo_path = %L where id = %L::uuid$q$, current_setting('test.vendor_a') || '/logo/x.png', current_setting('test.vendor_a')), '23514');
select public.test_expect_sqlstate(
  format($q$update public.vendors set logo_path = %L, logo_mime_type = 'image/png' where id = %L::uuid$q$, current_setting('test.vendor_b') || '/logo/x.png', current_setting('test.vendor_a')), '23514');
select public.test_expect_sqlstate(
  format($q$update public.vendors set email = 'nope' where id = %L::uuid$q$, current_setting('test.vendor_a')), '23514');

-- ===== A suspended vendor cannot change anything =====
update public.vendors set status = 'suspended' where id = current_setting('test.vendor_a')::uuid;
select set_config('request.jwt.claims', '{"sub":"user_test_alice","role":"authenticated"}', true);
set local role authenticated;
select public.test_expect_sqlstate(
  format($q$select public.update_vendor_branding(%L::uuid, 'x@y.co', null, null)$q$, current_setting('test.vendor_a')), '55000');
select public.test_expect_sqlstate(
  format($q$select public.begin_vendor_logo_upload(%L::uuid, 'image/png', 1000)$q$, current_setting('test.vendor_a')), '55000');
select public.test_expect_sqlstate(
  format($q$select public.remove_vendor_logo(%L::uuid)$q$, current_setting('test.vendor_a')), '55000');
reset role;

select 'ALL VENDOR BRANDING TESTS PASSED' as result;

rollback;
