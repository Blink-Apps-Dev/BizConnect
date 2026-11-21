-- M10.4 — persistent business enquiries, lead pipeline and activity log.
--
-- Run with `npx supabase test db` after `npx supabase db reset --no-seed`,
-- against the local stack only. Nothing here touches a hosted project.
--
-- Everything runs inside one transaction that is rolled back at the end, so no
-- fixture survives the suite. Users are inserted into auth.users only inside
-- this rolled-back transaction.
--
-- What this suite is proving:
--
--   * a customer with no session can file exactly one enquiry per question,
--     and nothing else about the business becomes readable;
--   * an enquiry belongs to one business and no other tenant can see it, its
--     messages, its lead or its history;
--   * a reply is recorded internally and moves the enquiry to in_progress —
--     never to converted;
--   * conversion is an explicit, staff-only decision that opens or updates the
--     single lead for that enquiry;
--   * every meaningful change writes an activity row with the old and new
--     status;
--   * history cannot be edited or deleted by any client role.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(121);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    'a1111111-1111-1111-1111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-a@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'b2222222-2222-2222-2222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'owner-b@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'c3333333-3333-3333-3333-333333333333',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'viewer-c@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'd4444444-4444-4444-4444-444444444444',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'agent-d@example.test', 'test-hash', now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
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

create temporary table fixture (key text primary key, value uuid);

-- The suite reads fixture ids from inside lives_ok/throws_ok bodies, which run
-- as the role under test — authenticated for the staff paths, anon for the
-- public submission path. Without this grant those calls fail with 42501 before
-- they ever reach the function under test.
grant select on fixture to authenticated, anon;

-- Two businesses, created through the committed RPC so the tenancy rows are
-- real. The suite then pins the handles it needs, because create_business()
-- generates them.
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Priya Studio', 'Creative & Design', 'Brand identity for small shops.') $$,
  'owner A can create a business'
);

reset role;

insert into fixture (key, value)
select 'biz_a', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'a1111111-1111-1111-1111-111111111111';

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business('Cafe B', 'Food & Beverage', 'Coffee bar.') $$,
  'owner B can create their own business'
);

reset role;

insert into fixture (key, value)
select 'biz_b', b.id
from public.businesses b
join public.billing_accounts ba on ba.id = b.billing_account_id
where ba.owner_user_id = 'b2222222-2222-2222-2222-222222222222';

update public.business_profiles
set handle = 'priya-studio'
where business_id = (select value from fixture where key = 'biz_a');

update public.business_profiles
set handle = 'cafe-b', currency = 'INR'
where business_id = (select value from fixture where key = 'biz_b');

-- c3 only views A's pipeline, d4 works in it.
insert into public.business_memberships (business_id, user_id, role, status)
values
  ((select value from fixture where key = 'biz_a'), 'c3333333-3333-3333-3333-333333333333', 'viewer', 'active'),
  ((select value from fixture where key = 'biz_a'), 'd4444444-4444-4444-4444-444444444444', 'agent', 'active');

-- A catalogue item for A, and one that is archived.
select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_a'),
       'Cotton tote bag', 'Heavy cotton, screen printed.', 'product', 125050, 'INR', true
     ) $$,
  'owner A can create the catalogue item used below'
);

reset role;

insert into fixture (key, value)
select 'product_a', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and p.name = 'Cotton tote bag';

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ select * from public.create_business_product(
       (select value from fixture where key = 'biz_b'),
       'Filter coffee', 'Single origin.', 'product', 15000, 'INR', true
     ) $$,
  'owner B can create their own catalogue item'
);

reset role;

insert into fixture (key, value)
select 'product_b', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_b')
  and p.name = 'Filter coffee';

insert into public.business_products (business_id, name, description, item_type, price_minor_units, currency)
values ((select value from fixture where key = 'biz_a'), 'Retired print run', '', 'product', 5000, 'INR');

