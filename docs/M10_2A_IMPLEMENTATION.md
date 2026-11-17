# M10.2A — Supabase Schema and Backend Scaffold

**Status:** **prepared, statically audited and CI-configured; database tests not executed.**
**Date:** 2026-11-17
**Scope:** local Supabase project structure, identity/tenancy migrations and
pgTAP tests. No frontend, Bloom import, business switcher, customer AI or App Hub.
**Related:** [`MULTI_BUSINESS_ARCHITECTURE.md`](MULTI_BUSINESS_ARCHITECTURE.md),
[`M10_1_BACKEND_DECISIONS.md`](M10_1_BACKEND_DECISIONS.md),
[`PRODUCT_STATUS.md`](PRODUCT_STATUS.md)

Docker remains inaccessible in this workspace, so no migration has been applied
and no RLS test has run here. This document must not be read as evidence that
tenant isolation works. The SQL is prepared for a Docker-capable CI runner or a
separate hosted development database; the next step is to execute it and fix any
errors found.

A GitHub Actions workflow now exists at
[`.github/workflows/database-verification.yml`](../.github/workflows/database-verification.yml).
It starts a fresh **local** Supabase stack, applies both migrations, runs all
three pgTAP suites, and separately runs the application tests and typecheck. It
has **not executed**: this worktree has no Git remote and `gh` is not
authenticated. It uses no Supabase credentials, hosted project, or service-role
key.

The static audit found one material grants issue: the migration revoked function
execution from `PUBLIC` but not from direct `anon`/`authenticated` grants that a
hosted Supabase project can create through default privileges. The migration now
revokes both. This fix has **not** been executed against PostgreSQL.

---

## 1. What was created

| Path | Purpose |
| --- | --- |
| `supabase/config.toml` | CLI-generated local project config; public-table auto-exposure disabled; seed disabled. |
| `supabase/.gitignore` | Ignores local `.branches`, `.temp` and local env files. |
| `supabase/migrations/20261116160000_identity_tenancy.sql` | Enums, tables, constraints, indexes, timestamp triggers, last-owner protection and function ACLs. |
| `supabase/migrations/20261116160100_rls_and_helpers.sql` | Membership helper functions, explicit table/function grants and deny-by-default RLS policies. |
| `supabase/tests/001_tenant_isolation.test.sql` | Two users, two businesses, cross-tenant read/write denial and anonymous grants. |
| `supabase/tests/002_membership_roles.test.sql` | Owner/admin/agent/viewer matrix and last-owner protection. |
| `supabase/tests/003_subscription_entitlements.test.sql` | Flexible plan/subscription/override reads and read-only client boundary. |
| `.github/workflows/database-verification.yml` | Ubuntu CI: local Supabase stack, migrations, pgTAP, and separate application checks. |

The Supabase CLI was not added to `package.json` or the lockfile. The official
CLI is invoked through `npx --yes supabase@3.1.0` only. Docker is not required
for `init`; it is required for the local database stack and, in CLI 3.1.0, for
the `pg_prove` container used even when `test db` targets a hosted project.

No API keys, service-role keys, real users, production project references, seeded
plans or seed data were added.

---

## 2. Database model

### 2.1 Tables

| Table | Tenant/private? | Key rules |
| --- | --- | --- |
| `user_profiles` | Personal | PK/FK to `auth.users`; one row per user; self-only access. |
| `billing_accounts` | Private | Owner user FK; status enum; owner-only read. |
| `plan_versions` | Catalogue | Immutable plan version; JSONB `entitlements`; unique `(plan_code, version)`. |
| `subscriptions` | Private | Billing account + plan version FKs; one open subscription per billing account; period check. |
| `entitlement_overrides` | Private | Explicit key/value JSONB grants; unique key per billing account; optional expiry. |
| `businesses` | Tenant | Billing account FK; status enum; name check; tenant-scoped membership access. |
| `business_profiles` | Tenant | One-to-one with business; unique case-insensitive handle; public profile fields and hours JSONB. |
| `business_memberships` | Tenant | User + business unique; role enum; exactly one active owner per business. |

