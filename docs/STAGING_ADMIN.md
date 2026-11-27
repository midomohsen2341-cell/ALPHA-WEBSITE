# Staging staff admin — one account, from zero to `/admin`

Read-only preparation for the staging project (`alpha-staging`). Everything here
is run **against staging only**; nothing in this file touches production, and no
key belongs in this file or in a commit.

The pieces involved, so the steps are checkable:

| Piece | Where | What it decides |
| --- | --- | --- |
| Auth account | `auth.users` (Supabase Auth) | the login (email + password) |
| Role | `public.profiles.role` (`user_role` enum: `admin`, `editor`, `support`, `customer`) | staff or customer |
| MFA | `auth.mfa_factors` + the session's assurance level | `aal2` or refuse |
| The gate | `src/lib/auth/staff-check.ts` → `getStaffAccess()` | both of the above, in that order |
| The screens | `/[locale]/admin/mfa/enroll`, `/[locale]/admin/mfa/verify` | enrollment and challenge for staff at `aal1` |
| Surface | `src/lib/admin/surface.ts` + `src/proxy.ts` | whether `/admin` exists on this origin |

`profiles.role` is what the app reads, but the database enforces the same split
through `public.is_staff()` / `public.is_admin()`
(`supabase/migrations/20260501000001_rls_policies.sql:25`), so a wrong role is
not cosmetic: RLS and the capability matrix in `src/lib/admin/roles.ts` both
key off it.

> **This account must exist only on staging.** A staff account on production is
> a real administrator: it can read every order, change prices and stock, and
> see the audit log. Never run §2 or §3 against the production project, and
> delete the staging account when the test pass is over (§6).

---

## 0. Before you start

- Supabase Dashboard → the **staging** project (check the project ref against
  `STAGING_SUPABASE_URL` in `.env.staging.local`). If the ref does not match,
  stop — it is the wrong project.
- The staging database must already have **every** file in
  `supabase/migrations/` applied, in filename order (e.g. `supabase db push`
  against the staging project). This file does not apply migrations. The pieces
  the test pass needs are spread across them: `public.profiles` and
  `on_auth_user_created` from `20260501000000_initial_schema.sql`,
  `public.is_staff()` from `20260501000001_rls_policies.sql`,
  `public.check_rate_limit()` from `20260501000004_phase_a.sql` (the MFA rate
  limits in §3), the audit log and staff insert policies from
  `20260501000006_admin_dashboard.sql`, and the ledger RPCs from the
  `2026112*` files. A database with only the initial schema still signs in, but
  the dashboard sections fail and the limiter quietly falls back to per-process
  memory.
- You need the anon key and the service-role key **of staging** later, for the
  app. Keys are read from `.env.staging.local` / `.env.development.local`; they
  are never pasted into the SQL editor, this file, a commit, or a chat.
- An authenticator app on your phone (Google Authenticator, Microsoft
  Authenticator, 1Password, Authy…). Enrollment needs it once.

---

## 1. Create the Auth account (Dashboard, no SQL)

Supabase Dashboard → **Authentication → Users → Add user → Create new user**:

| Field | Value |
| --- | --- |
| Email | your staging address, e.g. `admin@staging.example.com` |
| Password | a fresh long password (password manager, staging only) |
| Auto Confirm User | **on** — otherwise the account cannot sign in until an email is confirmed, and the built-in mailer may not deliver |

Do **not** insert into `auth.users` by hand. The row needs the identity and the
hashed password that GoTrue writes; a hand-written row produces an account that
cannot log in.

The trigger `on_auth_user_created` →
`public.handle_new_user()` (`supabase/migrations/20260501000000_initial_schema.sql:271`)
already created the profile row, with `role = 'customer'` (hard-coded, not taken
from user metadata). That is why the account signs in but sees
"No dashboard access" until §2 runs.

---

## 2. Grant the role — one statement

Run in the staging SQL Editor. Replace the placeholder email; change nothing
else. **WRITES.**

```sql
insert into public.profiles (id, role, full_name)
select u.id, 'admin', coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), 'Staging admin')
  from auth.users u
 where lower(u.email) = lower('REPLACE_WITH_STAGING_EMAIL')
on conflict (id) do update
   set role = 'admin',
       full_name = excluded.full_name,
       updated_at = now();
```

