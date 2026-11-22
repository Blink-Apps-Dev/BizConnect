-- M10.5 — the recorded-money ledger.
--
-- Run with `npx supabase test db` after `npx supabase db reset --no-seed`,
-- against the local stack only. Nothing here touches a hosted project.
--
-- Everything runs inside one transaction that is rolled back at the end, so no
-- fixture survives the suite.
--
-- What this suite is proving, in order:
--
--   * the ledger exists with integer money, an explicit currency and a calendar
--     day, and it is guarded by exactly two business-scoped policies;
--   * converting a lead writes no money row: a pipeline stage is not income;
--   * only the recording function writes a row, it validates every field and
--     every reference, and the table refuses the same rule violations even when
--     a client bypasses it;
--   * one lead can be paid for once, and a reference cannot cross a business;
--   * a viewer cannot record, a foreign owner cannot record or read, and anon
--     has neither the table nor the function;
--   * a committed figure cannot be edited or deleted by any client role;
--   * totals are integer sums of one currency, computed by adding one column.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(95);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    'a1111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-a@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'b2222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-b@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'c3333333-3333-3333-3333-333333333333',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'viewer-c@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'd4444444-4444-4444-4444-444444444444',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'agent-d@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );

create function pg_temp.authenticate_as(p_user uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user)::text, true);
end;
$$;

create temporary table fixture (key text primary key, value uuid);

grant select on fixture to authenticated, anon;

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Priya Studio', 'Creative & Design', 'Brand identity for small shops.') $$,
  'owner A can create a business'
);

reset role;

insert into fixture (key, value)
select 'biz_a', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'a1111111-1111-1111-1111-111111111111';

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Coffee bar.') $$,
  'owner B can create their own business'
);

reset role;

insert into fixture (key, value)
select 'biz_b', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'b2222222-2222-2222-2222-222222222222';

update public.business_profiles
set handle = 'priya-studio'
where business_id = (select value from fixture where key = 'biz_a');

update public.business_profiles
set handle = 'cafe-b', currency = 'INR'
where business_id = (select value from fixture where key = 'biz_b');

-- c3 only views A's ledger, d4 works in it.
insert into public.business_memberships (business_id, user_id, role, status)
values
  ((select value from fixture where key = 'biz_a'), 'c3333333-3333-3333-3333-333333333333', 'viewer', 'active'),
  ((select value from fixture where key = 'biz_a'), 'd4444444-4444-4444-4444-444444444444', 'agent', 'active');

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Cotton tote bag', 'Heavy cotton, screen printed.', 'product', 125050, 'INR', true
     ) $$,
  'owner A can create the catalogue item used below'
);

reset role;

insert into fixture (key, value)
select 'product_a', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and p.name = 'Cotton tote bag';

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_b'),
       'Filter coffee', 'Single origin.', 'product', 15000, 'INR', true
     ) $$,
  'owner B can create their own catalogue item'
);

reset role;

insert into fixture (key, value)
select 'product_b', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_b')
  and p.name = 'Filter coffee';

insert into public.business_products (business_id, name, description, item_type, price_minor_units, currency)
values ((select value from fixture where key = 'biz_a'), 'Retired print run', '', 'product', 5000, 'INR');

update public.business_products
set archived_at = now()
where business_id = (select value from fixture where key = 'biz_a')
  and name = 'Retired print run';

insert into fixture (key, value)
select 'product_archived', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and name = 'Retired print run';

-- Two enquiries, each answered so its lead exists. enq_1 converts during the
-- suite and then gets one recorded sale; enq_2 converts and is deliberately
-- left unpaid, which is the state this milestone exists to describe honestly.
set local role anon;

select lives_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Price for cotton tote', 'Hello, what would 50 pieces cost?',
       'Nina Kapoor', 'nina@example.test'
     ) $$,
  'fixture enquiry one can be filed'
);

select lives_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Second order question', 'Do you offer a second run?',
       'Milan Shah', 'milan@example.test'
     ) $$,
  'fixture enquiry two can be filed'
);

select lives_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Wholesale beans', 'Can we buy beans weekly?',
       'Nina Kapoor', 'nina@example.test'
     ) $$,
  'a foreign enquiry can be filed for the cross-business probe'
);

reset role;

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$ select * from public.reply_to_enquiry(
       (select e.id from public.enquiries e
        where e.business_id = (select value from fixture where key = 'biz_a')
          and e.subject = 'Price for cotton tote'),
       'For 50 pieces the price is 1,250.50 INR each plus delivery.'
     ) $$,
  'an agent can answer enquiry one'
);