All mutable tables have `created_at`/`updated_at`; triggers maintain
`updated_at`. Tenant tables have indexes for the foreign keys used by RLS and
normal lookups. Foreign keys restrict or cascade deliberately:

- Auth user deletion cascades the personal profile.
- Billing accounts and membership users restrict deletion to avoid silently
  orphaning ownership/business data.
- Business profiles and memberships cascade with a business (business deletion is
  not granted to clients and remains a future controlled operation).
- Plan versions restrict deletion while subscriptions reference them.

### 2.2 Membership roles

`owner`, `admin`, `agent`, `viewer` are a Postgres enum. The active-owner partial
unique index prevents a second active owner. A trigger blocks demoting or
suspending the last active owner. Ownership transfer is deliberately deferred to
a future transaction/RPC rather than a client-side role update.

### 2.3 Flexible entitlements

`plan_versions.entitlements` and `entitlement_overrides.value` are JSONB. No
Pro/Premium business counts, seat counts, assistant caps or other unapproved plan
values are seeded or encoded as columns. The planned M10 decision document
remains the source for deciding those values later.

No free plan seed was inserted; even the Free business allowance remains a future
configuration decision when the business-creation function is implemented. The
tests use a synthetic `foundation_test` plan with `{"foundation":"flexible"}`,
not a product plan.

---

## 3. RLS and authorization

### 3.1 Default deny

- RLS is enabled on all eight tables.
- `anon` has no table or helper-function grants.
- `auto_expose_new_tables = false` prevents new public tables from being exposed
  **in the local config**; hosted projects use their own project setting, not this
  file. The explicit `REVOKE` statements are the database-level protection.
- Explicit grants are narrow and column-level for writes.
- No authenticated `DELETE` policy or grant exists on any table.
- No client `INSERT`/`UPDATE` policy exists for billing accounts, plans,
  subscriptions, entitlement overrides or businesses. Those are server/admin
  operations in later milestones.

### 3.2 Policies

| Table | SELECT | INSERT | UPDATE |
| --- | --- | --- | --- |
| `user_profiles` | own `auth.uid()` row | own row only | own profile fields only |
| `billing_accounts` | owner only | none | none |
| `plan_versions` | authenticated catalogue read | none | none |
| `subscriptions` | billing owner | none | none |
| `entitlement_overrides` | billing owner | none | none |
| `businesses` | active member | none | owner/admin, name/status columns |
| `business_profiles` | active member | none | owner/admin, profile columns |
| `business_memberships` | active member | owner/admin with role guard | owner/admin with role guard |

Membership helper functions are `security definer`, have a fixed empty
`search_path`, and are executable only by `authenticated`:

- `is_business_member(business_id)`
- `is_business_admin(business_id)`
- `is_business_owner(business_id)`
- `owns_billing_account(billing_account_id)`

They derive identity from `auth.uid()` and verify an **active** membership. A
business UUID supplied by a browser is never accepted as authorization on its own.

### 3.3 Role restrictions

- A viewer can read but cannot update business/profile data or add members.
- An agent cannot add members or update business/profile settings.
- An admin can update business profile settings and add non-owner members,
  including another admin, but cannot modify an owner row or promote anyone to
  owner. The ability for an admin to create another admin is an explicit policy
  choice, not an approved product requirement.
- An owner can mutate membership rows and settings, but cannot demote or suspend
  the last active owner.
- No client can delete memberships. A future server operation must suspend or
  remove members while preserving/transferring the owner invariant.

---

## 4. Prepared pgTAP tests

The files contain **37 planned assertions** in total:

| File | Planned assertions | Coverage |
| --- | ---: | --- |
| `001_tenant_isolation.test.sql` | 14 | Two independent users/businesses; own read; cross-tenant read/write denial; cross-tenant membership insert; anonymous grants. |
| `002_membership_roles.test.sql` | 15 | Viewer, outsider, owner, admin, agent permissions; admin cannot promote to owner or suspend owner; last-owner protection. |
| `003_subscription_entitlements.test.sql` | 8 | Plan catalogue, owner-only subscription/override reads, flexible JSONB, no client subscription insert, anonymous denial. |