- It is an upsert: re-running it is harmless, and it also repairs a profile that
  was left as `customer`.
- If the email is wrong the statement succeeds and inserts **nothing**. Confirm
  with the next block before moving on.
- `public.profiles` has no email column; the link is `profiles.id =
  auth.users.id`. The `profiles_insert_service_or_self` policy only lets a
  signed-in user insert **their own** row, and since
  `20260501000006_admin_dashboard.sql` only with `role = 'customer'`
  (`profiles_update_own` likewise refuses a role change unless a caller is
  already an admin); `handle_new_user` creates the row as `customer` too. So
  this promotion has to come from the SQL Editor (as `postgres`, which runs
  outside RLS) — an admin session through PostgREST is not needed and not used.

Verification — **READ-ONLY**:

```sql
select u.id, u.email, u.email_confirmed_at, u.last_sign_in_at, p.role, p.full_name
  from auth.users u
  left join public.profiles p on p.id = u.id
 where lower(u.email) = lower('REPLACE_WITH_STAGING_EMAIL');
```

Expected: exactly one row, `role = admin`, `email_confirmed_at` not null.

`npm run admin:promote -- <email>` does the same thing through the Auth admin
API, but it reads **`.env.local`** — which on this machine points at the
production project. Do not use it for staging. The SQL above is scoped by the
email you type and runs wherever you paste it, so paste it carefully.

---

## 3. MFA (aal2) — what the app requires and how you get there

### What the app requires

`src/lib/auth/staff-check.ts` asks Supabase for the **session's** assurance
level and decides on that:

| profile role | assurance read | current | next | result |
| --- | --- | --- | --- | --- |
| customer / no row | not asked | — | — | access denied (`role`) |
| staff | error / unknown | — | — | access denied (`mfa`) |
| staff | ok | `aal2` | any | dashboard |
| staff | ok | `aal1` | `aal2` | redirect → `/admin/mfa/verify` |
| staff | ok | `aal1` | `aal1` | redirect → `/admin/mfa/enroll` |

`currentLevel` is what this session proved; `nextLevel` is the highest level the
account is *eligible* for, which is how the gate knows whether a verified factor
exists at all. Staff on `aal1` never receive a session object — no dashboard, no
`/api/admin/*`, no server action, no staff invoice — they only receive the name
of the screen that finishes the sign-in. A customer is refused before MFA is
even read, so no non-staff account can reach the two screens.

Enrolling a factor is **not** enough on its own: every password sign-in creates
a new `aal1` session, and that session must be stepped up with a code.

### The two screens

| Route | Who is admitted | What it does |
| --- | --- | --- |
| `/[locale]/admin/mfa/enroll` | staff, `aal1`, **no** verified TOTP factor | calls `mfa.enroll({ factorType: 'totp' })`, shows the QR (data-URI SVG from Supabase) and the setup key as fallback, then `mfa.challenge` + `mfa.verify` with the 6-digit code |
| `/[locale]/admin/mfa/verify` | staff, `aal1`, **a** verified factor | `mfa.challenge` + `mfa.verify` with the code, then redirects into the dashboard |

Both live under the same surface guard as `/admin`: on the storefront origin
(`APP_SURFACE` unset) they answer a plain **404**, exactly like the dashboard
itself. They are plain forms driven by Next server actions, so they are
POST-only, carry the encrypted action id and are refused by Next when the
`Origin` header does not match the host.

Details worth knowing while testing:

- **Retry is built in.** Starting enrollment removes every unverified factor
  first, so reloading the page after an abandoned setup, or switching phones
  before the first code was accepted, leaves exactly one usable factor.
- **Rate limits.** A code attempt counts against `5 per 10 minutes per user`
  and `10 per 10 minutes per IP`, using the same `check_rate_limit` RPC as the
  order and login limits. Enrollment itself is capped at `5 per 15 minutes`.
  The limits are only shared when that RPC is reachable: it is called with the
  service-role key, and if the key or migration `...0004` is missing,
  `src/lib/rate-limit.ts` logs the error, falls back to a per-process
  in-memory counter and the numbers reset whenever the server restarts.
