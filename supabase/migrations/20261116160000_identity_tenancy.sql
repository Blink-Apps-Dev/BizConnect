-- M10.2A — identity, billing, businesses and memberships.
--
-- This migration is intentionally free of seeded users, plans, businesses or
-- paid entitlements. Plan values live in plan_versions.entitlements so product
-- decisions do not require a schema rewrite.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'membership_role'
  ) then
    create type public.membership_role as enum ('owner', 'admin', 'agent', 'viewer');
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'membership_status'
  ) then
    create type public.membership_status as enum ('active', 'suspended');
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'business_status'
  ) then
    create type public.business_status as enum ('active', 'archived');
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'billing_account_status'
  ) then
    create type public.billing_account_status as enum ('active', 'suspended', 'closed');
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'subscription_status'
  ) then
    create type public.subscription_status as enum (
      'trialing', 'active', 'past_due', 'paused', 'canceled', 'incomplete'
    );
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Personal profile
-- ---------------------------------------------------------------------------

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  avatar_url text,
  handle text check (
    handle is null
    or handle ~ '^[a-z0-9][a-z0-9._-]{1,49}$'
  ),
  locale text not null default 'en-IN' check (char_length(locale) between 2 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists user_profiles_handle_lower_key
  on public.user_profiles (lower(handle))
  where handle is not null;

comment on table public.user_profiles is
  'Personal profile. Business identity belongs in business_profiles, never here.';

-- ---------------------------------------------------------------------------
-- Billing and flexible entitlements
-- ---------------------------------------------------------------------------

create table if not exists public.billing_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete restrict,
  name text not null default 'Personal account'
    check (char_length(btrim(name)) between 1 and 120),
  status public.billing_account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_accounts_owner_user_id_idx
  on public.billing_accounts (owner_user_id);

comment on table public.billing_accounts is
  'The subscription owner. Initial accounts are personal; team billing can be added later.';

create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null
    check (plan_code ~ '^[a-z0-9][a-z0-9_]{0,63}$'),
  version integer not null check (version > 0),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120),
  -- Keep limits/features here as data. Do not add unapproved paid-plan values
  -- as columns or hard-coded checks.
  entitlements jsonb not null default '{}'::jsonb
    check (jsonb_typeof(entitlements) = 'object'),
  is_active boolean not null default true,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  constraint plan_versions_code_version_key unique (plan_code, version),
  constraint plan_versions_effective_range_check
    check (effective_to is null or effective_to > effective_from)
);

create index if not exists plan_versions_active_code_idx
  on public.plan_versions (plan_code, version desc)
  where is_active;

comment on table public.plan_versions is
  'Immutable, versioned plan configuration. Paid limits are product decisions, not schema defaults.';

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.billing_accounts (id) on delete restrict,
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  status public.subscription_status not null default 'active',
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- A future payment adapter may store its opaque reference here. No provider
  -- secret or customer credential belongs in this table.
  external_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_period_check
    check (current_period_end is null or current_period_end > current_period_start)
);

create unique index if not exists subscriptions_one_open_per_billing_idx
  on public.subscriptions (billing_account_id)
  where status in ('trialing', 'active', 'past_due', 'paused');

create index if not exists subscriptions_plan_version_id_idx
  on public.subscriptions (plan_version_id);

create table if not exists public.entitlement_overrides (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.billing_accounts (id) on delete cascade,
  entitlement_key text not null
    check (entitlement_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  value jsonb not null,
  reason text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint entitlement_overrides_unique_key
    unique (billing_account_id, entitlement_key),
  constraint entitlement_overrides_expiry_check
    check (expires_at is null or expires_at > created_at)
);

comment on table public.entitlement_overrides is
  'Explicit, auditable per-account grants. No paid limits are seeded here.';

-- ---------------------------------------------------------------------------
-- Businesses and memberships
-- ---------------------------------------------------------------------------

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.billing_accounts (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  status public.business_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists businesses_billing_account_id_idx
  on public.businesses (billing_account_id);

create table if not exists public.business_profiles (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  handle text not null check (handle ~ '^[a-z0-9][a-z0-9._-]{1,49}$'),
  tagline text not null default '' check (char_length(tagline) <= 280),
  category text not null default 'General' check (char_length(category) <= 120),
  city text not null default '' check (char_length(city) <= 120),
  region text not null default '' check (char_length(region) <= 120),
  country_code text not null default 'IN'
    check (country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'Asia/Kolkata'
    check (char_length(timezone) between 3 and 64),
  currency text not null default 'INR'
    check (currency ~ '^[A-Z]{3}$'),
  support_email text,
  support_phone_masked text,
  hours jsonb not null default '{}'::jsonb
    check (jsonb_typeof(hours) = 'object'),
  days text not null default '' check (char_length(days) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists business_profiles_handle_lower_key
  on public.business_profiles (lower(handle));

create table if not exists public.business_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete restrict,
  role public.membership_role not null default 'viewer',
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_memberships_business_user_key unique (business_id, user_id)
);

create index if not exists business_memberships_user_id_idx
  on public.business_memberships (user_id);

-- Exactly one active owner per business. The uniqueness constraint makes a
-- two-owner intermediate state invalid; ownership transfer must be a controlled
-- server function in a later milestone.
create unique index if not exists business_memberships_one_active_owner_idx
  on public.business_memberships (business_id)
  where role = 'owner' and status = 'active';

-- ---------------------------------------------------------------------------
-- Timestamps + last-owner protection
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_profiles_set_updated_at on public.user_profiles;
create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists billing_accounts_set_updated_at on public.billing_accounts;
create trigger billing_accounts_set_updated_at
  before update on public.billing_accounts
  for each row execute function public.set_updated_at();

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists entitlement_overrides_set_updated_at on public.entitlement_overrides;
create trigger entitlement_overrides_set_updated_at
  before update on public.entitlement_overrides
  for each row execute function public.set_updated_at();

drop trigger if exists businesses_set_updated_at on public.businesses;
create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

drop trigger if exists business_profiles_set_updated_at on public.business_profiles;
create trigger business_profiles_set_updated_at
  before update on public.business_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists business_memberships_set_updated_at on public.business_memberships;
create trigger business_memberships_set_updated_at
  before update on public.business_memberships
  for each row execute function public.set_updated_at();

create or replace function public.prevent_last_owner_demotion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and old.status = 'active'
     and (new.role <> 'owner' or new.status <> 'active') then
    if not exists (
      select 1
      from public.business_memberships m
      where m.business_id = old.business_id
        and m.id <> old.id
        and m.role = 'owner'
        and m.status = 'active'
    ) then
      raise exception 'Cannot remove or demote the last active owner';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists business_memberships_protect_last_owner on public.business_memberships;
create trigger business_memberships_protect_last_owner
  before update on public.business_memberships
  for each row execute function public.prevent_last_owner_demotion();

-- Revoke PUBLIC *and* the named client roles. Supabase hosted projects may
-- grant EXECUTE directly to anon/authenticated through default privileges;
-- revoking only PUBLIC would leave those direct grants intact.
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.prevent_last_owner_demotion() from public, anon, authenticated;