Every test is transactional and rolls back. Fixtures are test-only auth users and
businesses created as the test database owner. They are not seed data.

**None of these 37 assertions has been executed.** There is no local Postgres
runtime in this workspace, so their syntax, policy behaviour and Supabase auth
fixture compatibility are unverified until the run described below.

---

## 5. Static schema audit (2026-11-16)

This was a source review, not a database run. No SQL parser, PostgreSQL server or
pgTAP runner was available. "Pass" below means no defect was identified by
inspection; it does not mean PostgreSQL accepted the statement.

### 5.1 Migration order, syntax, keys and constraints

| Area | Audit result |
| --- | --- |
| Ordering | Migration 1 creates enums, tables, triggers and helper-independent functions; migration 2 references those tables and creates RLS helpers/policies. Ordering is correct for a fresh database. |
| Syntax | No obvious PostgreSQL syntax error found. Dollar-quoted functions, enum comparisons, partial indexes and trigger declarations are structurally consistent. **Not parsed by PostgreSQL.** |
| Foreign keys | Auth user, billing account, business, plan version and membership references are explicit. Cascades/restricts match the documented deletion policy. No missing tenant FK was found. |
| Constraints | Active-owner uniqueness is enforced by a partial unique index. One-open-subscription and handle uniqueness are similarly enforced. JSONB columns check for object type. Period/expiry checks are present. |
| Timestamps | Seven mutable tables have `updated_at` triggers. `plan_versions` is immutable by design and intentionally has no update trigger. |
| Idempotency | `IF NOT EXISTS`, `OR REPLACE` and trigger drops make a fresh apply straightforward. A partially applied migration still needs normal migration repair; do not rely on the guards as a rollback mechanism. |

### 5.2 SECURITY DEFINER review

| Function | Review |
| --- | --- |
| `is_business_member` | `SECURITY DEFINER`, `STABLE`, `search_path = ''`; fully qualifies `public.business_memberships` and `auth.uid()`. Returns only a boolean scoped to the caller's active membership. |
| `is_business_admin` | Same pattern; only owner/admin active memberships are true. |
| `is_business_owner` | Same pattern; only active owner is true. |
| `owns_billing_account` | Same pattern; owner and active billing-account status are checked. |
| `prevent_last_owner_demotion` | `SECURITY DEFINER`, fixed empty `search_path`, fully qualified table. Only reads the membership table and raises on the last active owner; no caller-controlled SQL. |
| `set_updated_at` | `SECURITY INVOKER`, fixed empty `search_path`; only assigns `NEW.updated_at`. |

The four membership helpers do not accept a caller identity argument; they derive
it from `auth.uid()`. Passing another business UUID returns false unless the
caller actually has an active membership. The trigger function's execute
privilege is not a data-read path because PostgreSQL rejects direct calls to a
trigger function.

**Correction applied:** Supabase hosted projects can grant `EXECUTE` directly to
`anon` and `authenticated` through default privileges. Revoking only from
`PUBLIC` does not remove those named grants. Both migrations now revoke from
`public, anon, authenticated` before granting the four helpers back only to
`authenticated`. The two trigger functions receive no client execute grant.

This correction is necessary for the hosted test's anonymous-function assertion
to be meaningful. It has not been executed.

### 5.3 Anonymous and cross-tenant access

- Anonymous access is denied by table/function privileges, not merely by an empty
  RLS result. No `anon` policy exists.
- All tenant SELECT/UPDATE policies call `auth.uid()`-based helpers; the
  browser-supplied business id is only a lookup key. A non-member receives zero
  rows or an RLS error.
- Cross-tenant membership insertion is blocked by the insert policy's
  `WITH CHECK`.
- No client table/function privilege allows deleting tenant rows.
- The suite directly tests cross-business reads for businesses, profiles,
  memberships, billing accounts, subscriptions and overrides. It does not test
  every table under every role.

### 5.4 Role matrix and last owner

