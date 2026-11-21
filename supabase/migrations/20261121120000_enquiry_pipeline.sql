-- M10.4 — persistent business enquiries, lead pipeline and activity log.
--
-- The audit in this milestone's brief showed the whole enquiry → response →
-- lead → history loop lived only in browser localStorage
-- (src/lib/workspace, key bizconnect.workspace.v1). Nothing in the database
-- could hold an enquiry, so an owner's inbox was not real business data and a
-- customer had no durable place to ask a question. This migration adds that
-- foundation, and it is the only new schema this milestone needs.
--
-- Five business-scoped tables:
--
--   business_customers  — one customer identity per business, keyed on the
--                         contact email, so the same person asking twice does
--                         not create two records.
--   enquiries           — the enquiry itself: subject, status, source, plus
--                         optional customer and catalogue-item references.
--   enquiry_messages    — the conversation history. Append-only: no UPDATE
--                         grant and no UPDATE policy, so a recorded reply can
--                         never be rewritten after the fact.
--   leads               — one lead per enquiry (unique enquiry_id), with its
--                         own pipeline status and an integer money value. A
--                         lead opens at "new" when the business first replies
--                         and reaches "converted" only when an enquiry is
--                         explicitly converted; a reply never converts.
--   enquiry_activity    — the audit trail every mutation in this file writes.
--
-- Statuses are the four the milestone requires — new, in_progress, converted,
-- closed — as one shared enum, because an enquiry and its lead move through the
-- same lifecycle and a second, slightly different ladder is exactly the kind of
-- drift this schema has avoided so far.
--
-- Enforcement model, deliberately the same as the committed catalogue
-- migration (20261119130000):
--
--   * Reads use RLS for members. Nothing here is readable by anon.
--   * Business writes are SECURITY INVOKER functions, so the caller's own JWT
--     runs the statement and the committed RLS policies plus column-level
--     grants decide whether it affects a row. The explicit membership precheck
--     exists only to raise a precise refusal code.
--   * The ONE exception is submit_enquiry(): a customer submitting an enquiry
--     has no session, and giving anon an INSERT policy on enquiries or
--     business_customers would expose the tenant's primary keys, statuses and
--     every other customer's rows to the public. So this single function is
--     SECURITY DEFINER, granted to anon/authenticated, pins search_path to ''
--     and schema-qualifies every reference. It writes exactly the four rows of
--     one new enquiry and returns only { enquiry_id, status } — no business
--     data in either direction, and no table-level anon write exists anywhere.
--   * There are no DELETE policies or grants on any of these tables: history
--     stays, which is also what "maintain an activity record" means.
--
-- Money is an integer count of minor units in a bigint column, as everywhere
-- else in this project. No fractional arithmetic happens here.
--
-- "Recorded, not sent": reply_to_enquiry writes an internal message row with
-- recorded_internally = true. No external platform is connected by this
-- migration and none can be reached through it.

-- ---------------------------------------------------------------------------
-- 1. Pipeline status
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'pipeline_status'
  ) then
    create type public.pipeline_status as enum ('new', 'in_progress', 'converted', 'closed');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Staff helper: an active member who may act on an enquiry
-- ---------------------------------------------------------------------------

-- membership_role is (owner, admin, agent, viewer). A viewer reads the
-- pipeline; every other active role is allowed to respond and move a status,
-- which is what "authorised business members" means for this milestone.
create or replace function public.is_business_staff(p_business_id uuid)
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
      and m.role in ('owner', 'admin', 'agent')
  );
$$;

revoke all on function public.is_business_staff(uuid) from public, anon, authenticated;
grant execute on function public.is_business_staff(uuid) to authenticated;

comment on function public.is_business_staff(uuid) is
  'True when the caller is an active owner, admin or agent of the business.';