update public.business_products
set archived_at = now()
where business_id = (select value from fixture where key = 'biz_a')
  and name = 'Retired print run';

insert into fixture (key, value)
select 'product_archived', p.id
from public.business_products p
where p.business_id = (select value from fixture where key = 'biz_a')
  and p.name = 'Retired print run';

-- ---------------------------------------------------------------------------
-- 1. Grants, policies and the shape of the pipeline
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'anon',
    'public.submit_enquiry(text, text, text, text, text, text, uuid, text)',
    'execute'
  ),
  'an anonymous visitor may execute submit_enquiry'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.submit_enquiry(text, text, text, text, text, text, uuid, text)',
    'execute'
  ),
  'a signed-in user may execute submit_enquiry'
);

select ok(
  not has_function_privilege('anon', 'public.reply_to_enquiry(uuid, text)', 'execute'),
  'an anonymous visitor may not reply to an enquiry'
);

select ok(
  has_function_privilege('authenticated', 'public.reply_to_enquiry(uuid, text)', 'execute'),
  'a signed-in user may execute reply_to_enquiry'
);

select ok(
  has_function_privilege('authenticated', 'public.update_enquiry_status(uuid, text)', 'execute'),
  'a signed-in user may execute update_enquiry_status'
);

select ok(
  has_function_privilege('authenticated', 'public.update_lead_status(uuid, text)', 'execute'),
  'a signed-in user may execute update_lead_status'
);

select ok(
  has_function_privilege('authenticated', 'public.is_business_staff(uuid)', 'execute'),
  'the staff helper is callable by a signed-in user'
);

select ok(
  not has_table_privilege('anon', 'public.enquiries', 'select'),
  'anon cannot select the enquiries table'
);

select ok(
  not has_table_privilege('anon', 'public.business_customers', 'insert'),
  'anon cannot insert a customer row'
);

select ok(
  not has_table_privilege('authenticated', 'public.enquiries', 'insert'),
  'a client cannot insert an enquiry row directly'
);

select ok(
  not has_column_privilege('authenticated', 'public.enquiries', 'business_id', 'update'),
  'the business id of an enquiry cannot be changed by a client'
);

select ok(
  has_table_privilege('authenticated', 'public.leads', 'select'),
  'a member can read leads'
);

select ok(
  not has_table_privilege('authenticated', 'public.enquiry_messages', 'update'),
  'a recorded message cannot be edited'
);

select ok(
  not has_table_privilege('authenticated', 'public.enquiry_activity', 'delete'),
  'a history row cannot be deleted'
);

select ok(
  not has_table_privilege('authenticated', 'public.enquiries', 'delete'),
  'an enquiry cannot be deleted'
);

select is(
  (select count(*)::int
   from pg_catalog.pg_policies
   where schemaname = 'public'
     and tablename in (
       'business_customers', 'enquiries', 'enquiry_messages', 'leads', 'enquiry_activity'
     )
     and policyname in (
       'business_customers_select_member',
       'enquiries_select_member',
       'enquiries_update_staff',
       'enquiry_messages_select_member',
       'enquiry_messages_insert_staff',
       'leads_select_member',
       'leads_insert_staff',
       'leads_update_staff',
       'enquiry_activity_select_member',
       'enquiry_activity_insert_staff'
     )),
  10,
  'the pipeline has exactly ten business-scoped policies'
);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in (
        'business_customers', 'enquiries', 'enquiry_messages', 'leads', 'enquiry_activity'
      )
      and lower(cmd) in ('delete', 'all')
  ),
  'no pipeline policy permits delete'
);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'enquiries'
      and lower(cmd) in ('insert', 'all')
  ),
  'enquiries has no insert policy because only the definer RPC creates them'
);

-- ---------------------------------------------------------------------------
-- 2. One status ladder, and it is directional
-- ---------------------------------------------------------------------------

select is(
  public.pipeline_transition_is_allowed('new', 'in_progress'),
  true,
  'a new enquiry or lead may move to in progress'
);

