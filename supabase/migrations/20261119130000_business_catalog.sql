-- M10.2C.2 — business data foundation: editable business profile and a
-- business-scoped product/service catalogue.
--
-- Two things are added here:
--
--   1. public.update_business_profile(...)  — one atomic update of the business
--      name and the already-existing profile columns (tagline, category, city,
--      region, country_code, currency). No new column is invented and no client
--      grant is widened: the function is SECURITY INVOKER, so the committed
--      `businesses_update_admin` / `business_profiles_update_admin` RLS policies
--      and the existing column grants remain the enforcement point. The explicit
--      is_business_admin() precheck exists only to raise a precise refusal code.
--
--   2. public.business_products — a real table for products and services, with a
--      strict business-scoped RLS policy, plus two validated mutation functions.
--      Client roles get SELECT and nothing else on the table: every write goes
--      through a function that re-checks membership from auth.uid().
--
-- Money is stored as an integer count of minor units (paise, cents) in a bigint
-- column. There is no numeric/float money column and no arithmetic is done on a
-- fractional value anywhere in this milestone.

-- ---------------------------------------------------------------------------
-- 1. Catalogue item type
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'business_item_type'
  ) then
    create type public.business_item_type as enum ('product', 'service');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Products and services
-- ---------------------------------------------------------------------------

