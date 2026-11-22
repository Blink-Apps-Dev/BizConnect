-- M10.5 — Financial Intelligence: the recorded-money ledger.
--
-- What the audit of the committed schema found, and what this migration
-- deliberately does not do:
--
--   * public.leads.value_minor_units (20261121120000) is an *estimate* copied
--     from the catalogue price when a lead opens. public.enquiries carries a
--     subject and a product reference, not money. Neither is income, and this
--     migration changes nothing about either column.
--   * A lead reaching 'converted' proves the owner marked the pipeline stage.
--     It does not prove money arrived, so conversion writes no row here, and no
--     trigger in this file turns a status into a transaction.
--   * There is no other financial table in this schema, and nothing in
--     20261119130000 or 20261121120000 stores a sale or an expense. So exactly
--     ONE table is added: public.financial_transactions. No accounting,
--     banking, payment, invoice, tax, payroll or ERP tables are invented.
--
-- One row is one piece of money that actually moved, in one direction:
--
--   kind = 'sale'     → recorded income (revenue). The only kind that is.
--   kind = 'expense'  → recorded cost, always with one of seven categories.
--
-- Integrity rules the shape of the table enforces:
--
--   * Money is a bigint count of minor units (paise, cents) with the same
--     0..100000000000 ceiling as business_products.price_minor_units and
--     leads.value_minor_units, paired with an explicit three-letter currency
--     taken from the row itself. Nothing here multiplies or divides money, so a
--     total can be checked by adding one column, and two currencies can never
--     be silently blended — the application groups by currency.
--   * occurred_on is a calendar date, not a timestamp: a reporting period is a
--     pair of days, and month grouping is integer-safe in any timezone.
--   * Insert-only. There is no UPDATE or DELETE grant and no UPDATE or DELETE
--     policy, so a recorded figure cannot be rewritten after the fact. Correct
--     an error by recording the opposite entry, which is what a ledger is.
--   * A sale may point at the lead it came from, and lead_id is unique across
--     the table: one lead can be paid for once, so a double-clicked form can
--     never inflate revenue. The reference is ON DELETE RESTRICT — a paid-for
--     lead cannot be dropped out from under its own sale.
--   * An expense never carries a product or a lead, and a sale never carries an
--     expense category. Those cross-column checks stop a row being filed in a
--     way that would put the same money in two charts.
--
-- Enforcement is the committed pattern: RLS for members on reads, SECURITY
-- INVOKER writes so the caller's own JWT runs the statement, an explicit
-- membership precheck only to raise a precise refusal code, revoke-all followed
-- by column-level grants, and no anon access to this table at any point. The
-- ledger is business-internal data; a customer never writes it and never reads
-- it. Demonstration figures live outside this table entirely (the app derives
-- them), which is why there is no demo flag column here and no seeded row in
-- this migration: real records and fictional records are never mixed in one
-- table, so no total here can ever be quietly blended with a demonstration.

-- ---------------------------------------------------------------------------
-- 1. The ledger
-- ---------------------------------------------------------------------------

create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('sale', 'expense')),
  -- Whole minor units, exactly like the catalogue and the pipeline. A recorded
  -- amount is a magnitude; `kind` says which way the money moved.
  amount_minor_units bigint not null
    check (amount_minor_units > 0 and amount_minor_units <= 100000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  -- The inclusive calendar day the money moved. Reporting periods and month
  -- buckets are derived from this column alone.
  occurred_on date not null,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  -- Optional references. A sale may name the catalogue item and the lead it
  -- came from; an expense names neither.
  product_id uuid references public.business_products (id) on delete set null,
  lead_id uuid references public.leads (id) on delete restrict,
  category text
    check (category is null or category in
      ('materials', 'labour', 'delivery', 'marketing', 'tools', 'rent', 'other')),
  note text check (note is null or char_length(note) <= 500),
  -- Who recorded it. Resolved from the caller's own session, never from input.
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint financial_transactions_sale_has_no_category
    check (kind <> 'sale' or category is null),
  constraint financial_transactions_product_only_on_sale
    check (product_id is null or kind = 'sale'),
  constraint financial_transactions_lead_only_on_sale
    check (lead_id is null or kind = 'sale')
);

-- One sale per lead. A partial unique index rather than a table-wide unique so
-- the many rows that are not tied to a lead stay free.
create unique index if not exists financial_transactions_lead_sale_key
  on public.financial_transactions (lead_id)
  where lead_id is not null;

