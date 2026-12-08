-- =============================================================================
-- Row-level security: a user sees and changes only their own business data.
-- anon gets nothing on these tables (the public verify page uses a function).
-- Receipts and their items are read-only to clients; writes go through
-- SECURITY DEFINER functions (see the functions migration).
-- =============================================================================

-- The caller's business id (one business per account). STABLE + wrapped in a
-- sub-select inside policies so Postgres evaluates it once per statement.
create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id from public.businesses b where b.owner_id = (select auth.uid());
$$;

revoke all on function public.current_business_id() from public, anon;
grant execute on function public.current_business_id() to authenticated;

-- -----------------------------------------------------------------------------
-- Table privileges (explicit, defense in depth on top of RLS)
-- -----------------------------------------------------------------------------
revoke all on public.businesses, public.signatures, public.customers, public.number_counters,
              public.receipts, public.receipt_items, public.receipt_drafts
  from anon, authenticated;

-- id and timestamps are never client-writable; owner_id only on insert (RLS pins it to the caller).
grant select on public.businesses to authenticated;
grant insert (
  owner_id, name, tagline, address, contact, email, website, tin,
  header_mode, logo_path, logo_position, logo_scale, header_image_path, accent_color, font,
  footer_mode, footer_rich, footer_image_path, permit_no, atp_range, printer_info, terms, thank_you,
  disclaimer_enabled, disclaimer_text,
  template, paper_size, watermark, number_prefix,
  currency, locale, timezone, tax_mode, tax_rate, withholding_rate, labels
) on public.businesses to authenticated;
grant update (
  name, tagline, address, contact, email, website, tin,
  header_mode, logo_path, logo_position, logo_scale, header_image_path, accent_color, font,
  footer_mode, footer_rich, footer_image_path, permit_no, atp_range, printer_info, terms, thank_you,
  disclaimer_enabled, disclaimer_text,
  template, paper_size, watermark, number_prefix,
  currency, locale, timezone, tax_mode, tax_rate, withholding_rate, labels, default_signature_id
) on public.businesses to authenticated;

grant select, insert, update, delete on public.signatures to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select on public.number_counters to authenticated;
grant select on public.receipts to authenticated;
grant select on public.receipt_items to authenticated;
grant select, insert, update, delete on public.receipt_drafts to authenticated;

-- reference data, readable by everyone (guests need the currency list too)
revoke all on public.currencies from anon, authenticated;
grant select on public.currencies to anon, authenticated;
alter table public.currencies enable row level security;
create policy currencies_read_all on public.currencies for select to anon, authenticated using (true);

-- -----------------------------------------------------------------------------
-- Enable RLS
-- -----------------------------------------------------------------------------
alter table public.businesses      enable row level security;
alter table public.signatures      enable row level security;
alter table public.customers       enable row level security;
alter table public.number_counters enable row level security;
alter table public.receipts        enable row level security;
alter table public.receipt_items   enable row level security;
alter table public.receipt_drafts  enable row level security;

-- -----------------------------------------------------------------------------
-- businesses
-- -----------------------------------------------------------------------------
create policy businesses_select_own on public.businesses
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- Anonymous sign-ins (if ever enabled) also carry the authenticated role.
-- Blocking them from creating a business blocks every other write path too,
-- since all tables and storage are keyed on current_business_id().
create policy businesses_insert_own on public.businesses
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy businesses_update_own on public.businesses
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- signatures, customers, receipt_drafts: full CRUD on own business rows
-- -----------------------------------------------------------------------------
create policy signatures_all_own on public.signatures
  for all to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

create policy customers_all_own on public.customers
  for all to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

create policy receipt_drafts_all_own on public.receipt_drafts
  for all to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));

-- -----------------------------------------------------------------------------
-- read-only tables
-- -----------------------------------------------------------------------------
create policy number_counters_select_own on public.number_counters
  for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy receipts_select_own on public.receipts
  for select to authenticated
  using (business_id = (select public.current_business_id()));

create policy receipt_items_select_own on public.receipt_items
  for select to authenticated
  using (business_id = (select public.current_business_id()));