- **Nothing to learn from a failure.** A wrong code answers "that code was not
  accepted"; a session with no factor left answers "that setup is no longer
  valid. Start again."; an unreadable session or factor list answers "the code
  could not be checked". None of the three says whether an account, a factor or
  a secret exists, and the challenge id never leaves the server. A caller who is
  not admitted at all (customer, anonymous, already `aal2`) gets "this account
  cannot use this screen" instead.
- **Several devices work.** Every factor has its own secret, so the action
  challenges each enrolled factor in turn: a code from the phone, the backup
  device or the password manager's TOTP entry is accepted, and a wrong code is
  still reported as one generic failure.
- **No recovery codes, no SMS, no "remember this device".** Only TOTP, and a new
  code for every new session.
- **Nothing is stored by the app.** The secret and the QR are rendered from the
  enroll response and never written to a cookie, a file or a log line.

### The flow, end to end

1. Open `http://localhost:4890/en/admin` (see §4).
2. You are redirected to `/en/login?next=%2Fen%2Fadmin`. Sign in with the
   promoted account.
3. You land on `/en/admin/mfa/enroll`. Press **Start setup**.
4. Scan the QR with the authenticator app — or type the setup key it shows.
5. Enter the 6-digit code and submit. The action verifies it, the session
   becomes `aal2`, and you are redirected to the dashboard.
6. Sign out and back in: the same account now lands on
   `/en/admin/mfa/verify`. Enter a fresh code, and the dashboard opens.
7. Open `/api/admin/export/orders` (or any dashboard section) to confirm the
   upgraded session works beyond the page you landed on.

If you see the access-denied screen instead of a code form, read the reason:
"customer" copy means §2 did not take effect; the "could not confirm the second
factor" copy means Supabase could not report the assurance level at all (check
the project URL/keys in `.env.development.local` and the staging project status).

Factor state — **READ-ONLY**:

```sql
select u.email, f.factor_type, f.status, f.friendly_name, f.created_at
  from auth.mfa_factors f
  join auth.users u on u.id = f.user_id
 where lower(u.email) = lower('REPLACE_WITH_STAGING_EMAIL')
 order by f.created_at desc;
```

Expected after enrollment: one row, `factor_type = totp`, `status = verified`.
More than one `unverified` row means a setup was abandoned while a request was
in flight; the next **Start setup** clears it.

### Losing the phone (staging)

The break-glass procedure — dashboard removal of the factor, re-enrollment, and
the "never add a code path that skips MFA" rule — is in
`docs/ADMIN_SURFACE.md` §8. For staging, deleting the account (§6) and creating
it again is equally fine.

---

## 4. Run the app on port 4890 against staging

Next.js reads env files in this order in development: `.env.development.local`,
then `.env.local`, then `.env.development`, then `.env`. `.env.local` on this
machine holds the **production** project, so put the staging values in
`.env.development.local` (git-ignored, dev-only, and it wins over
`.env.local`). Production builds do not read it.

`.env.development.local` — the three Supabase values are the staging ones from
`.env.staging.local`; do not retype them, copy the values across. The names
differ, so map them:

| `.env.staging.local` name | `.env.development.local` name |
| --- | --- |
| `STAGING_SUPABASE_URL` | `NEXT_PUBLIC_SUPABASE_URL` |
| `STAGING_SUPABASE_ANON_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `STAGING_SUPABASE_SERVICE_ROLE_KEY` | `SUPABASE_SERVICE_ROLE_KEY` |

(`.env.staging.local` also holds `STAGING_TEST_PRODUCT_ID`, which only
`scripts/staging-e2e.mjs` uses. Next does not need it.)

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<staging-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<staging anon key>
SUPABASE_SERVICE_ROLE_KEY=<staging service-role key>

# Must match the port you serve on, otherwise email links and the OAuth
# callback point at localhost:4886.
NEXT_PUBLIC_SITE_URL=http://localhost:4890

# Serve the dashboard on this process. Without it every /admin path is a 404,
# by design (src/proxy.ts).
APP_SURFACE=admin

# Optional on a developer machine: pin the admin surface to one hostname.
# With APP_SURFACE=admin and no pin, the surface answers on whatever host
# reaches the port, which is only tolerated outside production
# (src/lib/admin/surface.ts:adminSurfaceAllowed).
# ADMIN_HOST=localhost
```

Then, from the repository root:

```bash
npm run dev:admin -- 4890
```