The audited matrix is: viewer read-only; agent read-only plus no member
management; admin can edit business/profile and add non-owner members; owner can
edit and manage members. An admin cannot edit an owner row or promote to owner.
The last active owner cannot be demoted or suspended by an UPDATE.

Residual limits:

- The last-owner trigger fires on UPDATE, not DELETE. Clients have no DELETE
  grant/policy, so this is not a client bypass; a service-role/admin deletion or
  a business cascade still bypasses the trigger.
- The trigger assumes `business_id` is not changed. Clients have no grant to
  change it, but a service-role operation could move a membership.
- `FORCE ROW LEVEL SECURITY` is not enabled. The table owner and service role
  retain their normal administrative bypass; this is intentional for server-side
  operations, not a client guarantee.

### 5.5 pgTAP fixtures and assertions

- The three `plan(...)` counts are **14 + 15 + 8 = 37**, matching the assertion
  count in the files.
- `auth.users` is populated directly by the database owner. This is a fixture,
  not a real Auth signup: no `auth.identities` row or password login is created.
  `auth.uid()` is simulated by setting `request.jwt.claim.sub` and
  `request.jwt.claims`. This is adequate for policy tests but does not prove the
  real sign-in/session path.
- Empty token strings are acceptable for multiple fixtures: Supabase's partial
  unique indexes exclude empty/whitespace/numeric OTP values
  (`confirmation_token !~ '^[0-9 ]*$'` and equivalents). The fixture also supplies
  the columns GoTrue commonly requires to be non-null (`confirmation_token`,
  `recovery_token`, `email_change`, `email_change_token_new`).
- `instance_id` is a fixed test UUID; no instance row or FK is required by the
  current Auth schema. A future Supabase Auth schema change can still require a
  fixture adjustment.
- The session-local `pg_temp.authenticate_as` helper is deliberately left
  executable by the session role: hosted `test db` connects with a temporary
  login role and `RESET ROLE` may return to that role. It is created only in the
  temporary schema and rolled back; it is not installed in `public`.
- The 37 assertions do **not** cover every guarantee: personal-profile
  cross-user access, all anonymous table paths, membership UPDATE by agent/viewer,
  last-owner suspension/deletion, service-role bypass, or real PostgREST/API
  behavior. Do not describe the suite as complete coverage.

### 5.6 Other audited risks, not changed

- `plan_versions` SELECT is open to every authenticated user, including inactive
  and not-yet-effective versions. It is catalogue data, not tenant data, but do
  not put draft pricing or secrets there. A filtered view or policy can narrow it
  later without changing the table.
- `owns_billing_account` requires an **active** billing account. A suspended or
  closed account's owner can still read the billing account row but not its
  subscriptions/overrides. That may be intended; define the product rule before
  changing it.
- Business members can see the `billing_account_id` UUID on their business row.
  RLS still blocks the billing row itself. Least-privilege column grants can
  remove that identifier later.
- Hosted default privileges may still grant access to **future** functions/tables.
  The explicit revokes protect the objects in these migrations only. A later
  migration should establish deny-by-default default privileges or explicitly
  grant every new object.

---

## 6. Automated verification with GitHub Actions

**Status: workflow prepared, not executed.** The repository has no Git remote,
and `gh auth status` reports no authenticated GitHub host. No Actions run was
dispatched, no hosted project was contacted, and no credentials were requested.

### 6.1 Workflow contract

The workflow is [`.github/workflows/database-verification.yml`](../.github/workflows/database-verification.yml).
It runs on `push`, `pull_request` and `workflow_dispatch`, with only
`contents: read` permission.

| Job | Steps | Purpose |
| --- | --- | --- |
| `database` | `docker info`; pinned CLI version; `supabase start --yes --exclude studio`; `db reset --yes --no-seed`; `test db`; cleanup | Fresh local Postgres/Auth stack, both migrations, all three pgTAP files. |
| `application` | `npm ci`; `npm test`; `npm run typecheck` | Existing 156 tests and TypeScript check, independent of the database. |

