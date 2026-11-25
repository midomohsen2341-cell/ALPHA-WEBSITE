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
- The staging database must already have the base migrations applied
  (`20260501000000_initial_schema.sql` at minimum, which creates
  `public.profiles` and its trigger). This file does not apply migrations.
- You need the anon key and the service-role key **of staging** later, for the
  app. Keys are read from `.env.staging.local` / `.env.development.local`; they
  are never pasted into the SQL editor, this file, a commit, or a chat.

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
  signed-in user insert **their own** row, and `handle_new_user` creates it as
  `customer`, so this promotion has to come from the SQL Editor (as
  `postgres`) — an admin session through PostgREST is not needed and not used.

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

## 3. MFA (aal2) — the part that has no UI yet

### What the app requires

`src/lib/auth/staff-check.ts:47-55` asks Supabase for the **session's**
assurance level and returns `false` for anything other than `aal2`:

```ts
const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
if (error) return false
return data?.currentLevel === 'aal2'
```

`getStaffAccess()` refuses before returning a session (`:81-86`), so a staff
account on an `aal1` session is treated exactly like a customer: `/admin` shows
the access-denied screen, `/api/admin/*` and every server action refuse, and the
staff invoice view refuses too. It fails closed: an error reading the level is
also a refusal.

Two consequences worth stating plainly:

- Enrolling a TOTP factor is **not** enough on its own. A password sign-in
  produces an `aal1` session; it has to be stepped up with a TOTP challenge in
  that same session.
- **This repository contains no enrollment screen and no challenge screen.**
  `grep -rn "mfa" src` finds only `staff-check.ts` and its tests; the login
  action (`src/lib/auth/actions.ts:56`) calls `signInWithPassword` and
  redirects. So today a freshly promoted staging admin can sign in and will
  then be refused by `/admin`, with copy that says the account "is signed in as
  a customer" (`messages/en.json` → `admin.accessDenied`) — which is
  misleading for the `mfa` case specifically.

That is a code gap, not a staging setup step, and it is the blocker for the
"two accounts, one with `aal1`, one with `aal2`" test in
`docs/INVENTORY_PHASE1.md` §0.6. Fixing it means adding a small screen; this
document only records what that screen has to do.

### What that screen must do (Supabase GoTrue endpoints)

Enrollment, once, with the account's own `aal1` access token:

| Step | Call |
| --- | --- |
| 1. sign in | `POST {STAGING_URL}/auth/v1/token?grant_type=password` — `{ "email": …, "password": … }` → `access_token`, `refresh_token` (`aal1`) |
| 2. enroll | `POST {STAGING_URL}/auth/v1/factors` — `{ "factor_type": "totp", "friendly_name": "staging admin" }`, `Authorization: Bearer <access_token>` → `id`, `totp.secret`, `totp.uri`, `totp.qr_code` |
| 3. challenge | `POST {STAGING_URL}/auth/v1/factors/{id}/challenge` → `{ "id": <challenge_id> }` |
| 4. verify | `POST {STAGING_URL}/auth/v1/factors/{id}/verify` — `{ "challenge_id": …, "code": "123456" }` → a **new** session whose `access_token` is `aal2` |

The `totp.secret` in step 2 goes into an authenticator app (or scan the `uri`);
from then on, every password sign-in needs steps 3–4 again, because each new
session starts at `aal1`.

In the app, those four calls are `supabase.auth.signInWithPassword`,
`supabase.auth.mfa.enroll({ factorType: 'totp' })`,
`supabase.auth.mfa.challenge({ factorId })` and
`supabase.auth.mfa.verify({ factorId, challengeId, code })` on the browser
client (`src/lib/supabase/client.ts`, `createBrowserClient`) — the same client
that writes the `sb-<project-ref>-auth-token` cookie the server reads, which is
why the challenge must run **in the browser session the app uses**: a `curl`
round-trip returns tokens to your terminal, not to the browser's cookie jar.

Endpoints above are placeholders for `{STAGING_URL}` and `{id}`;
`apikey: <staging anon key>` accompanies every call. Neither the URL nor the
key is written in this file.

Factor state — **READ-ONLY**:

```sql
select u.email, f.factor_type, f.status, f.friendly_name, f.created_at
  from auth.mfa_factors f
  join auth.users u on u.id = f.user_id
 where lower(u.email) = lower('REPLACE_WITH_STAGING_EMAIL')
 order by f.created_at desc;
```

Expected after enrollment: one row, `factor_type = totp`, `status = verified`.

Until a challenge screen exists, the only honest ways to exercise `/admin` on
staging are: (a) add that screen (small, one form: code → `mfa.verify`), or
(b) test the gate itself — sign in with the promoted account and confirm the
access-denied screen appears, which is the `aal1` half of the test and is worth
recording.

### Without MFA, nothing opens

An account with **no** verified factor reports `currentLevel = 'aal1'` and
`nextLevel = 'aal1'`. It cannot be stepped up and cannot reach `/admin`. If you
see "No dashboard access" for an account you just promoted, check the factor
list above before re-checking the role — both failures render the same screen.

---

## 4. Run the app on port 4890 against staging

Next.js reads env files in this order in development: `.env.development.local`,
then `.env.local`, then `.env.development`, then `.env`. `.env.local` on this
machine holds the **production** project, so put the staging values in
`.env.development.local` (git-ignored, dev-only, and it wins over
`.env.local`). Production builds do not read it.

`.env.development.local` — the three Supabase values are the staging ones from
`.env.staging.local`; do not retype them, copy them across:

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
  dashboard (or on the access-denied screen, see §3).
- If you edit `APP_SURFACE`, `ADMIN_HOST` or `NEXT_PUBLIC_SITE_URL`, restart the
  dev server: the first two are read per request, but the third is inlined at
  build time, and a running `next dev` may keep the old value.

Sanity checks:

| Check | Expected |
| --- | --- |
| `http://localhost:4890/en` | storefront renders (staging catalogue) |
| `http://localhost:4890/en/admin` while signed out | redirect to `/en/login?next=%2Fen%2Fadmin` |
| `http://localhost:4890/en/admin` with `APP_SURFACE` unset | plain `404 Not Found`, no login prompt |
| the same URL with a non-staff account | "No dashboard access" |
| Signed in as admin **and** `aal2` | dashboard renders, nav filtered by role |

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
profile row (and that role) go with it. The `returning` clause is the receipt:
one row deleted, or none. Delete the TOTP entry from the authenticator app as
well, and clear the staging values out of `.env.development.local` if the
machine is shared.

---

## 7. What this document could not verify

1. **No enrollment/challenge screen exists** in the repository (verified by
   reading `src/lib/auth/**` and grepping for `mfa`/`enroll`/`challenge`), so
   the `aal2` half of the flow is documented from Supabase's API contract, not
   from a successful run in this app.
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
