-- M10.2B.2 — personal-profile bootstrap.
--
-- Prepared, not executed in this workspace (no Docker/Supabase runtime here).
-- Run with `supabase test db` after `supabase db reset`.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(10);

-- ---------------------------------------------------------------------------
-- Fixtures: both inserts fire the auth.users trigger
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    'd1111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'profile-owner@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Profile Owner"}'::jsonb,
    now(), now()
  ),
  (
    'd2222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'emailuser@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(), now()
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
-- Trigger: exactly one profile, useful default display name
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.user_profiles
   where user_id = 'd1111111-1111-1111-1111-111111111111'),
  1,
  'the auth.users trigger creates exactly one profile row'
);

select is(
  (select display_name from public.user_profiles
   where user_id = 'd1111111-1111-1111-1111-111111111111'),
  'Profile Owner',
  'the trigger uses the signup display_name metadata'
);

select is(
  (select display_name from public.user_profiles
   where user_id = 'd2222222-2222-2222-2222-222222222222'),
  'emailuser',
  'the trigger derives a display name from the email local part'
);

-- ---------------------------------------------------------------------------
-- Isolation: own row readable, other rows invisible
-- ---------------------------------------------------------------------------

reset role;
select pg_temp.authenticate_as('d1111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*)::int from public.user_profiles
   where user_id = 'd1111111-1111-1111-1111-111111111111'),
  1,
  'a user can read their own profile'
);

select is(
  (select count(*)::int from public.user_profiles
   where user_id = 'd2222222-2222-2222-2222-222222222222'),
  0,
  'a user cannot read another user''s profile'
);

-- ---------------------------------------------------------------------------
-- Idempotent initialisation
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.ensure_user_profile() $$,
  'the authenticated owner can call ensure_user_profile'
);

select public.ensure_user_profile();
reset role;

select is(
  (select count(*)::int from public.user_profiles
   where user_id = 'd1111111-1111-1111-1111-111111111111'),
  1,
  'repeated initialisation still leaves exactly one profile row'
);

-- ---------------------------------------------------------------------------
-- Backfill: a missing row is recreated for its own user only
-- ---------------------------------------------------------------------------

delete from public.user_profiles
where user_id = 'd2222222-2222-2222-2222-222222222222';

reset role;
select pg_temp.authenticate_as('d2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select public.ensure_user_profile() $$,
  'ensure_user_profile backfills a missing row'
);

reset role;

select is(
  (select count(*)::int from public.user_profiles
   where user_id = 'd2222222-2222-2222-2222-222222222222'),
  1,
  'the backfill creates exactly one row'
);

-- ---------------------------------------------------------------------------
-- Anonymous callers cannot initialise anything
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claim.sub', '', true);
reset role;
set local role anon;

select throws_ok(
  $$ select public.ensure_user_profile() $$,
  '42501',
  null,
  'anonymous callers cannot initialise a profile'
);

reset role;

select * from finish();
rollback;