The database job uses the official CLI pinned to **3.1.0** and Node **22**. It
never runs `login`, `link`, `db push --remote`, or `test db --remote`, so it
cannot reach a hosted or production project. `--no-seed` keeps the reset free of
invented plans, users or businesses. The cleanup step runs with `if: always()`
and removes the runner's local volumes.

Node 22 is deliberate: Node 20 cannot expand the repository's quoted
`out-test/tests/*.test.js` glob and exits 1 with “Could not find … *.test.js”.
Node 22 and 24 both pass 156/156 locally; the workflow pins the conservative
Node 22 LTS. This is a CI toolchain choice, not an application change.

### 6.2 How to run it

If the repository has no GitHub remote yet, create/choose the repository and add
it outside this workspace:

```bash
git remote add origin <github-repository-url>
```

The `supabase/` directory is currently **untracked** in this worktree. Commit the
workflow and the Supabase scaffold together; otherwise CI has no migrations or
tests. Do not stage unrelated application changes blindly:

```bash
git add .github/workflows/database-verification.yml supabase/
git commit -m "Add local Supabase schema and database verification"
git push -u origin <branch>
```

`supabase/.gitignore` excludes `.temp`, so CLI link state and local credentials
are not committed. The application job tests the **pushed branch**, not
uncommitted changes in this worktree; commit the application changes you intend
CI to verify separately.

A push or pull request runs both jobs. To dispatch it manually after the workflow
is present on the selected branch:

```bash
gh auth login
gh workflow run database-verification.yml --ref <branch>
gh run list --workflow database-verification.yml
gh run watch <run-id>
```

If the workflow is not on the default branch, open a pull request from the branch
(or merge it) so GitHub can register the workflow. No repository secret, Supabase
access token or database password is needed.

### 6.3 Expected and actual results

The expected database result is **3 files / 37 assertions passing**, with a zero
exit status and no `not ok` lines. The expected application result is
**156/156 tests passing** and a clean typecheck.

Actual result in this workspace: **not executed; 0 of 37 database assertions
ran**. The workflow is source-only until it is pushed to GitHub. Do not report a
CI pass until the Actions run actually completes; if a database step fails,
inspect the job log and fix the migration, fixture or policy rather than removing
an assertion.

### 6.4 Optional local equivalent

On a Docker-capable machine, the same database sequence without GitHub is:

```bash
npx --yes supabase@3.1.0 start --yes --exclude studio
npx --yes supabase@3.1.0 db reset --yes --no-seed
npx --yes supabase@3.1.0 test db
npx --yes supabase@3.1.0 stop --no-backup
```

If excluding Studio causes a startup dependency error, retry with the full local
stack (`start --yes`); that variant has not been run here either.

---

## 7. Verification with a separate hosted development project

This path prepares a **separate development project**. It does not authorize
using production. Do not connect to any project until you have deliberately
created and identified the development project. It is optional now that the
local CI workflow exists.

### 7.1 Safety rules

- Use a dedicated project named for development, not the production project.
- Never put the database password, access token or service-role key in
  `config.toml`, the repository, a migration, a test, a log or this document.
- Use `supabase/.temp` only for CLI link state; it is ignored by
  `supabase/.gitignore`.
- Do not use a service-role key for these tests. The CLI database connection and
  the test role are sufficient.
- Do not run `db push` or `test db` until the linked project ref has been checked.
- `test db` is read/write only inside its test transactions, but it enables and
  then drops pgTAP. Treat it as a database mutation and review the target prompt.
- A hosted target does not remove the Docker requirement for CLI 3.1.0's
  `pg_prove` container. Run these commands on a machine/CI runner with a working
  Docker daemon. This workspace cannot run them.

### 7.2 Create the development project

In the Supabase dashboard:

1. Create a new project in the intended development organization, with a name
   such as `bizconnect-dev-<initials>` and a region appropriate for development.
2. Store the database password in the team's password manager. Do not reuse a
   production password.
3. Open **Project Settings → API** and disable **Automatically expose new
   tables** if the setting is available. The migrations also issue explicit
   revokes; this setting is defence in depth.