create table if not exists public.business_products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 500),
  item_type public.business_item_type not null default 'product',
  -- Authoritative money representation: whole minor units (INR paise, USD
  -- cents). 100000000000 minor units is 1,000,000,000.00 in the item currency.
  price_minor_units bigint not null default 0
    check (price_minor_units >= 0 and price_minor_units <= 100000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  is_available boolean not null default true,
  -- Archiving is reversible at the database level but is not a delete: the row
  -- and its history stay. There is no DELETE policy or grant on this table.
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Two catalogue items in one business may not share a name, which is what
-- stops a double-submitted form from creating two identical rows. This is a
-- unique index rather than a table constraint because PostgreSQL only accepts
-- plain column names in UNIQUE constraints, not the lower(btrim(name))
-- expression the case-insensitive rule needs. A duplicate still raises 23505.
create unique index if not exists business_products_business_name_lower_key
  on public.business_products (business_id, lower(btrim(name)));

create index if not exists business_products_business_created_idx
  on public.business_products (business_id, created_at desc);

comment on table public.business_products is
  'Business-scoped products and services. Prices are integer minor units; the currency is an ISO 4217 code.';

comment on column public.business_products.price_minor_units is
  'Integer minor units (e.g. paise). Never a floating-point amount.';

drop trigger if exists business_products_set_updated_at on public.business_products;
create trigger business_products_set_updated_at
  before update on public.business_products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. RLS and grants: read for members, all writes through validated functions
-- ---------------------------------------------------------------------------

alter table public.business_products enable row level security;

revoke all on table public.business_products from anon, authenticated;

-- Members may read the catalogue; no client INSERT/UPDATE/DELETE grant exists,
-- so PostgREST cannot write this table directly with a browser JWT even if a
-- policy were later widened by mistake.
grant select on public.business_products to authenticated;

drop policy if exists business_products_select_member on public.business_products;
create policy business_products_select_member
  on public.business_products
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- The mutation functions run as the caller, so they also need the table
-- privileges the policy alone cannot supply. These are the narrowest grants the
-- functions require; note that `business_id` is not updatable, so an item can
-- never be moved to another business.
grant insert (business_id, name, description, item_type, price_minor_units, currency, is_available)
  on public.business_products to authenticated;
grant update (name, description, item_type, price_minor_units, currency, is_available, archived_at)
  on public.business_products to authenticated;

drop policy if exists business_products_insert_admin on public.business_products;
create policy business_products_insert_admin
  on public.business_products
  for insert
  to authenticated
  with check (public.is_business_admin(business_id));

drop policy if exists business_products_update_admin on public.business_products;
create policy business_products_update_admin
  on public.business_products
  for update
  to authenticated
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

-- Deliberately no DELETE policy and no DELETE grant: archiving is a status
-- change, not a destructive operation, and a member cannot erase business data.

-- ---------------------------------------------------------------------------
-- 4. Business profile update
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER on purpose: the caller's own JWT runs the two UPDATEs, so the
-- committed RLS policies decide whether they affect a row. The function adds
-- normalisation, field validation and a precise refusal code, and because it is
-- one statement the name change and the profile change commit together.
create or replace function public.update_business_profile(
  p_business_id uuid,
  p_name text,
  p_category text,
  p_description text default '',
  p_city text default '',
  p_region text default '',
  p_country_code text default 'IN',
  p_currency text default 'INR'
)
returns table (
  business_id uuid,
  name text,
  handle text,
  category text,
  description text,
  city text,
  region text,
  country_code text,
  currency text,
  role text,
  status text,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
  v_category text;
  v_description text;
  v_city text;
  v_region text;
  v_country_code text;
  v_currency text;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_business_id is null then
    raise exception 'invalid_business' using errcode = '22023';
  end if;

  -- Precise refusal for a viewer or a non-member. RLS would silently update zero
  -- rows; the API needs to tell the difference between "not allowed" and "not
  -- found", so the role is checked explicitly as well.
  if not public.is_business_admin(p_business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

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

  v_city := btrim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g'));
  if char_length(v_city) > 120 then
    raise exception 'invalid_business_city' using errcode = '22023';
  end if;

  v_region := btrim(regexp_replace(coalesce(p_region, ''), '\s+', ' ', 'g'));
  if char_length(v_region) > 120 then
    raise exception 'invalid_business_region' using errcode = '22023';
  end if;

  v_country_code := upper(btrim(coalesce(p_country_code, 'IN')));
  if v_country_code !~ '^[A-Z]{2}$' then
    raise exception 'invalid_business_country' using errcode = '22023';
  end if;

  v_currency := upper(btrim(coalesce(p_currency, 'INR')));
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_business_currency' using errcode = '22023';
  end if;

  -- A duplicate name inside one billing account violates
  -- businesses_billing_account_name_lower_key and raises 23505, which the API
  -- reports as "that name is already used".
  update public.businesses b
  set name = v_name
  where b.id = p_business_id;

  if not found then
    raise exception 'business_not_found' using errcode = 'P0002';
  end if;

  update public.business_profiles bp
  set tagline = v_description,
      category = v_category,
      city = v_city,
      region = v_region,
      country_code = v_country_code,
      currency = v_currency
  where bp.business_id = p_business_id;

  if not found then
    raise exception 'business_profile_missing' using errcode = 'P0001';
  end if;

  return query
    select b.id,
           b.name,
           bp.handle,
           bp.category,
           bp.tagline,
           bp.city,
           bp.region,
           bp.country_code,
           bp.currency,
           m.role::text,
           b.status::text,
           b.created_at
    from public.businesses b
    join public.business_profiles bp on bp.business_id = b.id
    join public.business_memberships m
      on m.business_id = b.id
     and m.user_id = v_user_id
     and m.status = 'active'
    where b.id = p_business_id;
end;
$$;

comment on function public.update_business_profile(uuid, text, text, text, text, text, text, text) is
  'Atomically updates the business name and its profile fields for an owner/admin. RLS remains the authority.';

revoke all on function public.update_business_profile(uuid, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_business_profile(uuid, text, text, text, text, text, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Product/service creation
-- ---------------------------------------------------------------------------

create or replace function public.create_business_product(
  p_business_id uuid,
  p_name text,
  p_description text default '',
  p_item_type text default 'product',
  p_price_minor_units bigint default 0,
  p_currency text default '',
  p_is_available boolean default true
)
returns setof public.business_products
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
  v_description text;
  v_item_type text;
  v_price bigint;
  v_currency text;
  v_product public.business_products;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_business_id is null then
    raise exception 'invalid_business' using errcode = '22023';
  end if;

  if not public.is_business_admin(p_business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_item_name' using errcode = '22023';
  end if;

  v_description := btrim(coalesce(p_description, ''));
  if char_length(v_description) > 500 then
    raise exception 'invalid_item_description' using errcode = '22023';
  end if;

  v_item_type := lower(btrim(coalesce(p_item_type, 'product')));
  if v_item_type not in ('product', 'service') then
    raise exception 'invalid_item_type' using errcode = '22023';
  end if;

  v_price := coalesce(p_price_minor_units, 0);
  if v_price < 0 or v_price > 100000000000 then
    raise exception 'invalid_item_price' using errcode = '22023';
  end if;

  v_currency := upper(btrim(coalesce(p_currency, '')));
  if v_currency = '' then
    select bp.currency into v_currency
    from public.business_profiles bp
    where bp.business_id = p_business_id;
  end if;
  if v_currency is null or v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_item_currency' using errcode = '22023';
  end if;

  insert into public.business_products (
    business_id, name, description, item_type, price_minor_units, currency, is_available
  ) values (
    p_business_id, v_name, v_description,
    v_item_type::public.business_item_type,
    v_price, v_currency, coalesce(p_is_available, true)
  )
  returning * into v_product;

  return next v_product;
end;
$$;

comment on function public.create_business_product(uuid, text, text, text, bigint, text, boolean) is
  'Creates a product or service for a business the caller owns or administers. Money is integer minor units.';

revoke all on function public.create_business_product(uuid, text, text, text, bigint, text, boolean)
  from public, anon, authenticated;
grant execute on function public.create_business_product(uuid, text, text, text, bigint, text, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Product/service update and archiving
-- ---------------------------------------------------------------------------

create or replace function public.update_business_product(
  p_business_id uuid,
  p_product_id uuid,
  p_name text,
  p_description text default '',
  p_item_type text default 'product',
  p_price_minor_units bigint default 0,
  p_currency text default '',
  p_is_available boolean default true,
  p_archived boolean default false
)
returns setof public.business_products
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
  v_description text;
  v_item_type text;
  v_price bigint;
  v_currency text;
  v_product public.business_products;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_business_id is null or p_product_id is null then
    raise exception 'invalid_item' using errcode = '22023';
  end if;

  if not public.is_business_admin(p_business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_item_name' using errcode = '22023';
  end if;

  v_description := btrim(coalesce(p_description, ''));
  if char_length(v_description) > 500 then
    raise exception 'invalid_item_description' using errcode = '22023';
  end if;

  v_item_type := lower(btrim(coalesce(p_item_type, 'product')));
  if v_item_type not in ('product', 'service') then
    raise exception 'invalid_item_type' using errcode = '22023';
  end if;

  v_price := coalesce(p_price_minor_units, 0);
  if v_price < 0 or v_price > 100000000000 then
    raise exception 'invalid_item_price' using errcode = '22023';
  end if;

  v_currency := upper(btrim(coalesce(p_currency, '')));
  if v_currency = '' then
    select p.currency into v_currency
    from public.business_products p
    where p.id = p_product_id and p.business_id = p_business_id;
  end if;
  if v_currency is null or v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_item_currency' using errcode = '22023';
  end if;

  -- The business id is part of the predicate as well as the RLS policy: an item
  -- can only be touched through its own business.
  update public.business_products p
  set name = v_name,
      description = v_description,
      item_type = v_item_type::public.business_item_type,
      price_minor_units = v_price,
      currency = v_currency,
      is_available = coalesce(p_is_available, true),
      archived_at = case
        when coalesce(p_archived, false) then coalesce(p.archived_at, now())
        else null
      end
  where p.id = p_product_id
    and p.business_id = p_business_id
  returning * into v_product;

  if not found then
    raise exception 'business_item_not_found' using errcode = 'P0002';
  end if;

  return next v_product;
end;
$$;

comment on function public.update_business_product(uuid, uuid, text, text, text, bigint, text, boolean, boolean) is
  'Updates or archives a product/service inside its own business. A missing or foreign item raises business_item_not_found.';

revoke all on function public.update_business_product(uuid, uuid, text, text, text, bigint, text, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.update_business_product(uuid, uuid, text, text, text, bigint, text, boolean, boolean)
  to authenticated;
