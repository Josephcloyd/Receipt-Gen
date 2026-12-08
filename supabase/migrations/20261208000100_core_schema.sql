-- =============================================================================
-- Universal Receipt Generator — core schema
-- One business per account. Money is numeric(14,2); only 2-decimal currencies
-- are supported. Issued receipts are immutable except for voiding.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- currencies: supported 2-decimal currencies (whitelist + names for words).
-- Must match src/lib/currency/currencies.ts (enforced by tests/db/parity.test.ts).
-- -----------------------------------------------------------------------------
create table public.currencies (
  code      text primary key check (code ~ '^[A-Z]{3}$'),
  symbol    text not null,
  singular  text not null,
  plural    text not null
);

insert into public.currencies (code, symbol, singular, plural) values
  ('PHP', '₱',   'Peso',               'Pesos'),
  ('USD', '$',   'Dollar',             'Dollars'),
  ('EUR', '€',   'Euro',               'Euros'),
  ('GBP', '£',   'Pound',              'Pounds'),
  ('AUD', 'A$',  'Australian Dollar',  'Australian Dollars'),
  ('CAD', 'C$',  'Canadian Dollar',    'Canadian Dollars'),
  ('NZD', 'NZ$', 'New Zealand Dollar', 'New Zealand Dollars'),
  ('SGD', 'S$',  'Singapore Dollar',   'Singapore Dollars'),
  ('HKD', 'HK$', 'Hong Kong Dollar',   'Hong Kong Dollars'),
  ('MYR', 'RM',  'Ringgit',            'Ringgit'),
  ('THB', '฿',   'Baht',               'Baht'),
  ('CNY', '¥',   'Yuan',               'Yuan'),
  ('INR', '₹',   'Rupee',              'Rupees'),
  ('AED', 'AED', 'Dirham',             'Dirhams'),
  ('SAR', 'SAR', 'Riyal',              'Riyals');

-- -----------------------------------------------------------------------------
-- businesses: the account's single business profile (branding + defaults)
-- -----------------------------------------------------------------------------
create table public.businesses (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null unique references auth.users (id) on delete cascade,

  -- identity (built header)
  name                text not null check (char_length(btrim(name)) between 1 and 200),
  tagline             text check (char_length(tagline) <= 200),
  address             text check (char_length(address) <= 500),
  contact             text check (char_length(contact) <= 100),
  email               text check (char_length(email) <= 254),
  website             text check (char_length(website) <= 254),
  tin                 text check (char_length(tin) <= 50),

  -- header
  header_mode         text not null default 'built' check (header_mode in ('built', 'image')),
  logo_path           text,
  logo_position       text not null default 'left' check (logo_position in ('left', 'center', 'right')),
  logo_scale          smallint not null default 100 check (logo_scale between 20 and 200),
  header_image_path   text,
  accent_color        text not null default '#1F4E79' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  font                text not null default 'inter' check (font ~ '^[a-z0-9-]{1,40}$'),

  -- footer
  footer_mode         text not null default 'text' check (footer_mode in ('text', 'image')),
  footer_rich         jsonb check (footer_rich is null
                                   or (jsonb_typeof(footer_rich) = 'object' and pg_column_size(footer_rich) <= 32768)),
  footer_image_path   text,
  permit_no           text check (char_length(permit_no) <= 200),
  atp_range           text check (char_length(atp_range) <= 200),
  printer_info        text check (char_length(printer_info) <= 300),
  terms               text check (char_length(terms) <= 1000),
  thank_you           text check (char_length(thank_you) <= 200),
  disclaimer_enabled  boolean not null default false,
  disclaimer_text     text not null default 'This document is not valid for claim of input tax.'
                        check (char_length(disclaimer_text) <= 300),

  -- layout defaults
  template            text not null default 'classic' check (template in ('classic', 'modern', 'minimal')),
  paper_size          text not null default 'a4' check (paper_size in ('a4', 'letter', 'half_letter', 'thermal_80')),
  watermark           text not null default 'none' check (watermark in ('none', 'logo', 'paid', 'copy', 'duplicate')),

  -- numbering (format: prefix + month code + 3-digit sequence, e.g. OR-JA001)
  number_prefix       text not null default '' check (number_prefix ~ '^[A-Za-z0-9/_-]{0,12}$'),

  -- money & locale defaults
  currency            text not null default 'PHP' references public.currencies (code),
  locale              text not null default 'en-PH' check (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  timezone            text not null default 'Asia/Manila' check (char_length(timezone) <= 64),
  tax_mode            text not null default 'none'
                        check (tax_mode in ('none', 'vat_inclusive', 'vat_exclusive', 'vat_exempt', 'zero_rated')),
  tax_rate            numeric(5,2) not null default 12 check (tax_rate >= 0 and tax_rate < 100),
  withholding_rate    numeric(5,2) not null default 0 check (withholding_rate >= 0 and withholding_rate < 100),

  -- every printed label can be overridden (keys validated by the app)
  labels              jsonb not null default '{}'::jsonb
                        check (jsonb_typeof(labels) = 'object' and pg_column_size(labels) <= 16384),

  default_signature_id uuid,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  -- storage paths must live inside this business's own folder
  constraint businesses_logo_path_scoped
    check (logo_path is null or starts_with(logo_path, id::text || '/')),
  constraint businesses_header_image_path_scoped
    check (header_image_path is null or starts_with(header_image_path, id::text || '/')),
  constraint businesses_footer_image_path_scoped
    check (footer_image_path is null or starts_with(footer_image_path, id::text || '/'))
);

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- signatures: saved, reusable signatures (accounts only; guests never store)
-- -----------------------------------------------------------------------------
create table public.signatures (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  label            text not null default 'Signature' check (char_length(btrim(label)) between 1 and 60),
  kind             text not null check (kind in ('upload', 'draw', 'type')),
  image_path       text not null,
  signer_name      text check (char_length(signer_name) <= 120),
  signer_position  text check (char_length(signer_position) <= 120),
  created_at       timestamptz not null default now(),

  constraint signatures_id_business_key unique (id, business_id),
  constraint signatures_image_path_scoped check (starts_with(image_path, business_id::text || '/'))
);

create index signatures_business_idx on public.signatures (business_id, created_at desc);
create index businesses_default_signature_idx on public.businesses (default_signature_id)
  where default_signature_id is not null;

-- The default signature must belong to the same business.
alter table public.businesses
  add constraint businesses_default_signature_fk
  foreign key (default_signature_id, id)
  references public.signatures (id, business_id)
  on delete set null (default_signature_id);

-- -----------------------------------------------------------------------------
-- customers: payer autocomplete, upserted when a receipt is issued
-- -----------------------------------------------------------------------------
create table public.customers (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 200),
  address      text check (char_length(address) <= 500),
  tin          text check (char_length(tin) <= 50),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint customers_id_business_key unique (id, business_id)
);