4. No SMTP, OAuth provider, real user or seed data is needed. The tests insert
   rollback-only Auth fixtures directly.
5. Copy only the **project ref** for the next step. Do not copy keys into the
   repository.

### 7.3 Authenticate and link safely

From the repository root, on the machine with Docker:

```bash
npx --yes supabase@3.1.0 login
npx --yes supabase@3.1.0 projects list
```

Alternatively, for a scoped non-interactive token:

```bash
read -rsp 'Supabase access token (dev only): ' SUPABASE_ACCESS_TOKEN; echo
export SUPABASE_ACCESS_TOKEN
npx --yes supabase@3.1.0 projects list
```

`read -s` avoids echoing the token; do not put the token value in a command or
file. The token should be scoped to the development project where possible.

Set the development ref locally and link:

```bash
DEV_REF='<20-lowercase-development-project-ref>'
npx --yes supabase@3.1.0 link --project-ref "$DEV_REF"
```

`link` may prompt for the database password. Enter it interactively, or supply
`SUPABASE_DB_PASSWORD` through a secret environment variable; never pass it on the
command line or write it to a tracked file. The CLI may save it in native
credentials storage.

Verify the link before any write:

```bash
test "$(cat supabase/.temp/project-ref)" = "$DEV_REF" && echo 'linked to dev project'
npx --yes supabase@3.1.0 projects list
```

Confirm the ref, project name and organization in both outputs. If they do not
match the development project, stop and unlink. Do not continue by guessing.

### 7.4 Apply migrations

First inspect the planned changes without applying them:

```bash
npx --yes supabase@3.1.0 db push --remote --dry-run
```

Review that it lists exactly the two local migrations and no seed data. Then
apply them to the dedicated development project:

```bash
npx --yes supabase@3.1.0 db push --remote
npx --yes supabase@3.1.0 migration list --remote
```

Do not add `--include-all` unless the dry run shows a migration-history
discrepancy you have investigated. Do not use a production ref to "test" the
command.

The hosted project does **not** apply `supabase/config.toml`; `db push` applies
migrations, not the local API/Auth config. The explicit SQL grants are therefore
important. The local `auto_expose_new_tables` setting is not the hosted security
boundary.

### 7.5 Run the database tests

```bash
npx --yes supabase@3.1.0 test db --remote
```

Review the displayed target and the consent prompt. CLI 3.1.0 enables pgTAP,
runs `pg_prove` against the linked database, and drops pgTAP afterward if it was
not already installed. Answer only after confirming the target is the
development project.

For an approved non-interactive CI run only, after the ref has been verified:

```bash
npx --yes supabase@3.1.0 test db --remote --yes
```

`--yes` bypasses the hosted mutation prompt. Never use it until the linked ref is
known to be the development project. Capture output only in a non-committed log;
do not commit TAP output containing environment details.

Expected result: all **37 assertions** pass, with no `not ok` lines and exit code
`0`. Any failure means the schema is unverified; fix the migration or fixture,
not the assertion text. A connection/extension/container failure is not a test
pass.

### 7.6 After the run

```bash
npx --yes supabase@3.1.0 unlink
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD
```

`unlink` removes the local project association; it does not delete the hosted
project. Keep or delete the dedicated development project deliberately. Do not
delete a production project. Record only pass/fail counts and sanitized errors in
the project documentation.

### 7.7 Local alternative

If Docker becomes available locally, the original path remains:

```bash
npx --yes supabase@3.1.0 start
npx --yes supabase@3.1.0 db reset
npx --yes supabase@3.1.0 test db
npx --yes supabase@3.1.0 stop
```

---

## 8. Verification status