select is(
  public.pipeline_transition_is_allowed('new', 'converted'),
  true,
  'a new enquiry or lead may be converted'
);

select is(
  public.pipeline_transition_is_allowed('new', 'closed'),
  true,
  'a new enquiry or lead may be closed'
);

select is(
  public.pipeline_transition_is_allowed('in_progress', 'converted'),
  true,
  'an in-progress record may be converted'
);

select is(
  public.pipeline_transition_is_allowed('in_progress', 'new'),
  false,
  'a record cannot go back to new'
);

select is(
  public.pipeline_transition_is_allowed('converted', 'closed'),
  false,
  'converted is terminal'
);

select is(
  public.pipeline_transition_is_allowed('closed', 'in_progress'),
  true,
  'a closed record can be reopened'
);

select is(
  public.pipeline_transition_is_allowed('new', 'new'),
  false,
  'a repeated status is not a transition'
);

-- ---------------------------------------------------------------------------
-- 3. Public submission: the database refuses before anything is written
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select throws_ok(
  $$ select * from public.submit_enquiry(
       'no-such-shop', 'Question', 'I would like to know more, please.'
     ) $$,
  'P0002',
  'enquiry_business_not_found',
  'an unknown business handle is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       '', 'Question', 'I would like to know more, please.'
     ) $$,
  '22023',
  'invalid_business_handle',
  'an empty handle is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', 'I would like to know more, please.',
       'Nina', 'not-an-email'
     ) $$,
  '22023',
  'invalid_enquiry_contact',
  'a missing email address is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'P', 'I would like to know more, please.', 'Nina', 'nina@example.test'
     ) $$,
  '22023',
  'invalid_enquiry_subject',
  'a one-character subject is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', repeat('x', 141), 'I would like to know more, please.',
       'Nina', 'nina@example.test'
     ) $$,
  '22023',
  'invalid_enquiry_subject',
  'an over-long subject is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', 'abc', 'Nina', 'nina@example.test'
     ) $$,
  '22023',
  'invalid_enquiry_message',
  'a message that says nothing is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', repeat('y', 4001), 'Nina', 'nina@example.test'
     ) $$,
  '22023',
  'invalid_enquiry_message',
  'an over-long message is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', 'Is this available?', 'Nina', 'nina@example.test',
       '', null, 'telephone'
     ) $$,
  '22023',
  'invalid_enquiry_source',
  'an unknown enquiry source is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', 'Is this available?', 'Nina', 'nina@example.test',
       'call me'
     ) $$,
  '22023',
  'invalid_enquiry_phone',
  'a phone number that is not a phone number is refused'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Question', 'Is this available?', repeat('n', 121), 'nina@example.test'
     ) $$,
  '22023',
  'invalid_enquiry_name',
  'an over-long contact name is refused'
);

select throws_ok(
  $$ select count(*) from public.enquiries $$,
  '42501',
  null,
  'an anonymous visitor has no access to the enquiries table'
);

-- ---------------------------------------------------------------------------
-- 4. A real enquiry, filed without a session
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', '  Price   for cotton tote  ',
       'Hello, what would 50 pieces cost?', '  Nina   Kapoor  ',
       '  Nina@Example.Test  ', '+91 98765 43210'
     ) $$,
  'an anonymous visitor can submit an enquiry'
);

reset role;

insert into fixture (key, value)
select 'enq_1', e.id
from public.enquiries e
where e.business_id = (select value from fixture where key = 'biz_a')
  and e.subject = 'Price for cotton tote';

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  1,
  'the enquiry belongs to the business named by the handle'
);

