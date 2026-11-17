-- M10.2A — membership role matrix.
--
-- Prepared, not executed in this workspace. Run after a local Supabase/Postgres
-- runtime is available.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(15);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '11111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'outsider@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'agent@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'viewer@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '55555555-5555-5555-5555-555555555555',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '66666666-6666-6666-6666-666666666666',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'new-viewer@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    '77777777-7777-7777-7777-777777777777',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'new-agent@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );

insert into public.billing_accounts (id, owner_user_id, name)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '11111111-1111-1111-1111-111111111111',
  'Billing A'
);

insert into public.businesses (id, billing_account_id, name)
values (
  'a1111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Business A'
);

insert into public.business_profiles (business_id, handle, tagline)
values (
  'a1111111-1111-1111-1111-111111111111',
  'business-a',
  'Original profile'
);

insert into public.business_memberships (business_id, user_id, role, status)
values
  ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'owner', 'active'),
  ('a1111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555', 'admin', 'active'),
  ('a1111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', 'agent', 'active'),
  ('a1111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', 'viewer', 'active');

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
-- Viewer: read-only member
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('44444444-4444-4444-4444-444444444444');
set local role authenticated;

select is(
  (select count(*) from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  1::bigint,
  'viewer can read the business'
);

select is(
  (select count(*) from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  1::bigint,
  'viewer can read the business profile'
);

update public.businesses
set name = 'Viewer Rename'
where id = 'a1111111-1111-1111-1111-111111111111';

reset role;

select is(
  (select name from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  'Business A',
  'viewer cannot update the business'
);

-- ---------------------------------------------------------------------------
-- Outsider
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  (select count(*) from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'outsider cannot read the business'
);

select is(
  (select count(*) from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  0::bigint,
  'outsider cannot read the business profile'
);

-- ---------------------------------------------------------------------------
-- Owner: may add a viewer
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ insert into public.business_memberships (business_id, user_id, role, status)
     values (
       'a1111111-1111-1111-1111-111111111111',
       '66666666-6666-6666-6666-666666666666',
       'viewer',
       'active'
     ) $$,
  'owner can add a viewer'
);

-- ---------------------------------------------------------------------------
-- Admin: may add an agent, but cannot touch owners or create owners
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('55555555-5555-5555-5555-555555555555');
set local role authenticated;

select lives_ok(
  $$ insert into public.business_memberships (business_id, user_id, role, status)
     values (
       'a1111111-1111-1111-1111-111111111111',
       '77777777-7777-7777-7777-777777777777',
       'agent',
       'active'
     ) $$,
  'admin can add an agent'
);

update public.businesses
set name = 'Admin Rename'
where id = 'a1111111-1111-1111-1111-111111111111';

update public.business_profiles
set tagline = 'Admin profile'
where business_id = 'a1111111-1111-1111-1111-111111111111';

update public.business_memberships
set status = 'suspended'
where business_id = 'a1111111-1111-1111-1111-111111111111'
  and user_id = '11111111-1111-1111-1111-111111111111';

select throws_ok(
  $$ update public.business_memberships
     set role = 'owner'
     where business_id = 'a1111111-1111-1111-1111-111111111111'
       and user_id = '77777777-7777-7777-7777-777777777777' $$,
  '42501',
  null,
  'admin cannot promote a member to owner'
);

reset role;

select is(
  (select name from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  'Admin Rename',
  'admin can update the business'
);

select is(
  (select tagline from public.business_profiles where business_id = 'a1111111-1111-1111-1111-111111111111'),
  'Admin profile',
  'admin can update the business profile'
);

select is(
  (select status::text from public.business_memberships
   where business_id = 'a1111111-1111-1111-1111-111111111111'
     and user_id = '11111111-1111-1111-1111-111111111111'),
  'active',
  'admin cannot suspend the owner'
);

-- ---------------------------------------------------------------------------
-- Agent and viewer cannot manage members
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('33333333-3333-3333-3333-333333333333');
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
  'agent cannot add a member'
);

update public.businesses
set name = 'Agent Rename'
where id = 'a1111111-1111-1111-1111-111111111111';

reset role;

select is(
  (select name from public.businesses where id = 'a1111111-1111-1111-1111-111111111111'),
  'Admin Rename',
  'agent cannot update the business'
);

reset role;
select pg_temp.authenticate_as('44444444-4444-4444-4444-444444444444');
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
  'viewer cannot add a member'
);

-- ---------------------------------------------------------------------------
-- Last owner protection
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ update public.business_memberships
     set role = 'admin'
     where business_id = 'a1111111-1111-1111-1111-111111111111'
       and user_id = '11111111-1111-1111-1111-111111111111' $$,
  'P0001',
  'Cannot remove or demote the last active owner',
  'owner cannot demote the last active owner'
);

reset role;

select * from finish();
rollback;
