-- Phase 5 (business-first invoice design), PR 2: invoice header details.
--
-- The design generator starts from the business's own details. The vendors table
-- already holds name, phone and address; this table holds the rest of what the
-- invoice header and footer can show: email, tagline, extra phone numbers, tax id,
-- payment details, footer note and currency.
--
--   * one row per vendor, created on first save (no row means "nothing given yet")
--   * every value is optional except currency, which defaults to NGN
--   * members of the vendor can read the row; nobody writes it directly
--   * the owner saves through save_vendor_invoice_details(), which checks ownership,
--     refuses a suspended vendor, validates, upserts and writes an audit entry that
--     lists field names only, never the values (payment details are sensitive)
--
-- No logo here: the logo is a stored file and gets its own migration and bucket rules.

create table public.vendor_invoice_details (
  vendor_id uuid primary key references public.vendors (id) on delete cascade,
  email text check (
    email is null or (
      char_length(email) between 3 and 120
      and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  ),
  tagline text check (tagline is null or char_length(tagline) between 1 and 100),
  -- Up to 3 extra numbers in E.164 form. The main number stays on vendors.phone.
  extra_phones text[] not null default '{}' check (
    array_to_string(extra_phones, ',') ~ '^(\+[1-9][0-9]{7,14}(,\+[1-9][0-9]{7,14}){0,2})?$'
  ),
  tax_id text check (tax_id is null or char_length(tax_id) between 1 and 60),
  payment_details text check (payment_details is null or char_length(payment_details) between 1 and 300),
  footer_note text check (footer_note is null or char_length(footer_note) between 1 and 300),
  currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger vendor_invoice_details_set_updated_at
  before update on public.vendor_invoice_details
  for each row execute function public.set_updated_at();

alter table public.vendor_invoice_details enable row level security;
alter table public.vendor_invoice_details force row level security;

create policy vendor_invoice_details_select_member on public.vendor_invoice_details
  for select to authenticated
  using (public.is_vendor_member(vendor_id));

revoke all on table public.vendor_invoice_details from public, anon, authenticated;
grant select on public.vendor_invoice_details to authenticated;

-- ===== save =====
-- Owner only. Blank text becomes null. Saving without changes writes nothing.
create function public.save_vendor_invoice_details(
  p_vendor_id uuid,
  p_email text,
  p_tagline text,
  p_extra_phones text[],
  p_tax_id text,
  p_payment_details text,
  p_footer_note text,
  p_currency text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := (select public.current_user_id());
  v_old public.vendor_invoice_details%rowtype;
  v_found boolean;
  v_email text := nullif(btrim(p_email), '');
  v_tagline text := nullif(btrim(p_tagline), '');
  v_tax text := nullif(btrim(p_tax_id), '');
  v_payment text := nullif(btrim(p_payment_details), '');
  v_footer text := nullif(btrim(p_footer_note), '');
  v_phones text[] := coalesce(p_extra_phones, '{}');
  v_currency text := coalesce(nullif(btrim(p_currency), ''), 'NGN');
  v_changed text[] := '{}';
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_vendor_id is null or not public.is_vendor_owner(p_vendor_id) then
    raise exception 'only the owner can edit the invoice details' using errcode = '42501';
  end if;
  if not public.can_write_vendor_files(p_vendor_id) then
    raise exception 'vendor is suspended' using errcode = '55000';
  end if;

  if v_email is not null
     and (char_length(v_email) not between 3 and 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if v_tagline is not null and char_length(v_tagline) > 100 then
    raise exception 'invalid tagline' using errcode = '22023';
  end if;
  if array_position(v_phones, null) is not null
     or array_to_string(v_phones, ',') !~ '^(\+[1-9][0-9]{7,14}(,\+[1-9][0-9]{7,14}){0,2})?$' then
    raise exception 'invalid phone number' using errcode = '22023';
  end if;
  if v_tax is not null and char_length(v_tax) > 60 then
    raise exception 'invalid tax id' using errcode = '22023';
  end if;
  if v_payment is not null and char_length(v_payment) > 300 then
    raise exception 'invalid payment details' using errcode = '22023';
  end if;
  if v_footer is not null and char_length(v_footer) > 300 then
    raise exception 'invalid footer note' using errcode = '22023';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid currency' using errcode = '22023';
  end if;

  select * into v_old from public.vendor_invoice_details where vendor_id = p_vendor_id for update;
  v_found := found;
  if not v_found then
    v_old.currency := 'NGN';
    v_old.extra_phones := '{}';
  end if;

  if v_old.email is distinct from v_email then v_changed := array_append(v_changed, 'email'); end if;
  if v_old.tagline is distinct from v_tagline then v_changed := array_append(v_changed, 'tagline'); end if;
  if v_old.extra_phones is distinct from v_phones then v_changed := array_append(v_changed, 'extra_phones'); end if;
  if v_old.tax_id is distinct from v_tax then v_changed := array_append(v_changed, 'tax_id'); end if;
  if v_old.payment_details is distinct from v_payment then v_changed := array_append(v_changed, 'payment_details'); end if;
  if v_old.footer_note is distinct from v_footer then v_changed := array_append(v_changed, 'footer_note'); end if;
  if v_old.currency is distinct from v_currency then v_changed := array_append(v_changed, 'currency'); end if;

  if cardinality(v_changed) = 0 then
    return;
  end if;

  insert into public.vendor_invoice_details (
    vendor_id, email, tagline, extra_phones, tax_id, payment_details, footer_note, currency
  ) values (
    p_vendor_id, v_email, v_tagline, v_phones, v_tax, v_payment, v_footer, v_currency
  )
  on conflict (vendor_id) do update set
    email = excluded.email,
    tagline = excluded.tagline,
    extra_phones = excluded.extra_phones,
    tax_id = excluded.tax_id,
    payment_details = excluded.payment_details,
    footer_note = excluded.footer_note,
    currency = excluded.currency;

  insert into public.audit_logs (vendor_id, actor_user_id, actor_type, action, target_type, target_id, metadata)
    values (p_vendor_id, v_user, 'user', 'vendor.invoice_details_updated', 'vendor', p_vendor_id::text,
            jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;

revoke all on function public.save_vendor_invoice_details(uuid, text, text, text[], text, text, text, text) from public, anon;
grant execute on function public.save_vendor_invoice_details(uuid, text, text, text[], text, text, text, text) to authenticated;
