-- M10.2C.2 — business data foundation: profile edits and a product catalogue.
--
-- Prepared, not executed in this workspace (no Docker/Supabase runtime here).
-- Run with `npx supabase test db` after `npx supabase db reset`.
--
-- Everything runs inside one transaction that is rolled back at the end, so no
-- fixture survives the suite. Users are inserted into auth.users only inside
-- this rolled-back transaction.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(41);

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

-- The suite reads fixture ids from inside lives_ok/throws_ok blocks, which run
-- as authenticated. Without this grant those calls fail with 42501 before they
-- ever reach the function under test.
grant select on fixture to authenticated;

-- ---------------------------------------------------------------------------
-- Businesses: A owns one, B owns two (second only because of a test plan row),
-- C is a viewer on A's business.
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business(
       'Priya Design Studio', 'Creative & Design', 'Brand identity for small shops.'
     ) $$,
  'a verified user can create a business'
);

reset role;

insert into fixture (key, value)
select 'biz_a', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'a1111111-1111-1111-1111-111111111111';

insert into fixture (key, value)
select 'ba_a', ba.id
from public.billing_accounts ba
where ba.owner_user_id = 'a1111111-1111-1111-1111-111111111111';

insert into public.business_memberships (business_id, user_id, role, status)
values (
  (select value from fixture where key = 'biz_a'),
  'c3333333-3333-3333-3333-333333333333',
  'viewer',
  'active'
);

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Coffee bar.') $$,
  'a second user can create their own business'
);

reset role;

insert into fixture (key, value)
select 'biz_b', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'b2222222-2222-2222-2222-222222222222';

insert into fixture (key, value)
select 'ba_b', ba.id
from public.billing_accounts ba
where ba.owner_user_id = 'b2222222-2222-2222-2222-222222222222';

-- Test-only entitlement of two businesses for B (no migration seeds a paid plan).
insert into public.plan_versions (id, plan_code, version, display_name, entitlements)
values (
  'd1111111-1111-1111-1111-111111111111',
  'test_two_businesses',
  1,
  'Test two businesses',
  '{"businessLimit": 2}'::jsonb
);

insert into public.subscriptions (billing_account_id, plan_version_id, status)
values (
  (select value from fixture where key = 'ba_b'),
  'd1111111-1111-1111-1111-111111111111',
  'active'
);

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Bakery B', 'Food & Beverage', 'Bread.') $$,
  'the entitlement allows a second business'
);

reset role;

insert into fixture (key, value)
select 'biz_b2', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'b2222222-2222-2222-2222-222222222222'
  and b.name = 'Bakery B';

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'authenticated',
    'public.update_business_profile(uuid, text, text, text, text, text, text, text)',
    'execute'
  ),
  'authenticated may execute update_business_profile'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.create_business_product(uuid, text, text, text, bigint, text, boolean)',
    'execute'
  ),
  'anon may not execute create_business_product'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_business_product(uuid, text, text, text, bigint, text, boolean)',
    'execute'
  ),
  'authenticated may execute create_business_product'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.update_business_product(uuid, uuid, text, text, text, bigint, text, boolean, boolean)',
    'execute'
  ),
  'authenticated may execute update_business_product'
);

select is(
  (select count(*)::int
   from pg_catalog.pg_policies
   where schemaname = 'public'
     and tablename = 'business_products'
     and policyname::text in (
       'business_products_select_member',
       'business_products_insert_admin',
       'business_products_update_admin'
     )),
  3,
  'the catalogue has three business-scoped policies and no delete policy'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select throws_ok(
  $$ select * from public.create_business_product(
       gen_random_uuid(), 'Anonymous item', '', 'product', 0, 'INR', true
     ) $$,
  '42501',
  null,
  'an anonymous caller cannot create a product'
);

-- ---------------------------------------------------------------------------
-- Profile update: owner succeeds
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_a'),
       '  Priya   Studio ',
       'Creative & Design',
       'Brand identity, packaging and print.',
       'Pune',
       'Maharashtra',
       'IN',
       'INR'
     ) $$,
  'an owner can update the business profile'
);

reset role;

select is(
  (select b.name from public.businesses b where b.id = (select value from fixture where key = 'biz_a')),
  'Priya Studio',
  'the business name is normalised and saved'
);

select is(
  (select bp.tagline || ' | ' || bp.category || ' | ' || bp.city || ' | ' ||
          bp.region || ' | ' || bp.country_code || ' | ' || bp.currency
   from public.business_profiles bp
   where bp.business_id = (select value from fixture where key = 'biz_a')),
  'Brand identity, packaging and print. | Creative & Design | Pune | Maharashtra | IN | INR',
  'the profile fields are saved together with the name'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_a'),
       'Priya Studio', 'Creative & Design', '', '', '', 'IN', 'RUPEES'
     ) $$,
  '22023',
  'invalid_business_currency',
  'an invalid currency is refused by the database'
);

select throws_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_a'),
       'Priya Studio', 'Creative & Design', '', '', '', 'IND', 'INR'
     ) $$,
  '22023',
  'invalid_business_country',
  'an invalid country code is refused by the database'
);

-- A name already used inside the same billing account is a duplicate.
reset role;
select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_b2'),
       'Cafe B', 'Food & Beverage', 'Bread.', '', '', 'IN', 'INR'
     ) $$,
  '23505',
  null,
  'renaming a business onto a name its account already uses violates the unique index'
);

-- A viewer cannot edit the profile even though the row is visible to them.
reset role;
select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_a'),
       'Hijacked', 'Other', '', '', '', 'IN', 'INR'
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot edit the business profile'
);