select lives_ok(
  $$ select * from public.reply_to_enquiry(
       (select e.id from public.enquiries e
        where e.business_id = (select value from fixture where key = 'biz_a')
          and e.subject = 'Second order question'),
       'We can run a second batch next month.'
     ) $$,
  'an agent can answer enquiry two'
);

reset role;

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.reply_to_enquiry(
       (select e.id from public.enquiries e
        where e.business_id = (select value from fixture where key = 'biz_b')),
       'Yes, roasted weekly.'
     ) $$,
  'owner B can answer their own enquiry'
);

reset role;

insert into fixture (key, value)
select 'enq_1', e.id
from public.enquiries e
where e.business_id = (select value from fixture where key = 'biz_a')
  and e.subject = 'Price for cotton tote';

insert into fixture (key, value)
select 'enq_2', e.id
from public.enquiries e
where e.business_id = (select value from fixture where key = 'biz_a')
  and e.subject = 'Second order question';

insert into fixture (key, value)
select 'lead_b', l.id
from public.leads l
where l.business_id = (select value from fixture where key = 'biz_b');

-- ---------------------------------------------------------------------------
-- 1. The shape of the ledger, and who may touch it
-- ---------------------------------------------------------------------------

select ok(
  has_table('public', 'financial_transactions'),
  'the ledger table exists'
);

select ok(
  has_column('public', 'financial_transactions', 'amount_minor_units'),
  'money is stored in minor units'
);

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public'
     and table_name = 'financial_transactions'
     and column_name = 'amount_minor_units'),
  'bigint',
  'a recorded amount is a bigint, not a float'
);

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public'
     and table_name = 'financial_transactions'
     and column_name = 'occurred_on'),
  'date',
  'a period is a pair of calendar days, so the day column is a date'
);

select ok(
  has_column('public', 'financial_transactions', 'currency'),
  'every row names its own currency'
);

select ok(
  has_index('public', 'financial_transactions', 'financial_transactions_lead_sale_key'),
  'one lead can carry only one sale'
);

select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint c
    where c.contype = 'f'
      and c.conrelid = 'public.financial_transactions'::regclass
      and c.confrelid = 'public.leads'::regclass
  ),
  'the lead reference is a real foreign key'
);

select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint c
    where c.contype = 'f'
      and c.conrelid = 'public.financial_transactions'::regclass
      and c.confrelid = 'public.businesses'::regclass
  ),
  'the ledger is pinned to a business'
);

select is(
  (select count(*)::int from pg_catalog.pg_trigger t
   join pg_catalog.pg_class c on c.oid = t.tgrelid
   where c.relname = 'financial_transactions' and not t.tgisinternal),
  0,
  'no trigger writes ledger rows: a lead status cannot manufacture income'
);

select is(
  (select count(*)::int from pg_catalog.pg_policies
   where schemaname = 'public' and tablename = 'financial_transactions'),
  2,
  'the ledger has exactly two policies, one read and one write'
);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'financial_transactions'
      and lower(cmd) in ('update', 'delete', 'all')
  ),
  'no policy permits an update or a delete on the ledger'
);

select is(
  (select relrowsecurity from pg_catalog.pg_class
   where oid = 'public.financial_transactions'::regclass),
  true,
  'row level security is enabled on the ledger'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.record_financial_transaction(uuid, text, bigint, text, date, text, uuid, uuid, text, text)',
    'execute'
  ),
  'a signed-in member may record a transaction'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.record_financial_transaction(uuid, text, bigint, text, date, text, uuid, uuid, text, text)',
    'execute'
  ),
  'an anonymous visitor may not record a transaction'
);

select ok(
  has_table_privilege('authenticated', 'public.financial_transactions', 'select'),
  'a member can read the ledger'
);

select ok(
  not has_table_privilege('anon', 'public.financial_transactions', 'select'),
  'anon cannot read the ledger'
);

select ok(
  not has_table_privilege('anon', 'public.financial_transactions', 'insert'),
  'anon cannot write the ledger'
);

select ok(
  not has_table_privilege('authenticated', 'public.financial_transactions', 'update'),
  'a client cannot update a recorded figure'
);

select ok(
  not has_table_privilege('authenticated', 'public.financial_transactions', 'delete'),
  'a client cannot delete a recorded figure'
);

select ok(
  has_column_privilege('authenticated', 'public.financial_transactions', 'amount_minor_units', 'insert'),
  'the recording function can supply the amount it validated'
);

