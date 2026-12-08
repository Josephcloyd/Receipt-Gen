-- =============================================================================
-- Business logic in the database:
--   * compute_receipt_totals  — single source of truth for money math
--   * amount_in_words         — server-side words, never trusted from clients
--   * month-coded numbering   — JA001, FE001 … per business, reset yearly
--   * issue_receipt           — validates, recomputes, numbers, inserts
--   * void_receipt            — the only allowed change to an issued receipt
--   * verify_receipt          — minimal public lookup for the QR page
-- Errors meant for the app use SQLSTATE P0001 with a stable CODE as message.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- =============================================================================
-- Money
-- Rounding: half away from zero to 2 decimals at each step (Postgres round()).
--   amount      = round(qty * unit_price)
--   subtotal    = Σ amount
--   discount    = percent: round(subtotal * min(pct,100) / 100) | fixed: min(value, subtotal)
--   net         = subtotal - discount
--   VAT incl.   : vatable = round(net / (1 + rate/100)); vat = net - vatable; gross = net
--   VAT excl.   : vatable = net; vat = round(net * rate/100); gross = net + vat
--   other modes : vatable = net; vat = 0; gross = net
--   withholding = round(vatable * wht / 100)          (base is net of VAT)
--   total       = gross - withholding
-- The TypeScript twin is src/lib/money/totals.ts; tests/db/parity.test.ts keeps them equal.
-- =============================================================================
create or replace function public.compute_receipt_totals(
  p_items            jsonb,
  p_discount_type    text,
  p_discount_value   numeric,
  p_tax_mode         text,
  p_tax_rate         numeric,
  p_withholding_rate numeric
)
returns table (
  subtotal           numeric,
  discount_amount    numeric,
  vatable_amount     numeric,
  vat_amount         numeric,
  withholding_amount numeric,
  total              numeric
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_subtotal numeric;
  v_discount numeric;
  v_net      numeric;
  v_vatable  numeric;
  v_vat      numeric := 0;
  v_gross    numeric;
  v_wht      numeric;
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 500 then
    raise exception 'TOO_MANY_ITEMS' using errcode = 'P0001';
  end if;

  select coalesce(sum(round((i ->> 'qty')::numeric * (i ->> 'unit_price')::numeric, 2)), 0)
    into v_subtotal
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as i;

  if p_discount_type = 'percent' then
    v_discount := round(v_subtotal * least(p_discount_value, 100) / 100, 2);
  else
    v_discount := least(p_discount_value, v_subtotal);
  end if;

  v_net := v_subtotal - v_discount;

  if p_tax_mode = 'vat_inclusive' then
    v_vatable := round(v_net / (1 + p_tax_rate / 100), 2);
    v_vat     := v_net - v_vatable;
    v_gross   := v_net;
  elsif p_tax_mode = 'vat_exclusive' then
    v_vatable := v_net;
    v_vat     := round(v_net * p_tax_rate / 100, 2);
    v_gross   := v_net + v_vat;
  else
    v_vatable := v_net;
    v_gross   := v_net;
  end if;

  v_wht := round(v_vatable * p_withholding_rate / 100, 2);

  return query select v_subtotal, v_discount, v_vatable, v_vat, v_wht, v_gross - v_wht;
end;
$$;

-- =============================================================================
-- Amount in words (twin of src/lib/words/amount-in-words.ts)
--   1500.50 PHP -> 'One Thousand Five Hundred Pesos and 50/100 Only'
-- =============================================================================
create or replace function private.words_below_thousand(n int)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ones  constant text[] := array['One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten',
                                   'Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen',
                                   'Eighteen','Nineteen'];
  v_tens  constant text[] := array['','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  v_parts text[] := '{}';
  v_rest  int := n % 100;
begin
  if n / 100 > 0 then
    v_parts := v_parts || (v_ones[n / 100] || ' Hundred');
  end if;
  if v_rest >= 20 then
    v_parts := v_parts || (v_tens[v_rest / 10] || case when v_rest % 10 > 0 then '-' || v_ones[v_rest % 10] else '' end);
  elsif v_rest > 0 then
    v_parts := v_parts || v_ones[v_rest];
  end if;
  return array_to_string(v_parts, ' ');
end;
$$;

create or replace function private.integer_to_words(p_value bigint)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_scales constant text[] := array['', 'Thousand', 'Million', 'Billion', 'Trillion'];
  v_rest   bigint := p_value;
  v_scale  int := 1;
  v_chunk  int;
  v_words  text := '';
begin
  if p_value < 0 then
    raise exception 'AMOUNT_NEGATIVE' using errcode = 'P0001';
  end if;
  if p_value = 0 then
    return 'Zero';
  end if;
  while v_rest > 0 loop
    if v_scale > array_length(v_scales, 1) then
      raise exception 'AMOUNT_TOO_LARGE' using errcode = 'P0001';
    end if;
    v_chunk := (v_rest % 1000)::int;
    if v_chunk > 0 then
      v_words := btrim(private.words_below_thousand(v_chunk) || ' ' || v_scales[v_scale])
              || case when v_words = '' then '' else ' ' || v_words end;
    end if;
    v_rest  := v_rest / 1000;
    v_scale := v_scale + 1;
  end loop;
  return v_words;
end;
$$;

create or replace function public.amount_in_words(p_amount numeric, p_currency text)
returns text
language plpgsql
stable
security definer -- reads only public reference data; needs the private word helpers
set search_path = ''
as $$
declare
  v_whole bigint := trunc(p_amount)::bigint;
  v_cents int := round((p_amount - trunc(p_amount)) * 100)::int;
  v_unit  text;
begin
  select case when v_whole = 1 then c.singular else c.plural end
    into v_unit
    from public.currencies c
   where c.code = p_currency;

  return private.integer_to_words(v_whole) || ' ' || coalesce(v_unit, p_currency)
      || case when v_cents > 0 then ' and ' || lpad(v_cents::text, 2, '0') || '/100' else '' end
      || ' Only';
end;
$$;

-- =============================================================================
-- Numbering: prefix + 2-letter month code + 3-digit sequence (grows past 999)
-- =============================================================================
create or replace function public.format_receipt_number(p_prefix text, p_month int, p_seq int)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_prefix, '')
      || (array['JA','FE','MR','AP','MY','JN','JL','AU','SE','OC','NO','DE'])[p_month]
      || case when p_seq < 1000 then lpad(p_seq::text, 3, '0') else p_seq::text end;
$$;

create or replace function private.number_exists(p_business_id uuid, p_year smallint, p_number text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.receipts r
     where r.business_id = p_business_id and r.number_year = p_year and upper(r.number) = upper(p_number)
  );
$$;

-- Takes the next free number for the business/month. Callers hold the
-- per-business advisory lock, and the counter upsert row-locks too, so
-- concurrent issues serialize; numbers taken by manual overrides are skipped.
create or replace function private.claim_receipt_number(p_business_id uuid, p_prefix text, p_date date)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_year   smallint := extract(year from p_date);
  v_month  smallint := extract(month from p_date);
  v_seq    integer;
  v_number text;
begin
  loop
    insert into public.number_counters as c (business_id, year, month, last_seq)
    values (p_business_id, v_year, v_month, 1)
    on conflict (business_id, year, month) do update set last_seq = c.last_seq + 1
    returning c.last_seq into v_seq;

    v_number := public.format_receipt_number(p_prefix, v_month, v_seq);
    exit when not private.number_exists(p_business_id, v_year, v_number);
  end loop;
  return v_number;
end;
$$;

-- Preview of the number the next issue would get (does not consume it).
create or replace function public.peek_next_receipt_number(p_date date)
returns text
language plpgsql
stable
security definer -- scoped to the caller's business via current_business_id()
set search_path = ''
as $$
declare
  v_business_id uuid := public.current_business_id();
  v_prefix      text;
  v_year        smallint := extract(year from p_date);
  v_month       smallint := extract(month from p_date);
  v_seq         integer;
  v_number      text;
begin
  if v_business_id is null then
    raise exception 'BUSINESS_REQUIRED' using errcode = 'P0001';
  end if;

  select b.number_prefix into v_prefix from public.businesses b where b.id = v_business_id;
  select coalesce(max(c.last_seq), 0) + 1 into v_seq
    from public.number_counters c
   where c.business_id = v_business_id and c.year = v_year and c.month = v_month;

  loop
    v_number := public.format_receipt_number(v_prefix, v_month, v_seq);
    exit when not private.number_exists(v_business_id, v_year, v_number);
    v_seq := v_seq + 1;
  end loop;
  return v_number;
end;
$$;

create or replace function public.is_receipt_number_available(p_number text, p_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_business_id() is not null
     and p_date is not null
     and coalesce(btrim(p_number), '') ~ '^[A-Za-z0-9/_-]{1,30}$'
     and not private.number_exists(public.current_business_id(), extract(year from p_date)::smallint, btrim(p_number));
$$;

-- =============================================================================
-- Payload validation helpers — raise friendly codes before any cast can fail
-- =============================================================================
create or replace function private.require_decimal(
  p_value      text,
  p_code       text,
  p_max_scale  int default 2,
  p_max_digits int default 12
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null
     or p_value !~ ('^\d{1,' || p_max_digits || '}(\.\d{1,' || p_max_scale || '})?$') then
    raise exception '%', p_code using errcode = 'P0001';
  end if;
  return p_value::numeric;
end;
$$;

create or replace function private.require_one_of(p_value text, p_allowed text[], p_code text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null or not (p_value = any (p_allowed)) then
    raise exception '%', p_code using errcode = 'P0001';
  end if;
  return p_value;
end;
$$;

create or replace function private.require_date(p_value text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_date date;
begin
  if coalesce(p_value, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'DATE_REQUIRED' using errcode = 'P0001';
  end if;
  begin
    v_date := p_value::date;
  exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'DATE_INVALID' using errcode = 'P0001';
  end;
  if extract(year from v_date) not between 2000 and 2999 then
    raise exception 'DATE_OUT_OF_RANGE' using errcode = 'P0001';
  end if;
  return v_date;
end;
$$;

create or replace function private.optional_time(p_value text)
returns time
language plpgsql
immutable
set search_path = ''
as $$
begin
  if nullif(p_value, '') is null then
    return null;
  end if;
  if p_value !~ '^\d{2}:\d{2}(:\d{2})?$' then
    raise exception 'TIME_INVALID' using errcode = 'P0001';
  end if;
  return p_value::time;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'TIME_INVALID' using errcode = 'P0001';
end;
$$;

create or replace function private.assert_valid_items(p_items jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_qty  numeric;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ITEMS_REQUIRED' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'TOO_MANY_ITEMS' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if char_length(btrim(coalesce(v_item ->> 'description', ''))) = 0 then
      raise exception 'ITEM_DESCRIPTION_REQUIRED' using errcode = 'P0001';
    end if;
    if char_length(v_item ->> 'description') > 1000 then
      raise exception 'ITEM_DESCRIPTION_TOO_LONG' using errcode = 'P0001';
    end if;
    v_qty := private.require_decimal(v_item ->> 'qty', 'ITEM_QTY_INVALID', 3, 7);
    if v_qty <= 0 or v_qty > 1000000 then
      raise exception 'ITEM_QTY_INVALID' using errcode = 'P0001';
    end if;
    if v_qty * private.require_decimal(v_item ->> 'unit_price', 'ITEM_PRICE_INVALID', 2, 12) >= 1000000000000 then
      raise exception 'AMOUNT_TOO_LARGE' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

-- Signatories: at most two, known keys only, images inside the business folder.
create or replace function private.assert_valid_signatories(p_signatories jsonb, p_business_id uuid)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['role_label', 'name', 'position', 'image_path', 'placement'];
  v_sig     jsonb;
  v_path    text;
begin
  if p_signatories is null then
    return;
  end if;
  if jsonb_typeof(p_signatories) <> 'array' or jsonb_array_length(p_signatories) > 2 then
    raise exception 'SIGNATORIES_INVALID' using errcode = 'P0001';
  end if;

  for v_sig in select * from jsonb_array_elements(p_signatories) loop
    if jsonb_typeof(v_sig) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_sig) k where not (k = any (v_allowed)))
       or (v_sig ? 'placement' and jsonb_typeof(v_sig -> 'placement') not in ('object', 'null')) then
      raise exception 'SIGNATORIES_INVALID' using errcode = 'P0001';
    end if;

    if v_sig ? 'image_path' and jsonb_typeof(v_sig -> 'image_path') <> 'null' then
      v_path := v_sig ->> 'image_path';
      if jsonb_typeof(v_sig -> 'image_path') <> 'string'
         or not starts_with(v_path, p_business_id::text || '/')
         or v_path like '%..%'
         or v_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9/_.-]{1,200}$' then
        raise exception 'SIGNATORIES_INVALID' using errcode = 'P0001';
      end if;
    end if;
  end loop;
end;
$$;

-- =============================================================================
-- issue_receipt: the only way to create a receipt.
-- expected_total comes from the user's verification step; any difference from
-- the server computation is rejected, so what the user verified is what's issued.
-- =============================================================================
create or replace function public.issue_receipt(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business    public.businesses%rowtype;
  v_items       jsonb := p -> 'items';
  v_date        date;
  v_disc_type   text;
  v_disc_value  numeric;
  v_tax_mode    text;
  v_tax_rate    numeric;
  v_wht_rate    numeric;
  v_currency    text;
  v_totals      record;
  v_number      text;
  v_payer       text := btrim(coalesce(p ->> 'payer_name', ''));
  v_customer_id uuid;
  v_receipt_id  uuid;
  v_verify_code text;
  v_constraint  text;
begin
  select * into v_business from public.businesses b where b.owner_id = (select auth.uid());
  if not found then
    raise exception 'BUSINESS_REQUIRED' using errcode = 'P0001';
  end if;
  -- Serialize all issuing for this business (numbering, customer upsert).
  perform pg_advisory_xact_lock(hashtextextended(v_business.id::text, 0));

  -- fields ------------------------------------------------------------------
  v_date := private.require_date(p ->> 'receipt_date');
  if v_payer = '' then
    raise exception 'PAYER_REQUIRED' using errcode = 'P0001';
  end if;
  perform private.assert_valid_items(v_items);
  perform private.assert_valid_signatories(p -> 'signatories', v_business.id);

  v_currency := coalesce(p ->> 'currency', v_business.currency);
  if not exists (select 1 from public.currencies c where c.code = v_currency) then
    raise exception 'CURRENCY_UNSUPPORTED' using errcode = 'P0001';
  end if;
  if p ? 'include_duplicate' and jsonb_typeof(p -> 'include_duplicate') not in ('boolean', 'null') then
    raise exception 'INCLUDE_DUPLICATE_INVALID' using errcode = 'P0001';
  end if;

  -- totals ------------------------------------------------------------------
  v_disc_type  := private.require_one_of(coalesce(p ->> 'discount_type', 'fixed'), array['percent', 'fixed'], 'DISCOUNT_INVALID');
  v_disc_value := private.require_decimal(coalesce(p ->> 'discount_value', '0'), 'DISCOUNT_INVALID');
  if v_disc_type = 'percent' and v_disc_value > 100 then
    raise exception 'DISCOUNT_INVALID' using errcode = 'P0001';
  end if;
  v_tax_mode := private.require_one_of(coalesce(p ->> 'tax_mode', v_business.tax_mode),
                  array['none', 'vat_inclusive', 'vat_exclusive', 'vat_exempt', 'zero_rated'], 'TAX_MODE_INVALID');
  v_tax_rate := private.require_decimal(coalesce(p ->> 'tax_rate', v_business.tax_rate::text), 'TAX_RATE_INVALID', 2, 2);
  v_wht_rate := private.require_decimal(coalesce(p ->> 'withholding_rate', '0'), 'WITHHOLDING_RATE_INVALID', 2, 2);

  select * into v_totals
    from public.compute_receipt_totals(v_items, v_disc_type, v_disc_value, v_tax_mode, v_tax_rate, v_wht_rate);

  if v_totals.subtotal >= 1000000000000 or v_totals.total + v_totals.withholding_amount >= 1000000000000 then
    raise exception 'AMOUNT_TOO_LARGE' using errcode = 'P0001';
  end if;
  if v_totals.total <= 0 then
    raise exception 'TOTAL_NOT_POSITIVE' using errcode = 'P0001';
  end if;
  if v_totals.total <> private.require_decimal(p ->> 'expected_total', 'EXPECTED_TOTAL_REQUIRED') then
    raise exception 'TOTAL_MISMATCH' using errcode = 'P0001',
      detail = format('server_total=%s expected_total=%s', v_totals.total, p ->> 'expected_total');
  end if;

  -- number ------------------------------------------------------------------
  if nullif(btrim(p ->> 'number'), '') is not null then
    v_number := btrim(p ->> 'number');
    if v_number !~ '^[A-Za-z0-9/_-]{1,30}$' then
      raise exception 'NUMBER_INVALID' using errcode = 'P0001';
    end if;
    if private.number_exists(v_business.id, extract(year from v_date)::smallint, v_number) then
      raise exception 'NUMBER_TAKEN' using errcode = 'P0001';
    end if;
  else
    v_number := private.claim_receipt_number(v_business.id, v_business.number_prefix, v_date);
  end if;

  -- customer upsert (autocomplete source) ------------------------------------
  insert into public.customers as c (business_id, name, address, tin)
  values (v_business.id, v_payer, nullif(btrim(p ->> 'payer_address'), ''), nullif(btrim(p ->> 'payer_tin'), ''))
  on conflict (business_id, lower(name)) do update
    set address = coalesce(excluded.address, c.address),
        tin     = coalesce(excluded.tin, c.tin)
  returning c.id into v_customer_id;

  -- receipt + items ---------------------------------------------------------
  begin
    insert into public.receipts (
      business_id, customer_id, number, number_year, doc_title, receipt_date, receipt_time,
      currency, locale, payer_name, payer_address, payer_tin,
      payment_method, payment_details, purpose, notes,
      discount_type, discount_value, tax_mode, tax_rate, withholding_rate,
      subtotal, discount_amount, vatable_amount, vat_amount, withholding_amount, total, amount_words,
      template, paper_size, watermark, include_duplicate, branding_snapshot, signatories
    ) values (
      v_business.id, v_customer_id, v_number, extract(year from v_date),
      coalesce(nullif(btrim(p ->> 'doc_title'), ''), 'Official Receipt'),
      v_date, private.optional_time(p ->> 'receipt_time'),
      v_currency, v_business.locale,
      v_payer, nullif(btrim(p ->> 'payer_address'), ''), nullif(btrim(p ->> 'payer_tin'), ''),
      private.require_one_of(coalesce(p ->> 'payment_method', 'cash'),
        array['cash', 'check', 'gcash', 'maya', 'bank_transfer', 'card', 'other'], 'PAYMENT_METHOD_INVALID'),
      coalesce(p -> 'payment_details', '{}'::jsonb),
      nullif(btrim(p ->> 'purpose'), ''), nullif(btrim(p ->> 'notes'), ''),
      v_disc_type, v_disc_value, v_tax_mode, v_tax_rate, v_wht_rate,
      v_totals.subtotal, v_totals.discount_amount, v_totals.vatable_amount, v_totals.vat_amount,
      v_totals.withholding_amount, v_totals.total, public.amount_in_words(v_totals.total, v_currency),
      private.require_one_of(coalesce(p ->> 'template', v_business.template),
        array['classic', 'modern', 'minimal'], 'TEMPLATE_INVALID'),
      private.require_one_of(coalesce(p ->> 'paper_size', v_business.paper_size),
        array['a4', 'letter', 'half_letter', 'thermal_80'], 'PAPER_SIZE_INVALID'),
      private.require_one_of(coalesce(p ->> 'watermark', v_business.watermark),
        array['none', 'logo', 'paid', 'copy', 'duplicate'], 'WATERMARK_INVALID'),
      coalesce((p ->> 'include_duplicate')::boolean, false),
      to_jsonb(v_business) - array['owner_id', 'created_at', 'updated_at', 'default_signature_id'],
      coalesce(p -> 'signatories', '[]'::jsonb)
    )
    returning id, verify_code into v_receipt_id, v_verify_code;

    insert into public.receipt_items (receipt_id, business_id, sort_order, description, qty, unit_price, amount)
    select v_receipt_id, v_business.id, (t.ord - 1)::smallint, btrim(t.item ->> 'description'),
           (t.item ->> 'qty')::numeric, (t.item ->> 'unit_price')::numeric,
           round((t.item ->> 'qty')::numeric * (t.item ->> 'unit_price')::numeric, 2)
      from jsonb_array_elements(v_items) with ordinality as t(item, ord);
  exception
    when unique_violation then
      raise exception 'NUMBER_TAKEN' using errcode = 'P0001';
    when check_violation then
      get stacked diagnostics v_constraint = constraint_name;
      raise exception 'RECEIPT_INVALID' using errcode = 'P0001', detail = v_constraint;
    when numeric_value_out_of_range then
      raise exception 'AMOUNT_TOO_LARGE' using errcode = 'P0001';
  end;

  return jsonb_build_object(
    'id', v_receipt_id,
    'number', v_number,
    'verify_code', v_verify_code,
    'total', v_totals.total
  );
end;
$$;

-- =============================================================================
-- void_receipt: keeps the number, records the reason
-- =============================================================================
create or replace function public.void_receipt(p_receipt_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'VOID_REASON_REQUIRED' using errcode = 'P0001';
  end if;

  update public.receipts r
     set status = 'void', void_reason = btrim(p_reason), voided_at = now()
   where r.id = p_receipt_id
     and r.business_id = public.current_business_id()
     and r.status = 'issued';

  if not found then
    raise exception 'RECEIPT_NOT_VOIDABLE' using errcode = 'P0001';
  end if;
end;
$$;

-- =============================================================================
-- verify_receipt: public QR lookup; exposes only non-sensitive fields
-- =============================================================================
create or replace function public.verify_receipt(p_code text)
returns table (
  number        text,
  doc_title     text,
  receipt_date  date,
  total         numeric,
  currency      text,
  status        text,
  business_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.number, r.doc_title, r.receipt_date, r.total, r.currency, r.status, b.name
    from public.receipts r
    join public.businesses b on b.id = r.business_id
   where p_code ~ '^[0-9a-f]{32}$'
     and r.verify_code = p_code;
$$;

-- =============================================================================
-- Storage: is an object referenced by an issued receipt? (blocks deletion so
-- issued receipts keep rendering exactly as issued). Runs under the caller's RLS.
-- =============================================================================
create or replace function public.is_asset_referenced(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.receipts r
     where r.business_id = public.current_business_id()
       and (   r.branding_snapshot ->> 'logo_path' = p_name
            or r.branding_snapshot ->> 'header_image_path' = p_name
            or r.branding_snapshot ->> 'footer_image_path' = p_name
            or r.signatories @> jsonb_build_array(jsonb_build_object('image_path', p_name)))
  );
$$;

-- =============================================================================
-- Immutability guards
-- =============================================================================
create or replace function private.guard_receipt_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mutable constant text[] := array['status', 'void_reason', 'voided_at', 'customer_id'];
begin
  if tg_op = 'DELETE' then
    -- Only allowed as part of deleting the whole business (account deletion).
    if exists (select 1 from public.businesses b where b.id = old.business_id) then
      raise exception 'RECEIPT_IMMUTABLE' using errcode = 'P0001',
        detail = 'Issued receipts cannot be deleted; void them instead.';
    end if;
    return old;
  end if;

  if (to_jsonb(new) - v_mutable) is distinct from (to_jsonb(old) - v_mutable) then
    raise exception 'RECEIPT_IMMUTABLE' using errcode = 'P0001';
  end if;
  -- customer link may only be cleared (customer deleted), never re-pointed
  if new.customer_id is not null and new.customer_id is distinct from old.customer_id then
    raise exception 'RECEIPT_IMMUTABLE' using errcode = 'P0001';
  end if;
  -- a voided receipt stays exactly as voided
  if old.status = 'void'
     and (new.status, new.void_reason, new.voided_at) is distinct from (old.status, old.void_reason, old.voided_at) then
    raise exception 'RECEIPT_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger receipts_guard_mutation
  before update or delete on public.receipts
  for each row execute function private.guard_receipt_mutation();

create or replace function private.guard_receipt_item_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.businesses b where b.id = old.business_id) then
    return old; -- account deletion cascade
  end if;
  raise exception 'RECEIPT_IMMUTABLE' using errcode = 'P0001';
end;
$$;

create trigger receipt_items_guard_mutation
  before update or delete on public.receipt_items
  for each row execute function private.guard_receipt_item_mutation();

-- =============================================================================
-- Per-business caps (abuse limits)
-- =============================================================================
create or replace function private.enforce_row_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_limit constant int := tg_argv[0]::int;
  v_count int;
begin
  execute format('select count(*) from %I.%I where business_id = $1', tg_table_schema, tg_table_name)
    into v_count using new.business_id;
  if v_count >= v_limit then
    raise exception 'LIMIT_REACHED' using errcode = 'P0001', detail = tg_table_name;
  end if;
  return new;
end;
$$;

create trigger receipt_drafts_cap before insert on public.receipt_drafts
  for each row execute function private.enforce_row_cap('20');
create trigger signatures_cap before insert on public.signatures
  for each row execute function private.enforce_row_cap('10');

-- =============================================================================
-- Function privileges (Supabase grants EXECUTE to anon/authenticated by default)
-- =============================================================================
revoke all on all functions in schema private from public, anon, authenticated;

revoke all on function public.compute_receipt_totals(jsonb, text, numeric, text, numeric, numeric) from public, anon;
revoke all on function public.amount_in_words(numeric, text) from public;
revoke all on function public.format_receipt_number(text, int, int) from public;
revoke all on function public.peek_next_receipt_number(date) from public, anon;
revoke all on function public.is_receipt_number_available(text, date) from public, anon;
revoke all on function public.issue_receipt(jsonb) from public, anon;
revoke all on function public.void_receipt(uuid, text) from public, anon;
revoke all on function public.verify_receipt(text) from public;
revoke all on function public.is_asset_referenced(text) from public, anon;
revoke all on function public.set_updated_at() from public, anon, authenticated;

grant execute on function public.compute_receipt_totals(jsonb, text, numeric, text, numeric, numeric) to authenticated;
grant execute on function public.amount_in_words(numeric, text) to anon, authenticated;
grant execute on function public.format_receipt_number(text, int, int) to anon, authenticated;
grant execute on function public.peek_next_receipt_number(date) to authenticated;
grant execute on function public.is_receipt_number_available(text, date) to authenticated;
grant execute on function public.issue_receipt(jsonb) to authenticated;
grant execute on function public.void_receipt(uuid, text) to authenticated;
grant execute on function public.verify_receipt(text) to anon, authenticated;
grant execute on function public.is_asset_referenced(text) to authenticated;