select is(
  (select e.subject from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_1')),
  'Price for cotton tote',
  'the subject is normalised before it is stored'
);

select is(
  (select e.status::text || ' | ' || e.source from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_1')),
  'new | public_form',
  'a new enquiry starts at new from the public form'
);

select is(
  (select c.display_name || ' | ' || c.contact_email || ' | ' || c.contact_phone
   from public.business_customers c
   where c.id = (select e.customer_id from public.enquiries e
                 where e.id = (select value from fixture where key = 'enq_1'))),
  'Nina Kapoor | nina@example.test | +91 98765 43210',
  'the contact is normalised and stored once'
);

select is(
  (select count(*)::int from public.business_customers c
   where c.business_id = (select value from fixture where key = 'biz_a')),
  1,
  'one customer row was created for the enquiry'
);

select is(
  (select m.author_kind || ' | ' || m.body || ' | ' ||
          coalesce(m.author_user_id::text, 'none') || ' | ' || m.recorded_internally::text
   from public.enquiry_messages m
   where m.enquiry_id = (select value from fixture where key = 'enq_1')),
  'customer | Hello, what would 50 pieces cost? | none | true',
  'the question is stored as the first message of the thread'
);

select is(
  (select count(*)::int from public.enquiry_activity a
   where a.kind = 'enquiry_received'
     and a.subject_id = (select value from fixture where key = 'enq_1')
     and a.actor_user_id is null),
  1,
  'receiving an enquiry writes history with no actor'
);

-- A product reference is validated against the business that owns it.
set local role anon;

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'About your coffee', 'Do you also sell coffee in bulk?',
       'Leo', 'leo@example.test',
       '', (select value from fixture where key = 'product_b')
     ) $$,
  'P0002',
  'enquiry_product_not_found',
  'a product belonging to another business cannot be attached'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'About the print run', 'Is the retired print run still available?',
       'Mira', 'mira@example.test',
       '', (select value from fixture where key = 'product_archived')
     ) $$,
  'P0002',
  'enquiry_product_not_found',
  'an archived catalogue item cannot be attached'
);

reset role;

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  1,
  'a refused submission writes no enquiry at all'
);

-- ---------------------------------------------------------------------------
-- 5. Same person, second question: a new enquiry, not a new customer
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select lives_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Bulk order question',
       'We need 500 pieces before Diwali.', 'Nina Kapoor', 'nina@example.test'
     ) $$,
  'a signed-in customer can submit an enquiry too'
);

reset role;

insert into fixture (key, value)
select 'enq_2', e.id
from public.enquiries e
where e.business_id = (select value from fixture where key = 'biz_a')
  and e.subject = 'Bulk order question';

select is(
  (select count(*)::int from public.business_customers c
   where c.business_id = (select value from fixture where key = 'biz_a')),
  1,
  'the second enquiry reused the customer record instead of duplicating it'
);

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  2,
  'both questions are kept as separate enquiries'
);

-- A third, different person.
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select lives_ok(
  $$ select * from public.submit_enquiry(
       'priya-studio', 'Damaged item', 'One tote arrived with a torn seam.',
       'Milan Shah', 'milan@example.test'
     ) $$,
  'a different customer can submit an enquiry'
);

reset role;

insert into fixture (key, value)
select 'enq_3', e.id
from public.enquiries e
where e.business_id = (select value from fixture where key = 'biz_a')
  and e.subject = 'Damaged item';

select is(
  (select count(*)::int from public.business_customers c
   where c.business_id = (select value from fixture where key = 'biz_a')),
  2,
  'a new email creates a second customer'
);

-- ---------------------------------------------------------------------------
-- 6. Abuse protection inside the database
-- ---------------------------------------------------------------------------

set local role anon;

select lives_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Same subject twice', 'First time.', 'Mira', 'mira@example.test'
     ) $$,
  'the first enquiry from an address is accepted'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Same subject twice', 'First time.', 'Mira', 'mira@example.test'
     ) $$,
  '23505',
  'duplicate_enquiry',
  'a double-submitted form is refused as a duplicate'
);

select lives_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Opening hours', 'When do you open?', 'Leo', 'leo@example.test'
     ) $$,
  'leo can ask a second question'
);