select ok(
  not has_column_privilege('authenticated', 'public.financial_transactions', 'created_at', 'insert'),
  'a client cannot backdate when a record was made'
);

-- ---------------------------------------------------------------------------
-- 2. Converting a lead writes no money
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_1'), 'converted'
     ) $$,
  'an owner can convert enquiry one'
);

select lives_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_2'), 'converted'
     ) $$,
  'an owner can convert enquiry two'
);

reset role;

select is(
  (select count(*)::int from public.leads l
   where l.business_id = (select value from fixture where key = 'biz_a')
     and l.status = 'converted'),
  2,
  'both leads are converted'
);

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'a converted lead is not a recorded sale: the ledger is still empty'
);

select is(
  (select count(*)::int from public.financial_transactions),
  0,
  'conversion writes no ledger row for anyone'
);

-- ---------------------------------------------------------------------------
-- 3. Recording a sale, and the lead it came from
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 62525, 'INR', current_date - 3, '  Festival   order  ·  50 totes ',
       (select value from fixture where key = 'product_a'), null, null,
       'Paid by bank transfer at collection.'
     ) $$,
  'an owner can record a sale'
);

reset role;

insert into fixture (key, value)
select 'sale_1', f.id
from public.financial_transactions f
where f.business_id = (select value from fixture where key = 'biz_a')
  and f.title = 'Festival order · 50 totes';

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')),
  1,
  'exactly one row was written'
);

select is(
  (select f.kind || ' | ' || f.amount_minor_units::text || ' | ' || f.currency || ' | ' || f.title
   from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_1')),
  'sale | 62525 | INR | Festival order · 50 totes',
  'the amount is the integer it was given and the description is normalised'
);

select is(
  (select coalesce(f.recorded_by::text, 'none')
   from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_1')),
  'a1111111-1111-1111-1111-111111111111',
  'the row names the member who recorded it, from their own session'
);

select is(
  (select coalesce(f.category::text, 'none')
   from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_1')),
  'none',
  'a sale carries no expense category'
);

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 125050, 'INR', current_date - 1, 'Second run paid',
       null, (select l.id from public.leads l
              where l.enquiry_id = (select value from fixture where key = 'enq_1')),
       null, null
     ) $$,
  'an agent can file a sale against a converted lead'
);

reset role;

insert into fixture (key, value)
select 'sale_2', f.id
from public.financial_transactions f
where f.business_id = (select value from fixture where key = 'biz_a')
  and f.title = 'Second run paid';

select is(
  (select count(*)::int from public.leads l
   where l.id = (select f.lead_id from public.financial_transactions f
                 where f.id = (select value from fixture where key = 'sale_2'))),
  1,
  'the sale points at a real lead'
);

select ok(
  (select f.lead_id = (select l.id from public.leads l
                       where l.enquiry_id = (select value from fixture where key = 'enq_1'))
   from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_2')),
  'the sale points at the lead that was named'
);

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 125050, 'INR', current_date - 1, 'Second run paid again',
       null, (select f.lead_id from public.financial_transactions f
              where f.id = (select value from fixture where key = 'sale_2')),
       null, null
     ) $$,
  '23505',
  'sale_already_recorded_for_lead',
  'one lead cannot be paid for twice'
);

reset role;

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.kind = 'sale'),
  2,
  'the refused second payment wrote no income'
);

-- ---------------------------------------------------------------------------
-- 4. Recording an expense
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 180000, 'INR', current_date - 2, 'Studio rent',
       null, null, 'rent', null
     ) $$,
  'an owner can record a rent expense'
);

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 42050, 'INR', current_date - 2, 'Screen printing ink',
       null, null, 'materials', null
     ) $$,
  'an owner can record a materials expense'
);

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 90000, 'usd', current_date - 5, 'Licence fee',
       null, null, 'tools', 'Sent to the design tool vendor.'
     ) $$,
  'an expense in another currency is accepted and keeps its own code'
);

reset role;

select is(
  (select f.currency from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.title = 'Licence fee'),
  'USD',
  'the currency is upper-cased but never converted'
);