-- A signed-in user with no membership cannot edit another business either.
reset role;
select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_profile(
       (select value from fixture where key = 'biz_a'),
       'Cross Tenant', 'Other', '', '', '', 'IN', 'INR'
     ) $$,
  '42501',
  'not_permitted',
  'a non-member cannot edit another business profile'
);

-- ---------------------------------------------------------------------------
-- Products: owner creates, everyone else is refused
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       '  Cotton   tote bag ',
       'Heavy cotton, screen printed.',
       'product',
       125050,
       'INR',
       true
     ) $$,
  'an owner can create a product'
);

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Brand audit',
       'A two-day review of the brand.',
       'service',
       2500000,
       'INR',
       true
     ) $$,
  'an owner can create a service'
);

reset role;

insert into fixture (key, value)
select 'product_a', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and p.name = 'Cotton tote bag';

insert into fixture (key, value)
select 'service_a', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and p.name = 'Brand audit';

select is(
  (select p.price_minor_units from public.business_products p
   where p.id = (select value from fixture where key = 'product_a')),
  125050::bigint,
  'the price is stored as integer minor units'
);

select is(
  (select p.name || ' | ' || p.item_type::text || ' | ' || p.currency || ' | ' ||
          p.is_available::text
   from public.business_products p
   where p.id = (select value from fixture where key = 'product_a')),
  'Cotton tote bag | product | INR | true',
  'the name is normalised and type, currency and availability are stored'
);

select is(
  (select p.item_type::text from public.business_products p
   where p.id = (select value from fixture where key = 'service_a')),
  'service',
  'a service is stored as a service'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Negative price', '', 'product', -100, 'INR', true
     ) $$,
  '22023',
  'invalid_item_price',
  'a negative price is refused by the database'
);

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Gift card', '', 'gift', 100, 'INR', true
     ) $$,
  '22023',
  'invalid_item_type',
  'an unknown item type is refused by the database'
);

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Rupee item', '', 'product', 100, 'RUPEES', true
     ) $$,
  '22023',
  'invalid_item_currency',
  'an invalid currency is refused by the database'
);

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Cotton tote bag', 'Second one.', 'product', 100, 'INR', true
     ) $$,
  '23505',
  null,
  'a duplicate item name inside one business violates the unique index'
);

reset role;
select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Viewer item', '', 'product', 100, 'INR', true
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot create a product'
);

reset role;
select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Cross tenant item', '', 'product', 100, 'INR', true
     ) $$,
  '42501',
  'not_permitted',
  'a non-member cannot create a product on another business'
);

-- The RLS insert policy blocks a direct write even for a member without a role.
reset role;
select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ insert into public.business_products (business_id, name, price_minor_units, currency)
     values ((select value from fixture where key = 'biz_a'), 'Direct viewer item', 100, 'INR') $$,
  '42501',
  null,
  'a viewer cannot insert a product row directly'
);

reset role;
select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ insert into public.business_products (business_id, name, price_minor_units, currency)
     values ((select value from fixture where key = 'biz_a'), 'Direct tenant item', 100, 'INR') $$,
  '42501',
  null,
  'a non-member cannot insert a product row directly'
);

-- ---------------------------------------------------------------------------
-- Catalogue isolation
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.business_products p
   where p.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'another business owner cannot read this catalogue'
);

reset role;
select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*)::int from public.business_products p
   where p.business_id = (select value from fixture where key = 'biz_a')),
  2,
  'an active member can read the catalogue'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select throws_ok(
  $$ select count(*) from public.business_products $$,
  '42501',
  null,
  'an anonymous visitor has no access to the catalogue table'
);

-- ---------------------------------------------------------------------------
-- Update and archive
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.update_business_product(
       (select value from fixture where key = 'biz_a'),
       (select value from fixture where key = 'product_a'),
       'Linen tote bag',
       'Lighter weave.',
       'product',
       99900,
       'INR',
       false,
       false
     ) $$,
  'an owner can update a product'
);

reset role;

select is(
  (select p.name || ' | ' || p.price_minor_units::text || ' | ' || p.is_available::text
   from public.business_products p
   where p.id = (select value from fixture where key = 'product_a')),
  'Linen tote bag | 99900 | false',
  'the updated name, price and availability are stored'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.update_business_product(
       (select value from fixture where key = 'biz_a'),
       (select value from fixture where key = 'service_a'),
       'Brand audit',
       'A two-day review of the brand.',
       'service',
       2500000,
       'INR',
       true,
       true
     ) $$,
  'an owner can archive a service'
);

reset role;

select is(
  (select (p.archived_at is not null)::text from public.business_products p
   where p.id = (select value from fixture where key = 'service_a')),
  'true',
  'archiving stamps archived_at instead of deleting the row'
);

select is(
  (select count(*)::int from public.business_products p
   where p.business_id = (select value from fixture where key = 'biz_a')),
  2,
  'an archived item stays on record'
);

-- B administers their own business, but the item belongs to A's business.
select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_product(
       (select value from fixture where key = 'biz_b'),
       (select value from fixture where key = 'product_a'),
       'Stolen', '', 'product', 1, 'INR', true, false
     ) $$,
  'P0002',
  'business_item_not_found',
  'an item cannot be updated through a different business id'
);

reset role;
select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_business_product(
       (select value from fixture where key = 'biz_a'),
       (select value from fixture where key = 'product_a'),
       'Viewer rename', '', 'product', 1, 'INR', true, false
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot update a product'
);

-- business_id is not in the update column grant, so an item cannot be moved.
reset role;
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ update public.business_products
     set business_id = (select value from fixture where key = 'biz_b')
     where id = (select value from fixture where key = 'product_a') $$,
  '42501',
  null,
  'a client cannot move an item to another business'
);

reset role;

select * from finish();
rollback;