select lives_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Private hire', 'Can we book the room?', 'Leo', 'leo@example.test'
     ) $$,
  'leo can ask a third question'
);

select lives_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Allergy list', 'Which nut-free options?', 'Leo', 'leo@example.test'
     ) $$,
  'leo can still ask a fourth inside the window'
);

select throws_ok(
  $$ select * from public.submit_enquiry(
       'cafe-b', 'Fourth question', 'One more thing.', 'Leo', 'leo@example.test'
     ) $$,
  '22023',
  'enquiry_rate_limited',
  'the fourth enquiry from the same address to the same business is rate limited'
);

reset role;

select is(
  (select count(*)::int from public.enquiries e
   join public.business_customers c on c.id = e.customer_id
   where lower(c.contact_email) = 'leo@example.test'),
  3,
  'the refused submission wrote no fourth enquiry'
);

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  3,
  'the rate limiting on the other business did not touch this pipeline'
);

-- ---------------------------------------------------------------------------
-- 7. Business isolation of every pipeline table
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  3,
  'the owner sees the enquiries of their own business'
);

reset role;

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  3,
  'an agent sees the same enquiries'
);

reset role;

select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  3,
  'a viewer may read the pipeline'
);

reset role;

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select is(
  (select count(*)::int from public.enquiries e
   where e.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'another business owner cannot see these enquiries'
);

select is(
  (select count(*)::int from public.business_customers c
   where c.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'another business owner cannot see these customers'
);

select is(
  (select count(*)::int from public.enquiry_messages m
   where m.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'another business owner cannot read this conversation history'
);

reset role;

-- ---------------------------------------------------------------------------
-- 8. Recording a reply
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_1'),
       'For 50 pieces the price is 1,250.50 INR each plus delivery.'
     ) $$,
  'an agent can record a reply'
);

reset role;

-- Captured as the suite owner: the fixture table is test scaffolding, and the
-- member under test needs no write privilege on it.
insert into fixture (key, value)
select 'reply_1', m.id
from public.enquiry_messages m
where m.enquiry_id = (select value from fixture where key = 'enq_1')
  and m.author_kind = 'business';

select is(
  (select count(*)::int from public.enquiry_messages m
   where m.enquiry_id = (select value from fixture where key = 'enq_1')),
  2,
  'the reply extends the thread instead of replacing it'
);

select is(
  (select m.author_kind || ' | ' || m.recorded_internally::text || ' | ' ||
          coalesce(m.author_user_id::text, 'none')
   from public.enquiry_messages m
   where m.id = (select value from fixture where key = 'reply_1')),
  'business | true | d4444444-4444-4444-4444-444444444444',
  'a reply is marked as recorded internally and attributed to the member'
);

select is(
  (select e.status::text from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_1')),
  'in_progress',
  'the reply moved the enquiry to in progress'
);

select ok(
  (select e.first_response_at is not null from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_1')),
  'the enquiry now has a first response time'
);

select is(
  (select a.kind || ' | ' || a.subject_type from public.enquiry_activity a
   where a.subject_id = (select value from fixture where key = 'reply_1')),
  'reply_recorded | message',
  'recording the reply wrote history'
);

select is(
  (select count(*)::int from public.enquiry_activity a
   where a.kind = 'enquiry_status_changed'
     and a.subject_id = (select value from fixture where key = 'enq_1')),
  0,
  'answering an enquiry is not recorded as a status conversion'
);

select is(
  (select count(*)::int from public.leads l
   where l.enquiry_id = (select value from fixture where key = 'enq_1')),
  1,
  'an answered enquiry opens exactly one lead'
);

select is(
  (select l.status::text || ' | ' || l.value_minor_units::text || ' | ' || l.currency ||
          ' | ' || coalesce(l.converted_at::text, 'not converted')
   from public.leads l
   where l.enquiry_id = (select value from fixture where key = 'enq_1')),
  'new | 0 | INR | not converted',
  'the lead opens at new because a reply is not a sale'
);

select ok(
  (select l.owner_membership_id is not null from public.leads l
   where l.enquiry_id = (select value from fixture where key = 'enq_1')),
  'the lead records the team row of the member who answered'
);

select is(
  (select count(*)::int from public.enquiry_activity a
   where a.kind = 'lead_created'
     and a.subject_type = 'lead'),
  1,
  'opening the lead was written to history'
);

select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_1'), 'Viewer reply.'
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot record a reply'
);

reset role;

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_1'), 'Foreign reply.'
     ) $$,
  'P0002',
  'enquiry_not_found',
  'a non-member cannot reply to another business enquiry'
);