- `scripts/dev-admin.mjs` starts `npm run dev -- -p 4890` with
  `APP_SURFACE=admin` in the environment (set in Node, not on the shell
  command line, so it works on Windows too) and keeps the `predev` image scan.
  The port argument is the one documented by the script; the default without
  it is 4888.
- 4890 is also what `scripts/staging-e2e.mjs` expects for `E2E_APP_URL`
  (default `http://localhost:4890`), so scenario `l` can use the same process.
- Sign in at **`http://localhost:4890/en/admin`** — anonymous visitors are
  redirected to `/en/login?next=…`; sign in there and you land back on the
  dashboard, or on the MFA screen that account still needs (§3).
- If you edit `APP_SURFACE`, `ADMIN_HOST` or `NEXT_PUBLIC_SITE_URL`, restart the
  dev server: the first two are read per request, but the third is inlined at
  build time, and a running `next dev` may keep the old value.
- After moving route folders (the dashboard lives in `admin/(dashboard)/`), the
  generated types under `.next/` can still point at the old paths. If
  `npm run typecheck` reports missing `src/app/[locale]/admin/.../page.js`
  modules, run `npx next typegen` (or restart `next dev`) and check again.

Sanity checks:

| Check | Expected |
| --- | --- |
| `http://localhost:4890/en` | storefront renders (staging catalogue) |
| `http://localhost:4890/en/admin` while signed out | redirect to `/en/login?next=%2Fen%2Fadmin` |
| `http://localhost:4890/en/admin` with `APP_SURFACE` unset | plain `404 Not Found`, no login prompt |
| the same URL, and `/en/admin/mfa/enroll`, with a non-staff account | "No dashboard access" |
| staff, first sign-in, no factor | redirect to `/en/admin/mfa/enroll` |
| staff, factor enrolled, new sign-in | redirect to `/en/admin/mfa/verify` |
| signed in as admin **and** `aal2` | dashboard renders, nav filtered by role |

---

## 5. Helper scripts and which `.env` they read

| Script | Env file it reads | Safe against staging? |
| --- | --- | --- |
| `npm run admin:status` | `.env.local` (production here) | **No** — prints production accounts. Do not run it for staging |
| `npm run admin:promote -- <email>` | `.env.local` | **No** — would grant admin on production |
| `npm run admin:verify` | `.env.local` | **No** — reads production audit/history |
| `node scripts/staging-e2e.mjs <mode>` | `.env.staging.local` only, and it refuses if that URL equals the one in `.env.local` | Yes |
| `npm run dev:admin -- 4890` | `.env.development.local` → `.env.local` | Yes, if `.env.development.local` exists as in §4 |

For staging, the SQL in §2/§3 is the supported path; the npm admin scripts are
wired to `.env.local` and on this machine that is production.

---

## 6. When the test pass is over

Remove the account from staging so it cannot be reused, and confirm it is gone.
**WRITES** — optional, run only on staging:

```sql
delete from auth.users
 where lower(email) = lower('REPLACE_WITH_STAGING_EMAIL')
   and email is not null
returning id, email;
```

`public.profiles.id` references `auth.users(id) on delete cascade`, so the
profile row (and that role) go with it; `auth.mfa_factors` cascades with the
user as well. The `returning` clause is the receipt: one row deleted, or none.
Delete the TOTP entry from the authenticator app as well, and clear the staging
values out of `.env.development.local` if the machine is shared.

---

## 7. What this document could not verify

1. **The MFA screens have not been exercised against a live Supabase project.**
   They are covered by unit tests of the decision table and of the redirect
   validation, and by typecheck/lint, but no session was created, no factor was
   enrolled and no code was verified while writing this — the steps in §3 are
   the acceptance test for exactly that.
2. The staging project's actual state — whether the base migrations, the
   `user_role` enum and the `on_auth_user_created` trigger are present — was not
   queried; §0 only says what must be true.
3. The `auth.mfa_factors` column names (`factor_type`, `status`,
   `friendly_name`, `user_id`) are Supabase's schema, not this repository's;
   they can change between GoTrue versions. If the read-only select errors,
   list the columns instead of guessing.
4. Whether the staging project has email confirmation enabled and whether its
   mailer delivers. "Auto Confirm User" in §1 avoids the question entirely.
5. Nothing here was executed: no SQL was run, no account was created, no server
   was started.