select is(
  (select coalesce(f.note, 'none') from public.financial_transactions f
   where f.title = 'Licence fee'),
  'Sent to the design tool vendor.',
  'the note is stored with the record'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 1, 'INR', current_date, 'Unknown category',
       null, null, 'stationery', null
     ) $$,
  '22023',
  'invalid_expense_category',
  'an expense category outside the seven is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 1, 'INR', current_date, 'A sale with a category',
       null, null, 'rent', null
     ) $$,
  '22023',
  'unexpected_expense_category',
  'a sale cannot carry an expense category'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 100, 'INR', current_date, 'An expense naming a product',
       (select value from fixture where key = 'product_a'), null, 'other', null
     ) $$,
  '22023',
  'product_only_for_sale',
  'an expense cannot be attributed to a catalogue item'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 100, 'INR', current_date, 'An expense naming a lead',
       null, (select l.id from public.leads l
              where l.enquiry_id = (select value from fixture where key = 'enq_1')),
       'other', null
     ) $$,
  '22023',
  'lead_only_for_sale',
  'an expense cannot be filed against a lead'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'refund', 100, 'INR', current_date, 'A kind that does not exist',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_kind',
  'only a sale or an expense can be recorded'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 0, 'INR', current_date, 'A zero amount',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_amount',
  'a zero amount is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', -50000, 'INR', current_date, 'A negative amount',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_amount',
  'direction is the kind, never the sign of a number'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100000000001, 'INR', current_date, 'An impossible amount',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_amount',
  'the catalogue ceiling applies to the ledger too'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'RUPEES', current_date, 'A currency that is not a code',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_currency',
  'a currency must be a three-letter code'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date + 1, 'Money that has not arrived',
       null, null, null, null
     ) $$,
  '22023',
  'financial_date_in_future',
  'a record cannot be dated in the future'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', date '1999-12-31', 'Before the ledger began',
       null, null, null, null
     ) $$,
  '22023',
  'financial_date_too_early',
  'a date outside the supported range is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'x',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_title',
  'a one-character description is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, repeat('x', 121),
       null, null, null, null
     ) $$,
  '22023',
  'invalid_financial_title',
  'an over-long description is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'expense', 100, 'INR', current_date, 'A long note',
       null, null, 'other', repeat('n', 501)
     ) $$,
  '22023',
  'invalid_financial_note',
  'an over-long note is refused'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       null, 'sale', 100, 'INR', current_date, 'No business named',
       null, null, null, null
     ) $$,
  '22023',
  'invalid_business',
  'a record must name the business it belongs to'
);

-- ---------------------------------------------------------------------------
-- 5. References are resolved inside the caller's own business
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'Another business item',
       (select value from fixture where key = 'product_b'), null, null, null
     ) $$,
  'P0002',
  'financial_product_not_found',
  'a catalogue item belonging to another business cannot be named'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'A retired print run',
       (select value from fixture where key = 'product_archived'), null, null, null
     ) $$,
  'P0002',
  'financial_product_not_found',
  'an archived catalogue item cannot be named'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'An invented item',
       gen_random_uuid(), null, null, null
     ) $$,
  'P0002',
  'financial_product_not_found',
  'an unknown product id cannot be named'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'Another business lead',
       null, (select value from fixture where key = 'lead_b'), null, null
     ) $$,
  'P0002',
  'financial_lead_not_found',
  'a lead belonging to another business cannot be paid off'
);

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'An invented lead',
       null, gen_random_uuid(), null, null
     ) $$,
  'P0002',
  'financial_lead_not_found',
  'an unknown lead id cannot be named'
);

reset role;

select is(
  (select count(*)::int from public.financial_transactions),
  5,
  'none of the refused records wrote a row'
);

-- ---------------------------------------------------------------------------
-- 6. Who may record
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'A viewer tries',
       null, null, null, null
     ) $$,
  '42501',
  'not_permitted',
  'a viewer may read the ledger but cannot add to it'
);

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')),
  5,
  'a viewer can still read every row of their own business'
);

reset role;

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'A stranger tries',
       null, null, null, null
     ) $$,
  '42501',
  'not_permitted',
  'another business owner cannot extend this ledger'
);

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'row level security hides the whole ledger from another business'
);

select lives_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_b'),
       'sale', 30000, 'INR', current_date - 1, 'Beans sold wholesale',
       (select value from fixture where key = 'product_b'), null, null, null
     ) $$,
  'the same person can record in their own business'
);

reset role;

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*)::int from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_b')),
  0,
  'and this business cannot read the other one either'
);

reset role;

select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
set local role authenticated;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'No session',
       null, null, null, null
     ) $$,
  '42501',
  'not_authenticated',
  'a token without a subject cannot record'
);

reset role;

select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select throws_ok(
  $$ select * from public.record_financial_transaction(
       (select value from fixture where key = 'biz_a'),
       'sale', 100, 'INR', current_date, 'Anonymous',
       null, null, null, null
     ) $$,
  '42501',
  null,
  'an anonymous caller has no execute privilege at all'
);