select throws_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_1'), 'converted'
     ) $$,
  'P0002',
  'enquiry_not_found',
  'a non-member cannot convert another business enquiry'
);

reset role;

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_1'), '   '
     ) $$,
  '22023',
  'invalid_reply_body',
  'an empty reply is refused'
);

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_1'),
       'FOR 50 PIECES THE PRICE IS 1,250.50 INR EACH PLUS DELIVERY.'
     ) $$,
  '23505',
  'duplicate_reply',
  'the same reply cannot be recorded twice'
);

select throws_ok(
  $$ select * from public.reply_to_enquiry(gen_random_uuid(), 'Unknown enquiry.') $$,
  'P0002',
  'enquiry_not_found',
  'replying to an unknown enquiry id is refused'
);

reset role;

-- ---------------------------------------------------------------------------
-- 9. Conversion is an explicit decision
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_1'), 'converted'
     ) $$,
  'an agent can convert an enquiry'
);

reset role;

select is(
  (select e.status::text from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_1')),
  'converted',
  'the enquiry is converted'
);

select is(
  (select count(*)::int from public.leads l
   where l.enquiry_id = (select value from fixture where key = 'enq_1')),
  1,
  'converting updated the existing lead instead of adding a second one'
);

select ok(
  (select l.converted_at is not null from public.leads l
   where l.enquiry_id = (select value from fixture where key = 'enq_1')),
  'the converted lead carries a conversion time'
);

select is(
  (select a.detail from public.enquiry_activity a
   where a.kind = 'enquiry_status_changed'
     and a.subject_id = (select value from fixture where key = 'enq_1')),
  'in_progress -> converted',
  'the history row keeps the old and new status'
);

select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_2'), 'closed'
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot change an enquiry status'
);

reset role;

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_1'), 'closed'
     ) $$,
  '22023',
  'invalid_status_transition',
  'a converted enquiry cannot be closed'
);

select throws_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_1'), 'archived'
     ) $$,
  '22023',
  'invalid_enquiry_status',
  'a status outside the pipeline is refused'
);

select throws_ok(
  $$ select * from public.update_enquiry_status(gen_random_uuid(), 'closed') $$,
  'P0002',
  'enquiry_not_found',
  'changing the status of an unknown enquiry is refused'
);

-- Closing an enquiry stamps closed_at, and reopening clears it.
select lives_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_2'), 'closed'
     ) $$,
  'an owner can close an enquiry'
);

reset role;

select ok(
  (select e.closed_at is not null from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_2')),
  'a closed enquiry records when it closed'
);

set local role anon;

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       '00000000-0000-0000-0000-000000000000', 'Anonymous reply.'
     ) $$,
  '42501',
  null,
  'an anonymous caller cannot reply at all'
);

reset role;

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_2'), 'Reply after closing.'
     ) $$,
  '22023',
  'enquiry_not_open',
  'a closed enquiry does not accept a reply'
);

select lives_ok(
  $$ select * from public.update_enquiry_status(
       (select value from fixture where key = 'enq_2'), 'in_progress'
     ) $$,
  'a closed enquiry can be reopened'
);

reset role;

select ok(
  (select e.closed_at is null from public.enquiries e
   where e.id = (select value from fixture where key = 'enq_2')),
  'reopening clears the closed time'
);