create unique index customers_business_name_key on public.customers (business_id, lower(name));
create index customers_name_trgm_idx on public.customers using gin (name extensions.gin_trgm_ops);

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- number_counters: per business / year / month sequence (yearly reset)
-- -----------------------------------------------------------------------------
create table public.number_counters (
  business_id  uuid not null references public.businesses (id) on delete cascade,
  year         smallint not null check (year between 2000 and 2999),
  month        smallint not null check (month between 1 and 12),
  last_seq     integer not null default 0 check (last_seq >= 0),
  primary key (business_id, year, month)
);

-- -----------------------------------------------------------------------------
-- receipts: issued documents. Written only through issue_receipt()/void_receipt().
-- -----------------------------------------------------------------------------
create table public.receipts (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses (id) on delete cascade,
  customer_id         uuid,

  number              text not null check (number ~ '^[A-Za-z0-9/_-]{1,30}$'),
  number_year         smallint not null,
  doc_title           text not null check (char_length(btrim(doc_title)) between 1 and 80),
  receipt_date        date not null,
  receipt_time        time,
  currency            text not null references public.currencies (code),
  locale              text not null check (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),

  -- payer snapshot (kept even if the customer record changes)
  payer_name          text not null check (char_length(btrim(payer_name)) between 1 and 200),
  payer_address       text check (char_length(payer_address) <= 500),
  payer_tin           text check (char_length(payer_tin) <= 50),

  payment_method      text not null
                        check (payment_method in ('cash', 'check', 'gcash', 'maya', 'bank_transfer', 'card', 'other')),
  payment_details     jsonb not null default '{}'::jsonb
                        check (jsonb_typeof(payment_details) = 'object' and pg_column_size(payment_details) <= 4096),
  purpose             text check (char_length(purpose) <= 500),
  notes               text check (char_length(notes) <= 2000),

  -- totals inputs
  discount_type       text not null default 'fixed' check (discount_type in ('percent', 'fixed')),
  discount_value      numeric(14,2) not null default 0 check (discount_value >= 0),
  tax_mode            text not null
                        check (tax_mode in ('none', 'vat_inclusive', 'vat_exclusive', 'vat_exempt', 'zero_rated')),
  tax_rate            numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate < 100),
  withholding_rate    numeric(5,2) not null default 0 check (withholding_rate >= 0 and withholding_rate < 100),

  -- totals outputs (computed server-side by compute_receipt_totals)
  subtotal            numeric(14,2) not null check (subtotal >= 0),
  discount_amount     numeric(14,2) not null check (discount_amount >= 0),
  vatable_amount      numeric(14,2) not null check (vatable_amount >= 0),
  vat_amount          numeric(14,2) not null check (vat_amount >= 0),
  withholding_amount  numeric(14,2) not null check (withholding_amount >= 0),
  total               numeric(14,2) not null check (total > 0),
  amount_words        text not null check (char_length(amount_words) between 1 and 500),

  -- layout
  template            text not null check (template in ('classic', 'modern', 'minimal')),
  paper_size          text not null check (paper_size in ('a4', 'letter', 'half_letter', 'thermal_80')),
  watermark           text not null default 'none' check (watermark in ('none', 'logo', 'paid', 'copy', 'duplicate')),
  include_duplicate   boolean not null default false,

  -- frozen branding + signatories at issue time (later profile edits never alter it)
  branding_snapshot   jsonb not null check (jsonb_typeof(branding_snapshot) = 'object'),
  signatories         jsonb not null default '[]'::jsonb
                        check (jsonb_typeof(signatories) = 'array' and jsonb_array_length(signatories) <= 2
                               and pg_column_size(signatories) <= 8192),

  verify_code         text not null unique default replace(gen_random_uuid()::text, '-', ''),

  status              text not null default 'issued' check (status in ('issued', 'void')),
  void_reason         text check (char_length(void_reason) <= 500),
  voided_at           timestamptz,
  issued_at           timestamptz not null default now(),

  constraint receipts_id_business_key unique (id, business_id),
  constraint receipts_customer_fk foreign key (customer_id, business_id)
    references public.customers (id, business_id) on delete set null (customer_id),
  constraint receipts_year_matches_date check (number_year = extract(year from receipt_date)),
  constraint receipts_void_consistency check (
    (status = 'issued' and void_reason is null and voided_at is null)
    or (status = 'void' and char_length(btrim(void_reason)) >= 3 and voided_at is not null)
  ),
  constraint receipts_discount_percent_max check (discount_type = 'fixed' or discount_value <= 100)
);