-- The lifecycle is directional, and "converted" must never be a side effect of
-- pressing reply. Both mutators consult this one rule set.
create or replace function public.pipeline_transition_is_allowed(
  p_from public.pipeline_status,
  p_to public.pipeline_status
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then false
    when p_from = 'new' then p_to in ('in_progress', 'converted', 'closed')
    when p_from = 'in_progress' then p_to in ('converted', 'closed')
    when p_from = 'closed' then p_to = 'in_progress'
    else false
  end;
$$;

revoke all on function public.pipeline_transition_is_allowed(public.pipeline_status, public.pipeline_status)
  from public, anon, authenticated;
grant execute on function public.pipeline_transition_is_allowed(public.pipeline_status, public.pipeline_status)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Customers
-- ---------------------------------------------------------------------------

create table if not exists public.business_customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  -- The identity key. PII is kept minimal on purpose: enough to answer a
  -- customer and recognise them next time, nothing more.
  contact_email text not null check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone text not null default '' check (contact_phone ~ '^$|^[+0-9 ()\-.]{6,20}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One record per person per business: a repeated enquiry reuses this row
-- instead of duplicating the customer.
create unique index if not exists business_customers_business_email_key
  on public.business_customers (business_id, lower(contact_email));

-- submit_enquiry() looks a customer up by email before it knows the business
-- row's primary key.
create index if not exists business_customers_contact_email_lower_idx
  on public.business_customers (lower(contact_email));

create index if not exists business_customers_business_created_idx
  on public.business_customers (business_id, created_at desc);

comment on table public.business_customers is
  'One customer identity per business, keyed on the lower-cased contact email.';

drop trigger if exists business_customers_set_updated_at on public.business_customers;
create trigger business_customers_set_updated_at
  before update on public.business_customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Enquiries
-- ---------------------------------------------------------------------------

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.business_customers (id) on delete restrict,
  -- An enquiry may reference a catalogue item; if that item is removed the
  -- enquiry and its history stay.
  product_id uuid references public.business_products (id) on delete set null,
  subject text not null check (char_length(btrim(subject)) between 2 and 140),
  status public.pipeline_status not null default 'new',
  source text not null default 'public_form'
    check (source in ('public_form', 'marketplace', 'catalogue', 'business_page')),
  -- Set once, by the first recorded business reply. Never set by conversion.
  first_response_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enquiries_status_timestamps_check check (
    (status = 'closed' and closed_at is not null)
    or (status <> 'closed' and closed_at is null)
  )
);

create index if not exists enquiries_business_status_created_idx
  on public.enquiries (business_id, status, created_at desc);

create index if not exists enquiries_business_created_idx
  on public.enquiries (business_id, created_at desc);

create index if not exists enquiries_customer_idx
  on public.enquiries (customer_id);

create index if not exists enquiries_product_idx
  on public.enquiries (product_id);

comment on column public.enquiries.status is
  'new | in_progress | converted | closed. Changed only through update_enquiry_status().';

comment on column public.enquiries.first_response_at is
  'When the business first replied. Conversion does not touch this.';

drop trigger if exists enquiries_set_updated_at on public.enquiries;
create trigger enquiries_set_updated_at
  before update on public.enquiries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Conversation history (append-only)
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_messages (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  -- Denormalised so RLS is a single business check, as in the rest of this
  -- schema. The insert functions always copy it from the parent enquiry.
  business_id uuid not null references public.businesses (id) on delete cascade,
  author_kind text not null check (author_kind in ('customer', 'business')),
  -- Null for a public submission: there is no BizConnect account behind it.
  author_user_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  -- Honest marker: a business reply is recorded inside BizConnect. No external
  -- channel is connected, so nothing leaves the platform.
  recorded_internally boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists enquiry_messages_enquiry_created_idx
  on public.enquiry_messages (enquiry_id, created_at);

create index if not exists enquiry_messages_business_created_idx
  on public.enquiry_messages (business_id, created_at desc);

comment on column public.enquiry_messages.recorded_internally is
  'Always true for a business reply: the message is stored in BizConnect and is not delivered to any external platform.';

-- ---------------------------------------------------------------------------
-- 6. Leads
-- ---------------------------------------------------------------------------

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- One lead per enquiry, so a repeated conversion updates instead of
  -- stacking duplicate pipeline rows.
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  customer_id uuid not null references public.business_customers (id) on delete restrict,
  product_id uuid references public.business_products (id) on delete set null,
  status public.pipeline_status not null default 'new',
  -- Authoritative money representation: whole minor units (paise, cents).
  value_minor_units bigint not null default 0
    check (value_minor_units >= 0 and value_minor_units <= 100000000000),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  -- The member responsible, resolved from business_memberships so it is
  -- always a real, current team row.
  owner_membership_id uuid references public.business_memberships (id) on delete set null,
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leads_enquiry_unique unique (enquiry_id),
  constraint leads_converted_timestamp_check check (
    (status = 'converted' and converted_at is not null)
    or (status <> 'converted' and converted_at is null)
  )
);

create index if not exists leads_business_status_updated_idx
  on public.leads (business_id, status, updated_at desc);

create index if not exists leads_customer_idx
  on public.leads (customer_id);

comment on column public.leads.value_minor_units is
  'Integer minor units (e.g. paise). Never a floating-point amount.';

drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Activity log
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_activity (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- Null for a public submission: no account performed it.
  actor_user_id uuid references auth.users (id) on delete set null,
  kind text not null check (
    kind in (
      'enquiry_received',
      'reply_recorded',
      'enquiry_status_changed',
      'lead_created',
      'lead_status_changed'
    )
  ),
  subject_type text not null check (subject_type in ('enquiry', 'message', 'lead', 'customer')),
  subject_id uuid not null,
  -- Human-readable, bounded, and contains no secrets or tokens.
  detail text not null default '' check (char_length(detail) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists enquiry_activity_business_created_idx
  on public.enquiry_activity (business_id, created_at desc);

create index if not exists enquiry_activity_subject_idx
  on public.enquiry_activity (subject_type, subject_id, created_at desc);

comment on table public.enquiry_activity is
  'Append-only history of enquiry, reply, status and lead changes for one business.';

-- ---------------------------------------------------------------------------
-- 8. RLS, revokes and grants
-- ---------------------------------------------------------------------------

alter table public.business_customers enable row level security;
alter table public.enquiries enable row level security;
alter table public.enquiry_messages enable row level security;
alter table public.leads enable row level security;
alter table public.enquiry_activity enable row level security;

-- Nothing is exposed by default. The config sets auto_expose_new_tables =
-- false, and these revokes make the intent explicit anyway.
revoke all on table public.business_customers from anon, authenticated;
revoke all on table public.enquiries from anon, authenticated;
revoke all on table public.enquiry_messages from anon, authenticated;
revoke all on table public.leads from anon, authenticated;
revoke all on table public.enquiry_activity from anon, authenticated;

-- Members read the pipeline. anon gets no table at all — a public enquiry
-- travels only through submit_enquiry().
grant select on public.business_customers to authenticated;
grant select on public.enquiries to authenticated;
grant select on public.enquiry_messages to authenticated;
grant select on public.leads to authenticated;
grant select on public.enquiry_activity to authenticated;

-- Narrowest write set the functions need. Note what is absent: no INSERT on
-- enquiries or business_customers (only the definer RPC creates those), no
-- UPDATE on enquiry_messages or enquiry_activity (history is append-only), no
-- DELETE anywhere, and business_id / tenancy columns are never updatable.
grant update (status, first_response_at, closed_at)
  on public.enquiries to authenticated;

grant insert (id, enquiry_id, business_id, author_kind, author_user_id, body, recorded_internally)
  on public.enquiry_messages to authenticated;

grant insert (id, business_id, enquiry_id, customer_id, product_id, status, value_minor_units, currency, owner_membership_id, converted_at)
  on public.leads to authenticated;
grant update (status, converted_at)
  on public.leads to authenticated;

grant insert (id, business_id, actor_user_id, kind, subject_type, subject_id, detail)
  on public.enquiry_activity to authenticated;

drop policy if exists business_customers_select_member on public.business_customers;
create policy business_customers_select_member
  on public.business_customers
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists enquiries_select_member on public.enquiries;
create policy enquiries_select_member
  on public.enquiries
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists enquiries_update_staff on public.enquiries;
create policy enquiries_update_staff
  on public.enquiries
  for update
  to authenticated
  using (public.is_business_staff(business_id))
  with check (public.is_business_staff(business_id));

drop policy if exists enquiry_messages_select_member on public.enquiry_messages;
create policy enquiry_messages_select_member
  on public.enquiry_messages
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists enquiry_messages_insert_staff on public.enquiry_messages;
create policy enquiry_messages_insert_staff
  on public.enquiry_messages
  for insert
  to authenticated
  with check (public.is_business_staff(business_id));

drop policy if exists leads_select_member on public.leads;
create policy leads_select_member
  on public.leads
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists leads_insert_staff on public.leads;
create policy leads_insert_staff
  on public.leads
  for insert
  to authenticated
  with check (public.is_business_staff(business_id));

drop policy if exists leads_update_staff on public.leads;
create policy leads_update_staff
  on public.leads
  for update
  to authenticated
  using (public.is_business_staff(business_id))
  with check (public.is_business_staff(business_id));

drop policy if exists enquiry_activity_select_member on public.enquiry_activity;
create policy enquiry_activity_select_member
  on public.enquiry_activity
  for select
  to authenticated
  using (public.is_business_member(business_id));

drop policy if exists enquiry_activity_insert_staff on public.enquiry_activity;
create policy enquiry_activity_insert_staff
  on public.enquiry_activity
  for insert
  to authenticated
  with check (public.is_business_staff(business_id));

-- ---------------------------------------------------------------------------
-- 9. Public enquiry submission
-- ---------------------------------------------------------------------------

-- Why this one function is SECURITY DEFINER: an anonymous customer must be
-- able to ask a question, and the alternative — INSERT policies for anon on
-- enquiries/business_customers/enquiry_messages — would put tenant-owned rows,
-- ids and (through returning/select) the rest of the business's data behind a
-- browser key. Instead this function does the validation, the business and
-- product lookup, the customer dedupe, the rate limiting and the four inserts
-- itself, and hands back only the enquiry id and its status.
create or replace function public.submit_enquiry(
  p_business_handle text,
  p_subject text,
  p_message text,
  p_contact_name text default '',
  p_contact_email text default '',
  p_contact_phone text default '',
  p_product_id uuid default null,
  p_source text default 'public_form'
)
returns table (
  enquiry_id uuid,
  status text
)
language plpgsql
security definer
-- Pinned: the caller cannot steer this function towards another schema with a
-- crafted search_path, so every relation below is written fully qualified.
set search_path = ''
as $$
declare
  v_business public.businesses;
  v_profile public.business_profiles;
  v_customer public.business_customers;
  v_enquiry public.enquiries;
  v_message public.enquiry_messages;
  v_handle text;
  v_subject text;
  v_message_text text;
  v_name text;
  v_email text;
  v_phone text;
  v_source text;
  v_recent_count int;
  v_duplicate_count int;
begin
  v_handle := lower(btrim(coalesce(p_business_handle, '')));
  if v_handle = '' then
    raise exception 'invalid_business_handle' using errcode = '22023';
  end if;

  select b.*
  into v_business
  from public.businesses b
  join public.business_profiles bp on bp.business_id = b.id
  where lower(bp.handle) = v_handle;

  if not found then
    raise exception 'enquiry_business_not_found' using errcode = 'P0002';
  end if;

  if v_business.status <> 'active' then
    raise exception 'enquiry_business_closed' using errcode = 'P0002';
  end if;

  v_subject := btrim(regexp_replace(coalesce(p_subject, ''), '\s+', ' ', 'g'));
  if char_length(v_subject) < 2 or char_length(v_subject) > 140 then
    raise exception 'invalid_enquiry_subject' using errcode = '22023';
  end if;

  v_message_text := btrim(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g'));
  if char_length(v_message_text) < 4 or char_length(v_message_text) > 4000 then
    raise exception 'invalid_enquiry_message' using errcode = '22023';
  end if;

  v_email := lower(btrim(coalesce(p_contact_email, '')));
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'invalid_enquiry_contact' using errcode = '22023';
  end if;

  v_name := btrim(regexp_replace(coalesce(p_contact_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) > 120 then
    raise exception 'invalid_enquiry_name' using errcode = '22023';
  end if;

  v_phone := btrim(coalesce(p_contact_phone, ''));
  if v_phone <> '' and v_phone !~ '^[+0-9 ()\-.]{6,20}$' then
    raise exception 'invalid_enquiry_phone' using errcode = '22023';
  end if;

  v_source := lower(btrim(coalesce(p_source, 'public_form')));
  if v_source not in ('public_form', 'marketplace', 'catalogue', 'business_page') then
    raise exception 'invalid_enquiry_source' using errcode = '22023';
  end if;

  -- A product reference is only ever valid inside the same business. This is
  -- checked before the lookup rather than trusted from the client.
  if p_product_id is not null then
    if not exists (
      select 1
      from public.business_products p
      where p.id = p_product_id
        and p.business_id = v_business.id
        and p.archived_at is null
    ) then
      raise exception 'enquiry_product_not_found' using errcode = 'P0002';
    end if;
  end if;

  -- Abuse protection, without an IP to trust: three enquiries from one email
  -- to one business in ten minutes is refused...
  select count(*)
  into v_recent_count
  from public.enquiries e
  join public.business_customers c on c.id = e.customer_id
  where e.business_id = v_business.id
    and lower(c.contact_email) = v_email
    and e.created_at > now() - interval '10 minutes';

  if v_recent_count >= 3 then
    raise exception 'enquiry_rate_limited' using errcode = '22023';
  end if;

  -- ...and so is a double-submitted form: the same subject from the same
  -- email to the same business inside the window is a duplicate, not a
  -- second enquiry.
  select count(*)
  into v_duplicate_count
  from public.enquiries e
  join public.business_customers c on c.id = e.customer_id
  where e.business_id = v_business.id
    and lower(c.contact_email) = v_email
    and lower(e.subject) = lower(v_subject)
    and e.created_at > now() - interval '10 minutes';

  if v_duplicate_count >= 1 then
    raise exception 'duplicate_enquiry' using errcode = '23505';
  end if;

  -- Reuse the customer record for this business and email; only create one
  -- when there is genuinely no prior enquiry from this person.
  insert into public.business_customers (business_id, display_name, contact_email, contact_phone)
  values (v_business.id, v_name, v_email, v_phone)
  on conflict (business_id, lower(contact_email))
  do update
    set display_name = case
          when char_length(btrim(excluded.display_name)) > char_length(btrim(public.business_customers.display_name))
          then excluded.display_name
          else public.business_customers.display_name
        end,
        contact_phone = case
          when excluded.contact_phone <> '' then excluded.contact_phone
          else public.business_customers.contact_phone
        end
  returning * into v_customer;

  insert into public.enquiries (business_id, customer_id, product_id, subject, source)
  values (v_business.id, v_customer.id, p_product_id, v_subject, v_source)
  returning * into v_enquiry;

  insert into public.enquiry_messages (enquiry_id, business_id, author_kind, author_user_id, body)
  values (v_enquiry.id, v_business.id, 'customer', null, v_message_text)
  returning * into v_message;

  insert into public.enquiry_activity (business_id, actor_user_id, kind, subject_type, subject_id, detail)
  values (
    v_business.id,
    null,
    'enquiry_received',
    'enquiry',
    v_enquiry.id,
    left(v_enquiry.subject, 500)
  );

  -- Only the enquiry handle and its status leave this function. The customer
  -- row, the business profile and the rest of the pipeline stay invisible.
  return query select v_enquiry.id, v_enquiry.status::text;
end;
$$;

comment on function public.submit_enquiry(text, text, text, text, text, text, uuid, text) is
  'Public enquiry entry point. Validates the handle, product reference, contact and length, applies a per-email/per-business rate window, reuses the customer record, and returns only the enquiry id and status.';

-- The hosted API grants EXECUTE by default, so revoke first.
revoke all on function public.submit_enquiry(text, text, text, text, text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.submit_enquiry(text, text, text, text, text, text, uuid, text)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Business reply
-- ---------------------------------------------------------------------------

create or replace function public.reply_to_enquiry(
  p_enquiry_id uuid,
  p_body text
)
returns setof public.enquiry_messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_enquiry public.enquiries;
  v_body text;
  v_previous text;
  v_message public.enquiry_messages;
  v_lead_id uuid;
  v_membership uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_enquiry_id is null then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;

  -- RLS hides a foreign enquiry from this select, so a non-member and a
  -- member of another business both land on not_found rather than leaking
  -- whether the id exists.
  select e.*
  into v_enquiry
  from public.enquiries e
  where e.id = p_enquiry_id;

  if not found then
    raise exception 'enquiry_not_found' using errcode = 'P0002';
  end if;

  if not public.is_business_staff(v_enquiry.business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_body := btrim(regexp_replace(coalesce(p_body, ''), '\r?\n', ' ', 'g'));
  if char_length(v_body) < 1 or char_length(v_body) > 4000 then
    raise exception 'invalid_reply_body' using errcode = '22023';
  end if;

  select m.body
  into v_previous
  from public.enquiry_messages m
  where m.enquiry_id = p_enquiry_id
    and m.author_kind = 'business'
  order by m.created_at desc, m.id desc
  limit 1;

  if v_previous is not null and lower(btrim(v_previous)) = lower(v_body) then
    raise exception 'duplicate_reply' using errcode = '23505';
  end if;

  if v_enquiry.status in ('closed', 'converted') then
    raise exception 'enquiry_not_open' using errcode = '22023';
  end if;

  insert into public.enquiry_messages (
    enquiry_id, business_id, author_kind, author_user_id, body, recorded_internally
  ) values (
    p_enquiry_id, v_enquiry.business_id, 'business', v_user_id, v_body, true
  )
  returning * into v_message;

  -- A reply makes the enquiry "in progress" — answered, not won. Conversion
  -- is a separate, explicit decision in update_enquiry_status().
  if v_enquiry.status = 'new' then
    update public.enquiries
    set status = 'in_progress',
        first_response_at = coalesce(first_response_at, now())
    where id = p_enquiry_id;
  end if;

  insert into public.enquiry_activity (
    business_id, actor_user_id, kind, subject_type, subject_id, detail
  ) values (
    v_enquiry.business_id,
    v_user_id,
    'reply_recorded',
    'message',
    v_message.id,
    left(format('Reply recorded for %s', v_enquiry.subject), 500)
  );

  -- An answered enquiry enters the lead pipeline at "new": the business has
  -- replied, it has not won the work. If no lead exists for this enquiry yet
  -- one is opened from the enquiry's own customer and catalogue references,
  -- with the money value copied from the item rather than invented.
  select l.id
  into v_lead_id
  from public.leads l
  where l.enquiry_id = p_enquiry_id;

  if not found then
    select m.id
    into v_membership
    from public.business_memberships m
    where m.business_id = v_enquiry.business_id
      and m.user_id = v_user_id
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'agent');

    insert into public.leads (
      business_id, enquiry_id, customer_id, product_id, status,
      value_minor_units, currency, owner_membership_id
    )
    select v_enquiry.business_id,
           v_enquiry.id,
           v_enquiry.customer_id,
           v_enquiry.product_id,
           'new',
           coalesce(p.price_minor_units, 0),
           coalesce(p.currency, bp.currency, 'INR'),
           v_membership
    from public.business_customers c
    join public.business_profiles bp on bp.business_id = v_enquiry.business_id
    left join public.business_products p on p.id = v_enquiry.product_id
    where c.id = v_enquiry.customer_id
    returning id into v_lead_id;

    insert into public.enquiry_activity (
      business_id, actor_user_id, kind, subject_type, subject_id, detail
    ) values (
      v_enquiry.business_id,
      v_user_id,
      'lead_created',
      'lead',
      v_lead_id,
      left(format('Lead opened from enquiry: %s', v_enquiry.subject), 500)
    );
  end if;

  return next v_message;
end;
$$;

comment on function public.reply_to_enquiry(uuid, text) is
  'Records an owner-approved internal reply on an open enquiry and moves new to in_progress. Nothing is sent to an external platform.';

revoke all on function public.reply_to_enquiry(uuid, text) from public, anon, authenticated;
grant execute on function public.reply_to_enquiry(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Enquiry status
-- ---------------------------------------------------------------------------

create or replace function public.update_enquiry_status(
  p_enquiry_id uuid,
  p_status text
)
returns setof public.enquiries
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_enquiry public.enquiries;
  v_lead public.leads;
  v_previous public.pipeline_status;
  v_next public.pipeline_status;
  v_lead_exists boolean;
  v_membership uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_enquiry_id is null then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;

  if coalesce(p_status, '') not in ('new', 'in_progress', 'converted', 'closed') then
    raise exception 'invalid_enquiry_status' using errcode = '22023';
  end if;

  v_next := p_status::public.pipeline_status;

  select e.*
  into v_enquiry
  from public.enquiries e
  where e.id = p_enquiry_id;

  if not found then
    raise exception 'enquiry_not_found' using errcode = 'P0002';
  end if;

  if not public.is_business_staff(v_enquiry.business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_previous := v_enquiry.status;

  if not public.pipeline_transition_is_allowed(v_previous, v_next) then
    raise exception 'invalid_status_transition' using errcode = '22023';
  end if;

  if v_next = 'converted' then
    -- Converting creates or updates the lead atomically with the enquiry
    -- status, so the pipeline can never hold a converted enquiry without a
    -- lead, or two leads for one enquiry.
    select l.*
    into v_lead
    from public.leads l
    where l.enquiry_id = p_enquiry_id
    for update;

    v_lead_exists := found;

    select m.id
    into v_membership
    from public.business_memberships m
    where m.business_id = v_enquiry.business_id
      and m.user_id = v_user_id
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'agent');

    if v_lead_exists then
      update public.leads
      set status = 'converted',
          converted_at = coalesce(converted_at, now())
      where id = v_lead.id
      returning * into v_lead;
    else
      insert into public.leads (
        business_id, enquiry_id, customer_id, product_id, status,
        value_minor_units, currency, owner_membership_id, converted_at
      )
      select v_enquiry.business_id,
             v_enquiry.id,
             v_enquiry.customer_id,
             v_enquiry.product_id,
             'converted',
             coalesce(p.price_minor_units, 0),
             coalesce(p.currency, bp.currency, 'INR'),
             v_membership,
             now()
      from public.business_customers c
      join public.business_profiles bp on bp.business_id = v_enquiry.business_id
      left join public.business_products p on p.id = v_enquiry.product_id
      where c.id = v_enquiry.customer_id
      returning * into v_lead;

      insert into public.enquiry_activity (
        business_id, actor_user_id, kind, subject_type, subject_id, detail
      ) values (
        v_enquiry.business_id,
        v_user_id,
        'lead_created',
        'lead',
        v_lead.id,
        left(format('Lead created from enquiry: %s', v_enquiry.subject), 500)
      );
    end if;

    update public.enquiries
    set status = v_next
    where id = p_enquiry_id
    returning * into v_enquiry;

    insert into public.enquiry_activity (
      business_id, actor_user_id, kind, subject_type, subject_id, detail
    ) values (
      v_enquiry.business_id,
      v_user_id,
      'enquiry_status_changed',
      'enquiry',
      v_enquiry.id,
      left(format('%s -> %s', v_previous, v_next), 500)
    );

    return next v_enquiry;
    return;
  end if;

  update public.enquiries
  set status = v_next,
      closed_at = case when v_next = 'closed' then now() else null end
  where id = p_enquiry_id
  returning * into v_enquiry;

  insert into public.enquiry_activity (
    business_id, actor_user_id, kind, subject_type, subject_id, detail
  ) values (
    v_enquiry.business_id,
    v_user_id,
    'enquiry_status_changed',
    'enquiry',
    v_enquiry.id,
    left(format('%s -> %s', v_previous, v_next), 500)
  );

  return next v_enquiry;
end;
$$;

comment on function public.update_enquiry_status(uuid, text) is
  'Moves an enquiry through new / in_progress / converted / closed for staff, writing the matching lead and activity rows atomically.';

revoke all on function public.update_enquiry_status(uuid, text) from public, anon, authenticated;
grant execute on function public.update_enquiry_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 12. Lead status
-- ---------------------------------------------------------------------------

create or replace function public.update_lead_status(
  p_lead_id uuid,
  p_status text
)
returns setof public.leads
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_lead public.leads;
  v_previous public.pipeline_status;
  v_next public.pipeline_status;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_lead_id is null then
    raise exception 'invalid_lead' using errcode = '22023';
  end if;

  if coalesce(p_status, '') not in ('new', 'in_progress', 'converted', 'closed') then
    raise exception 'invalid_lead_status' using errcode = '22023';
  end if;

  v_next := p_status::public.pipeline_status;

  select l.*
  into v_lead
  from public.leads l
  where l.id = p_lead_id;

  if not found then
    raise exception 'lead_not_found' using errcode = 'P0002';
  end if;

  if not public.is_business_staff(v_lead.business_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  v_previous := v_lead.status;

  if not public.pipeline_transition_is_allowed(v_previous, v_next) then
    raise exception 'invalid_status_transition' using errcode = '22023';
  end if;

  update public.leads
  set status = v_next,
      converted_at = case
        when v_next = 'converted' then coalesce(converted_at, now())
        else null
      end
  where id = p_lead_id
  returning * into v_lead;

  insert into public.enquiry_activity (
    business_id, actor_user_id, kind, subject_type, subject_id, detail
  ) values (
    v_lead.business_id,
    v_user_id,
    'lead_status_changed',
    'lead',
    v_lead.id,
    left(format('%s -> %s', v_previous, v_lead.status), 500)
  );

  return next v_lead;
end;
$$;

comment on function public.update_lead_status(uuid, text) is
  'Moves a lead through the pipeline for staff and records the old and new status in the activity log.';

revoke all on function public.update_lead_status(uuid, text) from public, anon, authenticated;
grant execute on function public.update_lead_status(uuid, text) to authenticated;