-- ---------------------------------------------------------------------------
-- 10. Lead statuses and their history
-- ---------------------------------------------------------------------------

select pg_temp.authenticate_as('d4444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$ select * from public.reply_to_enquiry(
       (select value from fixture where key = 'enq_2'),
       'We can hold 500 pieces from next week.'
     ) $$,
  'a reply is accepted again once the enquiry is open'
);

reset role;

insert into fixture (key, value)
select 'lead_2', l.id
from public.leads l
where l.business_id = (select value from fixture where key = 'biz_a')
  and l.status = 'new';

select is(
  (select count(*)::int from public.leads l
   where l.business_id = (select value from fixture where key = 'biz_a')),
  2,
  'the reopened enquiry now has its own lead'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_lead_status(gen_random_uuid(), 'converted') $$,
  'P0002',
  'lead_not_found',
  'changing an unknown lead is refused'
);

select throws_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'archived'
     ) $$,
  '22023',
  'invalid_lead_status',
  'a status outside the pipeline is refused for a lead too'
);

select lives_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'in_progress'
     ) $$,
  'an owner can move a lead to in progress'
);

reset role;

select is(
  (select l.status::text from public.leads l
   where l.id = (select value from fixture where key = 'lead_2')),
  'in_progress',
  'the lead is in progress'
);

select is(
  (select a.detail || ' | ' || a.kind from public.enquiry_activity a
   where a.kind = 'lead_status_changed'
     and a.subject_id = (select value from fixture where key = 'lead_2')),
  'new -> in_progress | lead_status_changed',
  'the lead change is recorded with the old and new status'
);

select pg_temp.authenticate_as('c3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'converted'
     ) $$,
  '42501',
  'not_permitted',
  'a viewer cannot move a lead'
);

reset role;

select pg_temp.authenticate_as('b2222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'converted'
     ) $$,
  'P0002',
  'lead_not_found',
  'another business owner cannot see or move this lead'
);

select is(
  (select count(*)::int from public.enquiry_activity a
   where a.business_id = (select value from fixture where key = 'biz_a')),
  0,
  'another business owner cannot read this activity log'
);

reset role;

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'new'
     ) $$,
  '22023',
  'invalid_status_transition',
  'a lead cannot go back to new'
);

select lives_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'converted'
     ) $$,
  'an owner can convert a lead'
);

reset role;

select is(
  (select l.status::text from public.leads l
   where l.id = (select value from fixture where key = 'lead_2')),
  'converted',
  'the lead is converted'
);

select ok(
  (select l.converted_at is not null from public.leads l
   where l.id = (select value from fixture where key = 'lead_2')),
  'the converted lead records when'
);

select pg_temp.authenticate_as('a1111111-1111-1111-1111-111111111111');
set local role authenticated;

select throws_ok(
  $$ select * from public.update_lead_status(
       (select value from fixture where key = 'lead_2'), 'closed'
     ) $$,
  '22023',
  'invalid_status_transition',
  'a converted lead is terminal'
);

-- ---------------------------------------------------------------------------
-- 11. A client cannot rewrite history
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ update public.enquiry_messages
     set body = 'Rewritten after the fact.'
     where id = (select value from fixture where key = 'reply_1') $$,
  '42501',
  null,
  'a member cannot edit a recorded message'
);

select throws_ok(
  $$ delete from public.enquiry_activity
     where business_id = (select value from fixture where key = 'biz_a') $$,
  '42501',
  null,
  'a member cannot delete history'
);

select throws_ok(
  $$ insert into public.enquiries (business_id, customer_id, subject)
     values (
       (select value from fixture where key = 'biz_a'),
       (select c.id from public.business_customers c
        where c.business_id = (select value from fixture where key = 'biz_a') limit 1),
       'Hand-made enquiry'
     ) $$,
  '42501',
  null,
  'a member cannot insert an enquiry row directly'
);

reset role;

select * from finish();
rollback;
