-- M10.2C.1 — secure business creation and ownership.
--
-- The committed tenancy migrations give the client roles no INSERT grant and no
-- INSERT policy on public.businesses or public.billing_accounts, and the only
-- membership INSERT policy requires the caller to already own or admin the
-- business. That is correct, but it means a brand-new business cannot be
-- created by the browser at all — which is exactly the point.
--
-- This migration adds one narrow, atomic SECURITY DEFINER operation:
--
--   public.create_business(name, category, description)
--
-- It takes no owner id. The owner is always auth.uid(), so a caller cannot
-- claim another user's business or hand ownership to somebody else. It creates
-- the personal billing account (when missing), the business, its profile and the
-- owner membership in one transaction, and it enforces the plan's owned-business
-- limit inside that transaction before inserting anything.
--
-- Still no client INSERT grant, no client INSERT policy and no service-role
-- shortcut: the browser always calls this function through its own JWT.

-- ---------------------------------------------------------------------------
-- 1. Invariants that hold even if the functions are bypassed
-- ---------------------------------------------------------------------------

-- Every user has one personal billing account.
create unique index if not exists billing_accounts_one_active_per_owner_idx
  on public.billing_accounts (owner_user_id)
  where status = 'active';

-- Two businesses under the same billing account may not share a name. This is
-- the duplicate-creation guard: a retried or double-submitted request for the
-- same business name cannot produce a second row.
create unique index if not exists businesses_billing_account_name_lower_key
  on public.businesses (billing_account_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- 2. Plan entitlement resolution
-- ---------------------------------------------------------------------------

-- Internal resolver. Deliberately granted to nobody: it takes an arbitrary
-- billing-account id, so only the two SECURITY DEFINER entry points below (which
-- run as the migration owner) may call it.
--
-- The limit is data, not a hard-coded user check: the account's open
-- subscription is joined to its plan version and `entitlements ->> 'businessLimit'`
-- is used. No plan row means the Free default of one owned business, which is
-- the rule this milestone must enforce. No paid tier or override is invented
-- here; an empty entitlement simply means Free.
create or replace function public.business_limit_for_billing_account(
  p_billing_account_id uuid
)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer;
begin
  if p_billing_account_id is null then
    return 1;
  end if;

  select nullif(pv.entitlements ->> 'businessLimit', '')::integer
    into v_limit
  from public.subscriptions s
  join public.plan_versions pv on pv.id = s.plan_version_id
  where s.billing_account_id = p_billing_account_id
    and s.status in ('trialing', 'active', 'past_due', 'paused')
    and pv.is_active
    and pv.effective_from <= now()
    and (pv.effective_to is null or pv.effective_to > now())
  order by s.created_at desc
  limit 1;

  if v_limit is null or v_limit < 1 then
    return 1;
  end if;

  return v_limit;
exception
  when invalid_text_representation then
    -- A malformed entitlement must not lock a user out of their own account;
    -- it falls back to the Free rule instead of granting more.
    return 1;
end;
$$;

comment on function public.business_limit_for_billing_account(uuid) is
  'Owned-business limit from the active plan version, falling back to the Free limit of 1. Internal: not callable by client roles.';

revoke all on function public.business_limit_for_billing_account(uuid)
  from public, anon, authenticated;

-- Caller-scoped limit for the UI. It derives the account from auth.uid(), so a
-- client can never ask about somebody else's account.
create or replace function public.business_account_limit()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_billing_account_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select b.id
    into v_billing_account_id
  from public.billing_accounts b
  where b.owner_user_id = v_user_id
    and b.status = 'active'
  order by b.created_at
  limit 1;

  return public.business_limit_for_billing_account(v_billing_account_id);
end;
$$;

comment on function public.business_account_limit() is
  'The signed-in user''s owned-business limit. Derived from auth.uid().';

revoke all on function public.business_account_limit() from public, anon, authenticated;
grant execute on function public.business_account_limit() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Creation
-- ---------------------------------------------------------------------------

create or replace function public.create_business(
  p_name text,
  p_category text default 'General',
  p_description text default ''
)
returns table (
  id uuid,
  name text,
  handle text,
  category text,
  description text,
  role text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
  v_category text;
  v_description text;
  v_billing_account_id uuid;
  v_limit integer;
  v_owned integer;
  v_business_id uuid;
  v_created_at timestamptz;
  v_base text;
  v_handle text;
  v_attempt integer;
begin
  -- The identity check happens before anything else. There is no owner
  -- parameter to validate: ownership is always the verified caller.
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  -- Normalisation mirrors the client validation, so the stored value is the
  -- value the form showed. The column checks remain the final authority.
  v_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_business_name' using errcode = '22023';
  end if;

  v_category := btrim(regexp_replace(coalesce(p_category, ''), '\s+', ' ', 'g'));
  if v_category = '' then
    v_category := 'General';
  end if;
  if char_length(v_category) > 120 then
    raise exception 'invalid_business_category' using errcode = '22023';
  end if;

  v_description := btrim(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g'));
  if char_length(v_description) > 280 then
    raise exception 'invalid_business_description' using errcode = '22023';
  end if;

  -- Concurrent requests from the same user are serialised for the rest of this
  -- transaction. Without this, two simultaneous submissions could both read
  -- "0 owned" and both insert, exceeding the plan limit. The lock is keyed on
  -- the verified user id and released automatically at commit/rollback.
  perform pg_advisory_xact_lock(
    hashtextextended('bizconnect:create_business:' || v_user_id::text, 0)
  );

  select b.id
    into v_billing_account_id
  from public.billing_accounts b
  where b.owner_user_id = v_user_id
    and b.status = 'active'
  order by b.created_at
  limit 1;

  if v_billing_account_id is null then
    insert into public.billing_accounts (owner_user_id)
    values (v_user_id)
    returning billing_accounts.id into v_billing_account_id;
  end if;

  -- Limit enforcement inside the transaction, before any row is written.
  v_limit := public.business_limit_for_billing_account(v_billing_account_id);

  select count(*)::integer
    into v_owned
  from public.business_memberships m
  where m.user_id = v_user_id
    and m.role = 'owner'
    and m.status = 'active';

  if v_owned >= v_limit then
    raise exception 'business_limit_reached' using errcode = 'P0001';
  end if;

  -- A duplicate name under the same billing account violates
  -- businesses_billing_account_name_lower_key and raises 23505, which the API
  -- reports as "that name is already used".
  insert into public.businesses (billing_account_id, name)
  values (v_billing_account_id, v_name)
  returning businesses.id, businesses.created_at into v_business_id, v_created_at;

  -- Derive a URL-safe handle from the name; business_profiles requires one and
  -- enforces uniqueness case-insensitively.
  v_base := lower(v_name);
  v_base := regexp_replace(v_base, '[^a-z0-9._-]+', '-', 'g');
  v_base := regexp_replace(v_base, '[-.]{2,}', '-', 'g');
  v_base := btrim(v_base, '-.');
  if v_base !~ '^[a-z0-9]' then
    v_base := 'biz-' || v_base;
  end if;
  if char_length(v_base) < 2 then
    v_base := 'business';
  end if;
  v_base := left(v_base, 40);

  for v_attempt in 1..50 loop
    if v_attempt = 1 then
      v_handle := v_base;
    else
      v_handle := left(btrim(v_base, '-'), 36) || '-' || v_attempt::text;
    end if;

    begin
      insert into public.business_profiles (business_id, handle, tagline, category)
      values (v_business_id, v_handle, v_description, v_category);
      exit;
    exception
      when unique_violation then
        if v_attempt = 50 then
          raise exception 'business_handle_unavailable' using errcode = 'P0001';
        end if;
    end;
  end loop;

  -- Exactly one active owner per business is enforced by the committed partial
  -- unique index; this row is the only ownership grant the caller can obtain.
  insert into public.business_memberships (business_id, user_id, role, status)
  values (v_business_id, v_user_id, 'owner', 'active');

  return query
    select b.id,
           b.name,
           bp.handle,
           bp.category,
           bp.tagline,
           'owner'::text,
           v_created_at
    from public.businesses b
    join public.business_profiles bp on bp.business_id = b.id
    where b.id = v_business_id;
end;
$$;

comment on function public.create_business(text, text, text) is
  'Atomically creates a business, its profile, its personal billing account and the owner membership for auth.uid(). Enforces the plan owned-business limit.';

revoke all on function public.create_business(text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_business(text, text, text) to authenticated;
