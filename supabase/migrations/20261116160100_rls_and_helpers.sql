-- M10.2A — tenant authorization, grants and RLS.
--
-- Access is derived from auth.uid() and an active membership. The browser's
-- business id is never sufficient authorization. There are no policies for
-- anon, no DELETE policies and no client write policy for billing, plans,
-- subscriptions or businesses.

-- ---------------------------------------------------------------------------
-- Membership helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = p_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = p_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role in ('owner', 'admin')
  );
$$;

create or replace function public.is_business_owner(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = p_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role = 'owner'
  );
$$;

create or replace function public.owns_billing_account(p_billing_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.billing_accounts b
    where b.id = p_billing_account_id
      and b.owner_user_id = auth.uid()
      and b.status = 'active'
  );
$$;

-- Remove both the implicit PUBLIC grant and any direct hosted default grants
-- before granting the helper back only to signed-in users.
revoke all on function public.is_business_member(uuid) from public, anon, authenticated;
revoke all on function public.is_business_admin(uuid) from public, anon, authenticated;
revoke all on function public.is_business_owner(uuid) from public, anon, authenticated;
revoke all on function public.owns_billing_account(uuid) from public, anon, authenticated;

grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_admin(uuid) to authenticated;
grant execute on function public.is_business_owner(uuid) to authenticated;
grant execute on function public.owns_billing_account(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: deny by default
-- ---------------------------------------------------------------------------

alter table public.user_profiles enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.plan_versions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.entitlement_overrides enable row level security;
alter table public.businesses enable row level security;
alter table public.business_profiles enable row level security;
alter table public.business_memberships enable row level security;

-- Supabase normally auto-exposes new public tables. The project config sets
-- auto_expose_new_tables = false; these grants are deliberately narrow.
revoke all on table public.user_profiles from anon, authenticated;
revoke all on table public.billing_accounts from anon, authenticated;
revoke all on table public.plan_versions from anon, authenticated;
revoke all on table public.subscriptions from anon, authenticated;
revoke all on table public.entitlement_overrides from anon, authenticated;
revoke all on table public.businesses from anon, authenticated;
revoke all on table public.business_profiles from anon, authenticated;
revoke all on table public.business_memberships from anon, authenticated;

-- Authenticated users may maintain only their own personal profile.
grant select on public.user_profiles to authenticated;
grant insert (user_id, display_name, avatar_url, handle, locale)
  on public.user_profiles to authenticated;
grant update (display_name, avatar_url, handle, locale) on public.user_profiles to authenticated;

-- Billing/subscription data is read-only and visible only to the account owner.
grant select on public.billing_accounts to authenticated;
grant select on public.plan_versions to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.entitlement_overrides to authenticated;

-- Business data is read by members and updated only by owner/admin columns.
grant select on public.businesses to authenticated;
grant update (name, status) on public.businesses to authenticated;

grant select on public.business_profiles to authenticated;
grant update (handle, tagline, category, city, region, country_code, timezone, currency, support_email, support_phone_masked, hours, days)
  on public.business_profiles to authenticated;

grant select on public.business_memberships to authenticated;
grant insert (business_id, user_id, role, status)
  on public.business_memberships to authenticated;
grant update (role, status) on public.business_memberships to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------

-- Personal profile: only the authenticated user's own row.
drop policy if exists user_profiles_select_own on public.user_profiles;
create policy user_profiles_select_own
  on public.user_profiles
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists user_profiles_insert_own on public.user_profiles;
create policy user_profiles_insert_own
  on public.user_profiles
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists user_profiles_update_own on public.user_profiles;
create policy user_profiles_update_own
  on public.user_profiles
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Billing account: owner read only.
drop policy if exists billing_accounts_select_owner on public.billing_accounts;
create policy billing_accounts_select_owner
  on public.billing_accounts
  for select
  to authenticated
  using (owner_user_id = (select auth.uid()));

-- Plan catalogue is readable to signed-in users; writes are server/admin only.
drop policy if exists plan_versions_select_authenticated on public.plan_versions;
create policy plan_versions_select_authenticated
  on public.plan_versions
  for select
  to authenticated
  using (true);

-- Subscriptions and overrides: owner read only.
drop policy if exists subscriptions_select_owner on public.subscriptions;
create policy subscriptions_select_owner
  on public.subscriptions
  for select
  to authenticated
  using (public.owns_billing_account(billing_account_id));

drop policy if exists entitlement_overrides_select_owner on public.entitlement_overrides;
create policy entitlement_overrides_select_owner
  on public.entitlement_overrides
  for select
  to authenticated
  using (public.owns_billing_account(billing_account_id));

-- Businesses: members read; owner/admin may edit non-tenant fields.
drop policy if exists businesses_select_member on public.businesses;
create policy businesses_select_member
  on public.businesses
  for select
  to authenticated
  using (public.is_business_member(id));

drop policy if exists businesses_update_admin on public.businesses;
create policy businesses_update_admin
  on public.businesses
  for update
  to authenticated
  using (public.is_business_admin(id))
  with check (public.is_business_admin(id));

-- Business profiles: members read; owner/admin may edit.
drop policy if exists business_profiles_select_member on public.business_profiles;
create policy business_profiles_select_member
  on public.business_profiles
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists business_profiles_update_admin on public.business_profiles;
create policy business_profiles_update_admin
  on public.business_profiles
  for update
  to authenticated
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

-- Memberships: active members can list the team. Owner/admin can add members,
-- but an admin can neither create nor edit an owner row. There is deliberately
-- no DELETE policy or grant; removal is a controlled server operation that sets
-- status = suspended and protects the last owner.
drop policy if exists business_memberships_select_member on public.business_memberships;
create policy business_memberships_select_member
  on public.business_memberships
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists business_memberships_insert_admin on public.business_memberships;
create policy business_memberships_insert_admin
  on public.business_memberships
  for insert
  to authenticated
  with check (
    public.is_business_owner(business_id)
    or (public.is_business_admin(business_id) and role <> 'owner')
  );

drop policy if exists business_memberships_update_admin on public.business_memberships;
create policy business_memberships_update_admin
  on public.business_memberships
  for update
  to authenticated
  using (
    public.is_business_owner(business_id)
    or (public.is_business_admin(business_id) and role <> 'owner')
  )
  with check (
    public.is_business_owner(business_id)
    or (public.is_business_admin(business_id) and role <> 'owner')
  );

-- No anon policies. No authenticated INSERT/UPDATE/DELETE policies on billing,
-- plans, subscriptions, overrides or businesses were created intentionally.