-- The dashboard reads one business's ledger newest-first inside a date window.
create index if not exists financial_transactions_business_occurred_idx
  on public.financial_transactions (business_id, occurred_on desc, id desc);

create index if not exists financial_transactions_business_kind_occurred_idx
  on public.financial_transactions (business_id, kind, occurred_on desc);

create index if not exists financial_transactions_product_idx
  on public.financial_transactions (product_id)
  where product_id is not null;

create index if not exists financial_transactions_business_currency_idx
  on public.financial_transactions (business_id, currency, occurred_on desc);

comment on table public.financial_transactions is
  'Insert-only ledger of money the owner actually recorded: kind sale is revenue, kind expense is cost. An enquiry or lead estimate is never stored here.';

comment on column public.financial_transactions.amount_minor_units is
  'Integer minor units (e.g. paise) in the currency named on the same row. Never a floating-point amount.';

comment on column public.financial_transactions.currency is
  'ISO-4217-style three-letter code stored with the amount. Amounts in different currencies are never added together.';

comment on column public.financial_transactions.occurred_on is
  'Calendar day the money moved. Reporting periods are inclusive pairs of these days.';

comment on column public.financial_transactions.lead_id is
  'The M10.4 lead this sale was filed against, at most one sale per lead. A lead becoming converted does not create this row.';

-- ---------------------------------------------------------------------------
-- 2. RLS, revokes and grants
-- ---------------------------------------------------------------------------

alter table public.financial_transactions enable row level security;

-- Nothing is exposed by default, stated explicitly even though
-- auto_expose_new_tables is off.
revoke all on table public.financial_transactions from anon, authenticated;

-- Members read the ledger. anon gets no table and no function: the money a
-- business records is not public information.
grant select on public.financial_transactions to authenticated;

-- The narrowest write set the API needs. What is deliberately absent: no
-- UPDATE, no DELETE, no business_id or recorded_by update path, and
-- created_at / id are only ever filled by the database.
grant insert (id, business_id, kind, amount_minor_units, currency, occurred_on, title, product_id, lead_id, category, note, recorded_by)
  on public.financial_transactions to authenticated;

drop policy if exists financial_transactions_select_member on public.financial_transactions;
create policy financial_transactions_select_member
  on public.financial_transactions
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists financial_transactions_insert_staff on public.financial_transactions;
create policy financial_transactions_insert_staff
  on public.financial_transactions
  for insert
  to authenticated
  with check (public.is_business_staff(business_id));

-- No update policy, no delete policy: a committed figure stays committed, and
-- a member of another business cannot see or extend this one's ledger.