-- numbers are unique per business and year, case-insensitively (JA001 == ja001)
create unique index receipts_number_unique on public.receipts (business_id, number_year, upper(number));
create index receipts_customer_idx on public.receipts (customer_id) where customer_id is not null;
create index receipts_business_issued_idx on public.receipts (business_id, issued_at desc);
create index receipts_business_date_idx on public.receipts (business_id, receipt_date desc);
create index receipts_business_total_idx on public.receipts (business_id, total);
create index receipts_payer_trgm_idx on public.receipts using gin (payer_name extensions.gin_trgm_ops);
create index receipts_number_trgm_idx on public.receipts using gin (number extensions.gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- receipt_items: line items of an issued receipt
-- -----------------------------------------------------------------------------
create table public.receipt_items (
  id           uuid primary key default gen_random_uuid(),
  receipt_id   uuid not null,
  business_id  uuid not null references public.businesses (id) on delete cascade,
  sort_order   smallint not null check (sort_order between 0 and 499),
  description  text not null check (char_length(btrim(description)) between 1 and 1000),
  qty          numeric(12,3) not null check (qty > 0 and qty <= 1000000),
  unit_price   numeric(14,2) not null check (unit_price >= 0),
  amount       numeric(14,2) not null,

  constraint receipt_items_receipt_fk foreign key (receipt_id, business_id)
    references public.receipts (id, business_id) on delete cascade,
  constraint receipt_items_order_unique unique (receipt_id, sort_order),
  constraint receipt_items_amount_matches check (amount = round(qty * unit_price, 2))
);

create index receipt_items_business_idx on public.receipt_items (business_id);

-- -----------------------------------------------------------------------------
-- receipt_drafts: autosaved wizard state (accounts only)
-- -----------------------------------------------------------------------------
create table public.receipt_drafts (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  data         jsonb not null
                 check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 1048576),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index receipt_drafts_business_idx on public.receipt_drafts (business_id, updated_at desc);

create trigger receipt_drafts_set_updated_at
  before update on public.receipt_drafts
  for each row execute function public.set_updated_at();