select throws_ok(
  $$ select count(*) from public.financial_transactions $$,
  '42501',
  null,
  'an anonymous caller has no access to the ledger table'
);

reset role;

-- ---------------------------------------------------------------------------
-- 7. The table refuses what the function refuses
-- ---------------------------------------------------------------------------
--
-- A member holds a column-level INSERT grant because the recording function is
-- SECURITY INVOKER. These probes show the rules do not live only in that
-- function: the constraints and the index hold even when a client writes the
-- row by hand.

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ insert into public.financial_transactions (business_id, kind, amount_minor_units, currency, occurred_on, title, category)
     values ((select value from fixture where key = 'biz_a'), 'sale', 100, 'INR', current_date, 'Hand-written', 'rent') $$,
  '23514',
  null,
  'a hand-written sale cannot carry an expense category'
);

select throws_ok(
  $$ insert into public.financial_transactions (business_id, kind, amount_minor_units, currency, occurred_on, title)
     values ((select value from fixture where key = 'biz_a'), 'sale', 0, 'INR', current_date, 'Zero again') $$,
  '23514',
  null,
  'a hand-written zero amount is refused by the column check'
);

select throws_ok(
  $$ insert into public.financial_transactions (business_id, kind, amount_minor_units, currency, occurred_on, title)
     values ((select value from fixture where key = 'biz_a'), 'transfer', 100, 'INR', current_date, 'A kind that does not exist') $$,
  '23514',
  null,
  'a hand-written kind outside sale and expense is refused'
);

select throws_ok(
  $$ insert into public.financial_transactions (business_id, kind, amount_minor_units, currency, occurred_on, title, lead_id)
     values ((select value from fixture where key = 'biz_a'), 'sale', 100, 'INR', current_date, 'Paid twice by hand',
             (select f.lead_id from public.financial_transactions f
              where f.id = (select value from fixture where key = 'sale_2'))) $$,
  '23505',
  null,
  'the unique index, not only the function, keeps one sale per lead'
);

-- ---------------------------------------------------------------------------
-- 8. A recorded figure is permanent
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ update public.financial_transactions
     set amount_minor_units = 1
     where id = (select value from fixture where key = 'sale_1') $$,
  '42501',
  null,
  'a member cannot edit a recorded amount'
);

select throws_ok(
  $$ delete from public.financial_transactions
     where business_id = (select value from fixture where key = 'biz_a') $$,
  '42501',
  null,
  'a member cannot delete the ledger'
);

reset role;

select is(
  (select f.amount_minor_units::text from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_1')),
  '62525',
  'the amount that was recorded is the amount that is still stored'
);

select ok(
  (select created_at is not null from public.financial_transactions f
   where f.id = (select value from fixture where key = 'sale_1')),
  'the database, not the client, stamps when the record was made'
);

-- ---------------------------------------------------------------------------
-- 9. Totals are integer sums of one currency
-- ---------------------------------------------------------------------------

select is(
  (select coalesce(sum(f.amount_minor_units), 0)::text
   from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.kind = 'sale'
     and f.currency = 'INR'),
  '187575',
  'revenue is the sum of the sale rows in that currency and nothing else'
);

select is(
  (select coalesce(sum(f.amount_minor_units), 0)::text
   from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.kind = 'expense'
     and f.currency = 'INR'),
  '222050',
  'expenses are the sum of the expense rows in that currency'
);

select is(
  (select (sum(case when f.kind = 'sale' then f.amount_minor_units else -f.amount_minor_units end))::text
   from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.currency = 'INR'),
  '-34475',
  'net profit is one integer column added up, and it may honestly be negative'
);

select is(
  (select count(*)::int
   from (
     select f.currency from public.financial_transactions f
     where f.business_id = (select value from fixture where key = 'biz_a')
     group by f.currency
   ) c),
  2,
  'the ledger reports two currencies instead of one blended total'
);

select is(
  (select coalesce(sum(f.amount_minor_units), 0)::text
   from public.financial_transactions f
   where f.business_id = (select value from fixture where key = 'biz_a')
     and f.currency = 'USD'),
  '90000',
  'the dollar figure stands on its own'
);

select is(
  (select count(*)::int
   from public.financial_transactions f
   join public.leads l on l.id = f.lead_id
   where l.enquiry_id = (select value from fixture where key = 'enq_2')),
  0,
  'the second converted lead is still unpaid: a pipeline stage is not income'
);

select * from finish();
rollback;
