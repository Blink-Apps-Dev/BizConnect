-- M10.2C.1 — secure business creation and ownership.
--
-- Prepared, not executed in this workspace (no Docker/Supabase runtime here).
-- Run with `npx supabase test db` after `npx supabase db reset`.
--
-- Everything runs inside one transaction that is rolled back at the end.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(26);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    'e1111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'founder-a@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'e2222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'founder-b@example.test', 'test-hash', now(),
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

-- ---------------------------------------------------------------------------
-- Function privileges: only signed-in users, never anon
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_business(text, text, text)',
    'execute'
  ),
  'authenticated may execute create_business'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.create_business(text, text, text)',
    'execute'
  ),
  'anon may not execute create_business'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select throws_ok(
  $$ select * from public.create_business('Anonymous Co', 'Other', '') $$,
  '42501',
  null,
  'an anonymous caller cannot create a business'
);

-- ---------------------------------------------------------------------------
-- User A: the happy path
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('e1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business(
       '  Priya   Design Studio ',
       'Creative & Design',
       'Brand identity and packaging for small shops.'
     ) $$,
  'a signed-in user can create a business'
);

reset role;

select is(
  (select count(*)::int
   from public.businesses b
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  1,
  'exactly one business row is created'
);

select is(
  (select count(*)::int from public.billing_accounts
   where owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  1,
  'exactly one personal billing account is created'
);

select is(
  (select b.name
   from public.businesses b
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  'Priya Design Studio',
  'the name is trimmed and internal whitespace is collapsed'
);

select is(
  (select bp.handle
   from public.business_profiles bp
   join public.businesses b on b.id = bp.business_id
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  'priya-design-studio',
  'a URL-safe handle is derived from the name'
);

select is(
  (select bp.category || ' | ' || bp.tagline
   from public.business_profiles bp
   join public.businesses b on b.id = bp.business_id
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  'Creative & Design | Brand identity and packaging for small shops.',
  'the category and description are stored on the business profile'
);

select is(
  (select m.user_id::text || ' ' || m.role::text || ' ' || m.status::text
   from public.business_memberships m
   join public.businesses b on b.id = m.business_id
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  'e1111111-1111-1111-1111-111111111111 owner active',
  'the caller becomes the active owner of the new business'
);

select is(
  (select role::text from public.business_memberships
   where business_id = (
     select b.id from public.businesses b
     join public.billing_accounts ba on ba.id = b.billing_account_id
     where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'
   )),
  'owner',
  'the created membership is an owner membership, not admin or viewer'
);

-- ---------------------------------------------------------------------------
-- Free limit: one owned business, enforced inside the transaction
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('e1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business('Second Venture', 'Other', '') $$,
  'P0001',
  'business_limit_reached',
  'a Free account cannot create a second business'
);

reset role;
select pg_temp.authenticate_as('e1111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  public.business_account_limit(),
  1,
  'the Free limit is one owned business'
);

-- ---------------------------------------------------------------------------
-- User B: validation, duplicate names and plan entitlements
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('e2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business('   ', 'Other', '') $$,
  '22023',
  'invalid_business_name',
  'a blank name is rejected by the database too'
);

select throws_ok(
  $$ select * from public.create_business(
       'Cafe B', 'Food & Beverage', repeat('x', 281)
     ) $$,
  '22023',
  'invalid_business_description',
  'an over-long description is rejected by the database'
);

-- No INSERT grant and no INSERT policy: the function is the only creation path.
select throws_ok(
  $$ insert into public.businesses (billing_account_id, name)
     values (gen_random_uuid(), 'Direct Insert Ltd') $$,
  '42501',
  null,
  'a signed-in user cannot insert a business row directly'
);

reset role;

-- Give B an explicit, versioned entitlement of two businesses (test fixture only;
-- no plan rows are seeded by any migration).
insert into public.plan_versions (id, plan_code, version, display_name, entitlements)
values (
  'c1111111-1111-1111-1111-111111111111',
  'test_two_businesses',
  1,
  'Test two businesses',
  '{"businessLimit": 2}'::jsonb
);

insert into public.billing_accounts (id, owner_user_id, name)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'e2222222-2222-2222-2222-222222222222',
  'Billing B'
);

insert into public.subscriptions (billing_account_id, plan_version_id, status)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'c1111111-1111-1111-1111-111111111111',
  'active'
);

select pg_temp.authenticate_as('e2222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  public.business_account_limit(),
  2,
  'the limit comes from the plan entitlement, not from a hard-coded check'
);

select lives_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Coffee bar') $$,
  'a plan with two slots allows a first business'
);

select lives_ok(
  $$ select * from public.create_business('Bakery B', 'Food & Beverage', 'Bread') $$,
  'a plan with two slots allows a second business'
);

select throws_ok(
  $$ select * from public.create_business('Bakery B', 'Food & Beverage', 'Bread') $$,
  'P0001',
  'business_limit_reached',
  'a third business exceeds the entitled limit'
);

reset role;

-- Duplicate names inside one billing account are refused by the unique index,
-- which is what stops a double-submitted form from creating two rows.
select pg_temp.authenticate_as('e2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Another one') $$,
  'P0001',
  'business_limit_reached',
  'a duplicate request is refused before it can duplicate a row'
);

reset role;

update public.subscriptions
set status = 'canceled'
where billing_account_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

insert into public.plan_versions (id, plan_code, version, display_name, entitlements)
values (
  'c2222222-2222-2222-2222-222222222222',
  'test_three_businesses',
  1,
  'Test three businesses',
  '{"businessLimit": 3}'::jsonb
);

insert into public.subscriptions (billing_account_id, plan_version_id, status)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'c2222222-2222-2222-2222-222222222222',
  'active'
);

select pg_temp.authenticate_as('e2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Another one') $$,
  '23505',
  null,
  'a duplicate business name in the same account violates the unique index'
);

reset role;

select is(
  (select count(*)::int
   from public.business_memberships
   where user_id = 'e2222222-2222-2222-2222-222222222222'
     and role = 'owner'
     and status = 'active'),
  2,
  'the failed duplicate attempt did not create a third owned business'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: ownership is per user
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('e2222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  (select count(*)::int
   from public.businesses b
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  0,
  'another user''s business is invisible'
);

select is(
  (select count(*)::int
   from public.business_memberships
   where user_id = 'e1111111-1111-1111-1111-111111111111'),
  0,
  'another user''s membership is invisible'
);

select is(
  (select count(*)::int
   from public.business_profiles bp
   join public.businesses b on b.id = bp.business_id
   join public.billing_accounts ba on ba.id = b.billing_account_id
   where ba.owner_user_id = 'e1111111-1111-1111-1111-111111111111'),
  0,
  'another user''s business profile is invisible'
);

reset role;

select * from finish();
rollback;