| Check | Status |
| --- | --- |
| `npm test` (existing app) | **Executed — 156/156 passing** |
| `npx tsc --noEmit` / `npm run typecheck` | **Executed — clean** |
| `npm run build` | **Executed — successful** |
| Node 20 test-command compatibility | **Failed** — quoted test glob is not expanded; 0 tests found |
| Node 22 test-command compatibility | **Executed — 156/156 passing** |
| Supabase CLI `init` | **Executed** via `npx --yes supabase@3.1.0 init` |
| Static schema/test audit | **Executed — source review only** |
| Function-grant correction | **Applied to source — not executed** |
| GitHub Actions workflow | **Prepared — not executed** (no Git remote; `gh` unauthenticated) |
| CI database assertions | **Pending — 0/37 ran** |
| CI application tests/typecheck | **Pending** — locally 156/156 and clean |
| Docker daemon usable | **Blocked** — permission denied |
| `supabase start` | **Not executed** — Docker daemon inaccessible |
| `supabase db reset` | **Not executed** — no local database |
| `supabase test db` | **Attempted — failed before any test loaded** (`ECONNREFUSED 127.0.0.1:54322`; no local stack) |
| Hosted `link` / `db push` / `test db --remote` | **Not executed — no remote connection or credentials** |
| RLS/tenant isolation proof | **Not established — zero assertions ran** |

The app tests/build were run on the unchanged application source; the Supabase
files are outside the Next/TypeScript build. Node 22 is the CI runtime because
Node 20 cannot expand the quoted `out-test/tests/*.test.js` glob. An explicit
local `test db` retry produced:

```text
Target: local stack (127.0.0.1:54322)
failed to connect to postgres ... ECONNREFUSED 127.0.0.1:54322
Make sure Docker is running, then run: supabase start
```

This confirms the local failure is the missing runtime, not the test contents.
The SQL and pgTAP files still have not been parsed or executed by PostgreSQL.

---

## 9. Known limitations and risks

1. **No executed database test means no verified RLS.** The migration and pgTAP
   files are a prepared scaffold, not a security proof.
2. The function-grant fix is source-only. It must be applied to a fresh database
   and checked by the anonymous-function assertion.
3. Hosted default privileges can expose future objects. Only the current eight
   tables and current functions are explicitly locked down.
4. The pgTAP fixtures insert users directly into Supabase's `auth.users`; they do
   not exercise a real signup, identity, JWT issuance or PostgREST request.
5. The helper functions assume `auth.uid()` is available through Supabase Auth.
   They have not been exercised under a real API/session.
6. Business and billing creation are intentionally unavailable to clients. A
   future server/RPC path must enforce entitlements transactionally.
7. Last-owner protection blocks UPDATE demotion/suspension but does not implement
   ownership transfer, protect DELETE, or validate a changed `business_id`.
8. No business deletion flow, audit table, invitation table, customer AI, App
   Hub or Bloom import exists in this milestone.
9. `supabase/config.toml` is the generated local config. It is not a production
   deployment configuration and contains no production credentials.
10. Plan values are not approved. Do not derive paid limits from this scaffold.
11. CLI 3.1.0 `test db` still needs Docker for its `pg_prove` container, even
    against a hosted database. A hosted project alone does not make this
    workspace capable of running the suite.
12. The GitHub Actions workflow and its `start --exclude studio` choice have not
    run. If the excluded-service stack fails to start, use the full `start --yes`
    variant and record the result; do not skip the database job.
13. The workflow cannot be dispatched from this worktree. A GitHub remote and an
    authenticated `gh` session, or a push/PR from another clone, are required.

---

## 10. Security status

**No tenant isolation has been verified.** The current application remains a
local-first, single-business prototype with client-side scoping only. Do not
connect the frontend, import Bloom, or claim production security until:

- the GitHub Actions database job (or an equivalent fresh local stack) applies
  the migrations cleanly;
- all 37 planned pgTAP assertions pass with the corrected function grants;
- two independent sessions are tested through the eventual server API;
- entitlements are enforced through a transactional server operation;
- the resulting behavior is reviewed and documented.

---

## 11. Recommended next smallest milestone

**M10.2B — Execute the CI database verification and harden the tenant/RLS
suite.** Push the prepared workflow to GitHub, run the `database` and
`application` jobs, and fix any migration, fixture or policy failure. Only after
all 37 assertions pass should the next server milestone begin. Then add negative
coverage for the gaps listed in §5.5. Do not add the frontend, Bloom import or a
switcher in M10.2B.
