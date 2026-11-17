-- M10.2A — flexible subscription and entitlement foundations.
--
-- Prepared, not executed in this workspace. No paid-plan limits are asserted:
-- the plan payload contains an arbitrary foundation key so that product limits
-- remain a configuration decision.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(8);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '11111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'plan-owner@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'other-owner@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );

insert into public.billing_accounts (id, owner_user_id, name)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Billing A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'Billing B');

insert into public.plan_versions (id, plan_code, version, display_name, entitlements, is_active)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'foundation_test',
  1,
  'Foundation test plan',
  '{"foundation":"flexible"}'::jsonb,
  true
);

insert into public.subscriptions (
  id, billing_account_id, plan_version_id, status
) values (
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'active'
);

insert into public.entitlement_overrides (
  id, billing_account_id, entitlement_key, value, reason
) values (
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'foundation_flag',
  '{"enabled":true}'::jsonb,
  'Test-only override; not a product limit'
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

-- Owner A: sees the plan catalogue and its own subscription/override.
reset role;
select pg_temp.authenticate_as('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*) from public.plan_versions where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
  1::bigint,
  'authenticated owner can read the plan catalogue'
);

select is(
  (select entitlements ->> 'foundation'
   from public.plan_versions
   where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
  'flexible',
  'entitlements remain flexible JSON rather than invented columns'
);

select is(
  (select count(*) from public.subscriptions where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
  1::bigint,
  'billing owner can read their subscription'
);

select is(
  (select count(*) from public.entitlement_overrides where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'),
  1::bigint,
  'billing owner can read their entitlement override'
);

-- Owner B: cannot see A's subscription or override.
reset role;
select pg_temp.authenticate_as('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  (select count(*) from public.subscriptions where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
  0::bigint,
  'another billing owner cannot read A subscription'
);

select is(
  (select count(*) from public.entitlement_overrides where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'),
  0::bigint,
  'another billing owner cannot read A override'
);

select throws_ok(
  $$ insert into public.subscriptions (
       billing_account_id, plan_version_id, status
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       'cccccccc-cccc-cccc-cccc-cccccccccccc',
       'active'
     ) $$,
  '42501',
  null,
  'authenticated clients cannot create subscriptions'
);

reset role;

select is(
  has_table_privilege('anon', 'public.plan_versions', 'select'),
  false,
  'anon has no plan catalogue grant'
);

select * from finish();
rollback;
