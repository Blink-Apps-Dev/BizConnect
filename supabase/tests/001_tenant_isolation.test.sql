-- M10.2A — tenant isolation.
--
-- Prepared, not executed in this workspace: Docker/Postgres is unavailable.
-- Run with `npx supabase test db` after `npx supabase start`.
--
-- Every test runs inside one transaction that is rolled back at the end.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the migration owner before switching to authenticated)
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '11111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-a@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-b@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );

-- M10.2B.2 added the auth.users trigger that creates a profile row, so this
-- fixture must not insert a second one: it only sets the display names the
-- suite expects.
insert into public.user_profiles (user_id, display_name)
values
  ('11111111-1111-1111-1111-111111111111', 'Owner A'),
  ('22222222-2222-2222-2222-222222222222', 'Owner B')
on conflict (user_id) do update set display_name = excluded.display_name;

insert into public.billing_accounts (id, owner_user_id, name)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Billing A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'Billing B');

insert into public.businesses (id, billing_account_id, name)
values
  ('a1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Business A'),
  ('b1111111-1111-1111-1111-111111111111', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Business B');

insert into public.business_profiles (business_id, handle, tagline)
values
  ('a1111111-1111-1111-1111-111111111111', 'business-a', 'Profile A'),
  ('b1111111-1111-1111-1111-111111111111', 'business-b', 'Profile B');

insert into public.business_memberships (business_id, user_id, role, status)
values
  ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'owner', 'active'),
  ('b1111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'owner', 'active');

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
-- User A: owner of Business A
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*) from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  1::bigint,
  'owner A can read own business'
);

select is(
  (select count(*) from public.businesses where id = 'b1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'owner A cannot read business B'
);

select is(
  (select count(*) from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  1::bigint,
  'owner A can read own business profile'
);

select is(
  (select count(*) from public.billing_accounts where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  1::bigint,
  'owner A can read own billing account'
);

select is(
  (select count(*) from public.business_memberships where business_id = 'a1111111-1111-1111-1111-111111111111'),
  1::bigint,
  'owner A can read own membership list'
);

-- ---------------------------------------------------------------------------
-- User B: owner of Business B
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  (select count(*) from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'owner B cannot read business A'
);

select is(
  (select count(*) from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'owner B cannot read business A profile'
);

select is(
  (select count(*) from public.billing_accounts where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  0::bigint,
  'owner B cannot read billing A'
);

select is(
  (select count(*) from public.business_memberships where business_id = 'a1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'owner B cannot read business A membership'
);

-- A write that is filtered by RLS affects zero rows. Check the stored value
-- after returning to the test owner so the assertion cannot be explained by
-- read filtering.
update public.businesses
set name = 'Hijacked A'
where id = 'a1111111-1111-1111-1111-111111111111';

update public.business_profiles
set tagline = 'Hijacked profile'
where business_id = 'a1111111-1111-1111-1111-111111111111';

reset role;

select is(
  (select name from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  'Business A',
  'owner B cannot update business A'
);

select is(
  (select tagline from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  'Profile A',
  'owner B cannot update business A profile'
);

-- A cross-tenant membership insert must fail at the RLS boundary.
reset role;
select pg_temp.authenticate_as('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ insert into public.business_memberships (business_id, user_id, role, status)
     values (
       'a1111111-1111-1111-1111-111111111111',
       '22222222-2222-2222-2222-222222222222',
       'viewer',
       'active'
     ) $$,
  '42501',
  null,
  'owner B cannot add themselves to business A'
);

reset role;

-- Anonymous access is denied by missing table/function grants, not merely by
-- an empty RLS result.
select is(
  has_table_privilege('anon', 'public.businesses', 'select'),
  false,
  'anon has no select grant on businesses'
);

select is(
  has_function_privilege('anon', 'public.is_business_member(uuid)', 'execute'),
  false,
  'anon cannot execute membership helper'
);

select * from finish();
rollback;
