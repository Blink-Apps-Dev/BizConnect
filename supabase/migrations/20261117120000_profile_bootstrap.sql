-- M10.2B.2 — reliable personal-profile initialisation.
--
-- Every Supabase Auth user must end up with exactly one public.user_profiles
-- row. Two mechanisms guarantee that:
--
--   1. an AFTER INSERT trigger on auth.users creates the row for every new
--      registration, including registrations that still need email confirmation;
--   2. public.ensure_user_profile() is an idempotent, authenticated-only
--      backfill for rows that are missing for any other reason (a user created
--      before this migration, or a retried request).
--
-- Both run as SECURITY DEFINER because the client roles have no INSERT grant
-- on auth.users and must not be given one. The search_path is empty and every
-- object is schema-qualified, so a caller cannot shadow a referenced object.
-- This migration is additive and forward-only; it does not modify the two
-- committed tenancy migrations.

-- ---------------------------------------------------------------------------
-- Trigger: one profile per new Auth user
-- ---------------------------------------------------------------------------

create or replace function public.bootstrap_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  -- Prefer explicit signup metadata, then the email local part, then empty.
  v_display_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    ''
  );

  insert into public.user_profiles (user_id, display_name)
  values (new.id, left(v_display_name, 120))
  on conflict (user_id) do nothing;

  return new;
end;
$$;

comment on function public.bootstrap_user_profile() is
  'Creates the personal profile row for a new auth.users row. Idempotent.';

-- Trigger functions do not need EXECUTE for callers; remove every grant anyway.
revoke all on function public.bootstrap_user_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_bootstrap_profile on auth.users;

create trigger on_auth_user_created_bootstrap_profile
  after insert on auth.users
  for each row execute function public.bootstrap_user_profile();

-- ---------------------------------------------------------------------------
-- Backfill: idempotent, authenticated-only
-- ---------------------------------------------------------------------------

create or replace function public.ensure_user_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into public.user_profiles (user_id, display_name)
  values (v_user_id, '')
  on conflict (user_id) do nothing;
end;
$$;

comment on function public.ensure_user_profile() is
  'Idempotently creates the caller''s own profile row. Derived from auth.uid(), never from client input.';

revoke all on function public.ensure_user_profile() from public, anon, authenticated;
grant execute on function public.ensure_user_profile() to authenticated;