-- ---------------------------------------------------------------------------
-- 3. Recording a transaction
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER: the caller's own JWT runs the insert, so the RLS policies
-- above decide whether it affects a row. The membership precheck exists only so
-- the refusal says which rule blocked it instead of returning zero rows.
create or replace function public.record_financial_transaction(
  p_business_id uuid,
  p_kind text,
  p_amount_minor_units bigint,
  p_currency text,
  p_occurred_on date,
  p_title text,
  p_product_id uuid default null,
  p_lead_id uuid default null,
  p_category text default null,
  p_note text default null
)
returns setof public.financial_transactions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_kind text;
  v_currency text;
  v_title text;
  v_note text;
  v_category text;
  v_lead_business uuid;
  v_row public.financial_transactions;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_business_id is null then
    raise exception 'invalid_business' using errcode = '22023';
  end if;

  -- Membership is checked server-side before anything is looked up, and the
  -- business id is never taken on trust: it must be one this caller staffs.
  if not public.is_business_staff(p_business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_kind := lower(btrim(coalesce(p_kind, '')));
  if v_kind not in ('sale', 'expense') then
    raise exception 'invalid_financial_kind' using errcode = '22023';
  end if;

  if p_amount_minor_units is null
     or p_amount_minor_units <= 0
     or p_amount_minor_units > 100000000000 then
    raise exception 'invalid_financial_amount' using errcode = '22023';
  end if;

  v_currency := upper(btrim(coalesce(p_currency, '')));
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_financial_currency' using errcode = '22023';
  end if;

  if p_occurred_on is null then
    raise exception 'invalid_financial_date' using errcode = '22023';
  end if;

  -- A record cannot be dated into the future, and 2000-01-01 bounds a typo the
  -- way the application does. current_date is read once, in the database's own
  -- timezone, so the rule is the same for every caller.
  if p_occurred_on > current_date then
    raise exception 'financial_date_in_future' using errcode = '22023';
  end if;

  if p_occurred_on < date '2000-01-01' then
    raise exception 'financial_date_too_early' using errcode = '22023';
  end if;

  v_title := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  if char_length(v_title) < 2 or char_length(v_title) > 120 then
    raise exception 'invalid_financial_title' using errcode = '22023';
  end if;

  v_note := nullif(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'invalid_financial_note' using errcode = '22023';
  end if;

  v_category := nullif(lower(btrim(coalesce(p_category, ''))), '');

  -- Cross-field rules, enforced here so no client can file money in a shape
  -- that would show up in two charts at once.
  if v_kind = 'sale' and v_category is not null then
    raise exception 'unexpected_expense_category' using errcode = '22023';
  end if;

  if v_kind = 'expense' and v_category is not null
     and v_category not in
       ('materials', 'labour', 'delivery', 'marketing', 'tools', 'rent', 'other') then
    raise exception 'invalid_expense_category' using errcode = '22023';
  end if;

  if p_product_id is not null then
    if v_kind <> 'sale' then
      raise exception 'product_only_for_sale' using errcode = '22023';
    end if;
    -- The reference is resolved inside the caller's business, never taken on
    -- trust from the request body.
    if not exists (
      select 1
      from public.business_products p
      where p.id = p_product_id
        and p.business_id = p_business_id
        and p.archived_at is null
    ) then
      raise exception 'financial_product_not_found' using errcode = 'P0002';
    end if;
  end if;

  if p_lead_id is not null then
    if v_kind <> 'sale' then
      raise exception 'lead_only_for_sale' using errcode = '22023';
    end if;

    select l.business_id
    into v_lead_business
    from public.leads l
    where l.id = p_lead_id;

    if not found then
      raise exception 'financial_lead_not_found' using errcode = 'P0002';
    end if;

    if v_lead_business <> p_business_id then
      raise exception 'financial_lead_not_found' using errcode = 'P0002';
    end if;

    -- One sale per lead. Saying it here gives the caller the real reason; the
    -- partial unique index is what makes it impossible to lose the race.
    if exists (
      select 1
      from public.financial_transactions f
      where f.lead_id = p_lead_id
    ) then
      raise exception 'sale_already_recorded_for_lead' using errcode = '23505';
    end if;
  end if;

  insert into public.financial_transactions (
    business_id, kind, amount_minor_units, currency, occurred_on, title,
    product_id, lead_id, category, note, recorded_by
  ) values (
    p_business_id, v_kind, p_amount_minor_units, v_currency, p_occurred_on,
    v_title,
    case when v_kind = 'sale' then p_product_id else null end,
    case when v_kind = 'sale' then p_lead_id else null end,
    case when v_kind = 'expense' then v_category else null end,
    v_note,
    v_user_id
  )
  returning * into v_row;

  return next v_row;
end;
$$;

comment on function public.record_financial_transaction(uuid, text, bigint, text, date, text, uuid, uuid, text, text) is
  'Records one sale or expense for a business the caller staffs. Validates kind, amount, currency, date window, title, category and every reference against the same business, refuses a second sale on one lead, and writes the row with the caller as recorded_by. It never reads or converts a lead value.';

-- The hosted API grants EXECUTE by default, so revoke first.
revoke all on function public.record_financial_transaction(uuid, text, bigint, text, date, text, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.record_financial_transaction(uuid, text, bigint, text, date, text, uuid, uuid, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. What is intentionally NOT here
-- ---------------------------------------------------------------------------
--
-- * No trigger on public.leads, public.enquiries or public.business_products:
--   a status change must not manufacture income, and a trigger would put the
--   money rule somewhere a reviewer would not look.
-- * No change to public.leads.value_minor_units. It stays the M10.4 estimate,
--   still labelled as one, and the report layer never reads it.
-- * No demo/seed rows. Demonstration figures are derived in the application,
--   labelled on every surface, and kept out of this table so a stored total can
--   never contain a fictional number.
-- * No second currency conversion, no exchange rate, no FX column: two
--   currencies in the ledger mean two labelled groups on screen, which is the
--   only honest way to add them.
