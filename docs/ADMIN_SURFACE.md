# Restricting the admin surface on Vercel

Research only: nothing in this document has been applied to the Vercel account,
and no code was changed for it. Every claim about Vercel is followed by the doc
it came from; where the docs do not say, that is stated instead of guessed.

The app already has a code-level guard that is independent of hosting:
`src/lib/admin/surface.ts` reads `APP_SURFACE` (and optional `ADMIN_HOST`) per
request, and every `/admin` page, `/api/admin/*` route and the proxy answer
**404** unless the deployment is marked as the backoffice. The question below is
what to add *in front of* the app, so that a stranger cannot even reach the login
form of the admin deployment.

---

## 1. Two Vercel projects from the same repository?

**Yes.** Vercel's project model explicitly supports several projects sharing one
Git repository: *"When using a monorepo, you can connect multiple projects to one
repository and assign each project its own root directory and build settings"*,
and each project has its own domains and environment variables
(<https://vercel.com/docs/projects>, section *Platforms and independently
deployed applications*; the same page describes a project as deploying an
application "from a single Git repository", with its own Git connection and
settings).

Practically, for this repo:

- Project A (storefront): Root Directory = repo root, production domain
  `alpha-eg.com`, `APP_SURFACE` empty.
- Project B (backoffice): Root Directory = repo root as well, production domain
  `admin.alpha-eg.com`, `APP_SURFACE=admin`, `ADMIN_HOST=admin.alpha-eg.com`,
  and its own `NEXT_PUBLIC_SITE_URL`.
- Both import the same GitHub repo; each keeps its own env vars, domain,
  Deployment Protection and firewall rules.

Two operational consequences the docs imply but do not spell out for the
same-root case:

- Each project builds every push unless you restrict it: set the **Production
  Branch** per project and/or use *Ignored Build Step* so the admin project only
  redeploys when admin code changes, otherwise every storefront commit bills two
  builds.
- The two projects are independent deployments of the same commit; keep them on
  the same commit deliberately (same production branch), or the admin shell and
  the database schema the storefront writes can drift.

---

## 2. What Pro gives you on the admin domain

Vercel's access control is split between **Deployment Protection** (platform
authentication in front of a deployment) and the **Firewall/WAF** (rules on
request attributes). They behave differently on a production domain, which is
the crux here: `admin.alpha-eg.com` will be a *production domain* of the admin
project, not a preview URL.

| Mechanism | Available on Pro | Applies to a production domain? | Notes |
| --- | --- | --- | --- |
| **Vercel Authentication** | Yes, included on every plan | Yes, with scope **All Deployments** | Visitors must sign in with a Vercel account that has access to the project. Since 9 Sep 2026 protecting production this way is free on all plans (previously an add-on). Good fit: only the owner's Vercel account gets in. |
| **Standard Protection** (default scope) | Yes | **No** — it protects every deployment *except* production domains | Useful for previews, not for the admin domain. |
| **Password Protection** | Yes — **$20 per month per protected project** (included at team level on Enterprise; not available on Hobby) | Yes, but only with scope **All Deployments** | Shared password, no per-user identity. Prefer Vercel Authentication for a one-person admin. |
| **Trusted IPs** (IP allow-list) | **No — Enterprise only** | Yes on Enterprise (scope "Production Deployments") | The only mechanism that is a real allow-list rather than a deny-list. |
| **WAF IP blocking** | Yes, all plans — up to **40 entries** on Pro (10 Hobby, 250 Enterprise) | Yes | Deny-list: you block the addresses you name. Each rule takes a **Host** field, so it can target the admin domain specifically. Changes are published to the production deployment. |
| **WAF custom rules** | Yes, all plans — up to **40 rules** on Pro (3 Hobby, 250 Enterprise) | Yes, and the rule can be scoped by condition (the docs' Trusted IPs mapping uses `Domain Environment = Production Domains` / `Environment = Preview`) | Can match path, IP, country, ASN, user agent, cookie; actions: log, deny, challenge, bypass, redirect, rate limit. Path matching is what makes `/admin`-only rules possible. |
| **OWASP managed ruleset** | **No — Enterprise** | — | Not needed for this use case. |
| **Passport** (identity provider auth) | **No — Enterprise** | — | — |

What this means for the admin deployment, cheapest first:

1. **Vercel Authentication, scope All Deployments** — free, no DNS work, and the
   strongest identity check Vercel offers on Pro. The login is a Vercel account,
   not the app's own admin account, so it sits *in front of* the existing MFA
   (aal2) requirement rather than replacing it.
2. **Password Protection ($20/project/month)** only if someone without a Vercel
   account must reach the admin — a shared password is weaker than the Vercel
   login and can be shared by mistake.
3. **WAF custom rule** to additionally deny or challenge `/admin*` from
   unexpected countries, or an IP block rule per host — defence in depth, not a
   substitute for authentication, because a deny-list cannot express "only these
   IPs".
4. **Trusted IPs / Only Production Deployments scope** require **Enterprise**;
   that is the only route to a genuine IP allow-list on a production domain.

The docs do not state that WAF rules can be limited to preview or production
alone; what they *do* provide is a condition on the domain environment, which is
the documented way to target production domains
(<https://vercel.com/docs/vercel-firewall/vercel-waf/trusted-ips> — "Match the
Trusted IPs deployment scope" table).

---

## 3. Alternative: Cloudflare in front of Vercel

Technically possible — but Vercel's own guidance is to connect directly:
*"We recommend connecting directly where possible, but you can place a proxy in
front of Vercel. An external proxy introduces security, caching, and operational
tradeoffs"* (<https://vercel.com/kb/guide/can-i-use-a-proxy-on-top-of-my-vercel-deployment>).

The warnings in that guide that matter here:

- **Reduced security visibility.** The proxy's egress IPs become the client IPs
  Vercel sees, so Vercel's DDoS mitigation and bot detection lose the signals
  they use, and attack traffic still reaches the project.
- **Bot Protection managed ruleset does not work** behind a reverse proxy, even
  with Verified Proxy enabled — legitimate visitors can get repeated challenges.
- **Client IP and geolocation change** unless Verified Proxy (Enterprise
  onboarding) is configured with trusted ranges and the original-client-IP
  header.
- **Direct deployment URLs stay reachable.** The guide is explicit: *"Verified
  Proxy does not block direct access"* — so `*.vercel.app` URLs bypass anything
  you do at Cloudflare unless separately restricted.
- **TLS pitfalls:** Cloudflare **Full (strict)** with a valid origin certificate;
  Flexible mode causes a redirect loop (Cloudflare → HTTP → Vercel → HTTPS →
  again). Cloudflare Origin CA certificates may be rejected by browsers when
  connecting directly.
- Wildcard domains need DNS validation; uploaded custom certificates are **not**
  auto-renewed.
- Using Cloudflare as **DNS only** (no proxy) is fully supported and is the
  recommended way to keep Cloudflare in the picture.

Net: Cloudflare in front of `admin.alpha-eg.com` could add Cloudflare Access
(SSO/allow-list), but it buys that at the cost of Vercel's own visibility, plus a
second place where a misconfiguration can expose or lock out the admin. For a
single admin domain, Vercel Authentication is simpler and has no such tradeoff.

---

## 4. Comparison

Prices are the ones stated in the docs; anything not stated is marked
**unconfirmed** rather than estimated.

| Option | Protection | Approximate cost (per docs) | Complexity |
| --- | --- | --- | --- |
| Vercel Authentication, **All Deployments** (admin project) | Vercel account login required for every URL of the project, including the production domain | **Included on all plans** (free for production since 09-2026) | Low — two clicks in Project → Security → Deployment Protection; second Vercel project needed if the storefront must stay public |
| Password Protection, All Deployments | One shared password for the whole deployment | **$20 / project / month** on Pro; included at team level on Enterprise; not on Hobby | Low, but shared secret, no audit of who entered |
| Standard Protection (Vercel Authentication, default scope) | Previews only; production domain stays public | Included | Low — fine for previews, **does not protect the admin domain** |
| WAF custom rule (deny/challenge on path/country/IP) + IP block entries | Deny-list, no identity; cannot express "only my IPs" | Included on all plans (Pro: 40 rules, 40 IP blocks). Firewall rate-limit requests billed after 1M/month on Pro — exact per-request price **unconfirmed** | Medium — rules must be written per path/host and reviewed; easy to lock yourself out if you deny by country |
| Trusted IPs / Only Production Deployments scope | True IP allow-list, per deployment scope | **Enterprise only**; plan price **unconfirmed** | Medium — needs static egress IPs for the admin users |
| Cloudflare (Access / WAF) in front of Vercel | Whatever Cloudflare Access enforces, plus Cloudflare's WAF | Plan price **unconfirmed**; Cloudflare Access pricing **unconfirmed** | High — proxying, TLS mode, DNS migration, lost client IPs, direct `*.vercel.app` URLs still reachable |
| Cloudflare **DNS only** + Vercel Authentication | Vercel Authentication is the actual gate | Included | Low — recommended combination if Cloudflare must manage DNS |

**Recommendation (for approval, nothing applied):** create the backoffice as a
second Vercel project on `admin.alpha-eg.com` with `APP_SURFACE=admin` and
`ADMIN_HOST=admin.alpha-eg.com`, enable **Vercel Authentication with All
Deployments** on it, leave the storefront project public with Standard
Protection for previews, and keep the app's own `aal2` gate as the second layer.
Revisit Trusted IPs only if the requirement becomes "office network only", which
means Enterprise.

---

## 5. Step-by-step: create the admin project

Click-by-click for the recommendation above. **Documentation only — none of it
has been performed, no deploy is triggered by reading it.** Labels are the
dashboard ones described in the Vercel docs listed at the end; Vercel renames UI
items occasionally, so if a label is missing, the linked doc is authoritative.

### Before you start (have these ready)

- Vercel **Pro** team with the storefront project already imported.
- GitHub access to `midomohsen2341-cell/ALPHA-WEBSITE`; production branch is
  **`master`** in this repo.
- DNS access for `alpha-eg.com` (add one `CNAME` record).
- The Supabase project URL, anon key and service-role key.
- One `ORDER_TOKEN_SECRET` value, **identical to the storefront's** (the admin
  opens order links the storefront signed; a different secret breaks every one
  of them).

Names used below: project **`alpha-eg-admin`**, domain
**`admin.alpha-eg.com`**.

### Step 1 — Import the repository as a second project

1. Open <https://vercel.com/dashboard> and select the team.
2. Top right, **Add New…** → **Project**.
3. Under **Import Git Repository**, find `ALPHA-WEBSITE` → **Import**.
   If the repo is not listed: **Adjust GitHub App Permissions** (or *Configure
   GitHub App*), grant the repository, come back and refresh.
4. On the **Configure Project** screen:
   - **Project Name**: `alpha-eg-admin`
   - **Framework Preset**: should auto-detect **Next.js** — leave it.
   - **Root Directory**: leave the default `./` (the app is the repository
     root). Only press **Edit** if a subdirectory was detected.
   - **Build and Output Settings**: leave every override **off**. The Next.js
     preset supplies `next build` and the output directory; `vercel.json`
     already pins the function region.
   - **Environment Variables**: expand it and add the variables from Step 3
     now. The **first deployment builds with the Production environment
     variables**, and `NEXT_PUBLIC_*` is inlined at build time, so a variable
     added afterwards needs a redeploy.
5. Click **Deploy** and wait for the first deployment.

> What this creates immediately: a public `alpha-eg-admin-*.vercel.app` URL.
> It is not protected yet. Do Step 4 **before** adding the domain in Step 5, so
> `admin.alpha-eg.com` is never reachable unprotected.

### Step 2 — Project settings

1. **Settings → Build and Deployment**
   (<https://vercel.com/d/…/settings/build-and-deployment>):
   - Scroll to **Root Directory** → confirm it is empty/`./` → **Save**.
   - Scroll to **Node.js Version** → select **24.x** (matches `engines.node`
     `24.x` and `.nvmrc`; Next.js 16 needs 20.9+).
2. **Settings → Environments**, open the **Production** environment, then
   **Branch Tracking** → set the branch to **`master`** → **Save**. (Vercel
   would already default to `master` because the repo has no `main`; confirm it
   rather than assume.)
3. Leave **Skip deployment** under Root Directory **off** unless you accept that
   the admin deployment can lag behind the storefront. Both projects build every
   push by default, which costs two builds per commit but keeps the admin shell
   and the database writes on the same commit.

### Step 3 — Environment variables

**Settings → Environment Variables** (<https://vercel.com/d/…/settings/environment-variables>)
→ **Add New** (or **Import .env**) once per variable. Mark every secret with the
**Sensitive** toggle. Scope: **Production** for all of them; **Preview** too if
you want preview admin builds to work, **Development** only locally.

| Key | Value | Environments | Why |
| --- | --- | --- | --- |
| `APP_SURFACE` | `admin` | Production, Preview, Development | The surface guard: turns `/admin` and `/api/admin/*` on for this deployment |
| `ADMIN_HOST` | `admin.alpha-eg.com` | Production, Preview | Extra pin: admin answers only on that hostname. Bare host — no `https://`, no path, no port (the code strips them, but keep it clean) |
| `NEXT_PUBLIC_SITE_URL` | `https://admin.alpha-eg.com` | Production | Build-time: canonical URLs and the post-login redirect target |
| `NEXT_PUBLIC_SUPABASE_URL` | same as storefront | Production, Preview | Public value |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same as storefront | Production, Preview | Public value |
| `SUPABASE_SERVICE_ROLE_KEY` | same as storefront | Production | Admin reads/writes and exports bypass RLS. Acceptable **only because** this project is protected in Step 4 — never add it to the storefront's Preview environment |
| `ORDER_TOKEN_SECRET` | **same as storefront** | Production | Verifies the order links customers were given; a different value 404s every one |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_ORDER_EMAIL` | same as storefront | Production | Status emails sent from admin actions. Note these link to `NEXT_PUBLIC_SITE_URL`, i.e. the admin domain behind Vercel Authentication — fine for owner alerts, but customer-facing mail (order confirmation) is sent by the storefront's webhook and must keep pointing there |

Leave `PAYMOB_*` **out** of the admin project: it never creates a payment
intent, and fewer live secrets in a second project is the point. After adding or
changing any `NEXT_PUBLIC_*` value, trigger a new deployment (Deployments →
**Redeploy**), because those are baked into the build.

### Step 4 — Protect the whole project (before the domain)

1. **Settings → Deployment Protection**
   (<https://vercel.com/d/…/settings/deployment-protection>).
2. **Protection Method**: select **Vercel Authentication**.
3. **Protection Scope**: select **All Deployments** — this is the one that covers
   the production domain and the `*.vercel.app` URL. The default,
   *Standard Protection*, protects previews only and would leave
   `admin.alpha-eg.com` public.
4. **Save**. No add-on or extra charge is required for Vercel Authentication with
   All Deployments.
5. Optional but recommended: on the **storefront** project, keep *Standard
   Protection* with Vercel Authentication so storefront previews are not public
   either (the storefront production domain stays open, as a shop needs).

What this means: visitors must sign in with a Vercel account that has access to
the team **before** the app is reached; application-level login still runs
afterwards, so the `aal2` MFA requirement in the app is the second gate, not the
only one. It also protects `/api/*` on this project — which is why the Paymob
callback must stay on the storefront domain.

### Step 5 — Add the admin domain

1. **Settings → Domains** → **Add** → enter `admin.alpha-eg.com` → **Add**.
2. Vercel shows the DNS record to create (a `CNAME` for the `admin` host to the
   value it displays — use exactly what the dashboard shows).
3. At the DNS provider for `alpha-eg.com`, create that `CNAME`.
4. Return to the Domains page and wait for **Valid Configuration**; the
   certificate is issued automatically.
5. Confirm the storefront project does **not** also list `admin.alpha-eg.com`
   under its own Domains.

### Step 6 — Storefront side stays closed

On the **storefront** project: `APP_SURFACE` empty (or unset) and `ADMIN_HOST`
unset, then redeploy if you changed them. With those values the proxy answers
**404** — not a redirect, not a login page — for `/en/admin`, `/ar/admin` and
`/api/admin/*`.

### Step 7 — Supabase auth for the new origin

In the Supabase dashboard: **Authentication → URL Configuration** → add
`https://admin.alpha-eg.com/**` to **Redirect URLs** (keep the storefront domain
as **Site URL**). Admin accounts themselves still need the staff role; that is
unchanged by this project.

### Step 8 — Verify (read-only, no deploy)

| Check | Expected |
| --- | --- |
| `https://admin.alpha-eg.com/en/admin` signed out | Vercel sign-in page first (Deployment Protection) |
| Same URL after Vercel sign-in, signed out of the app | The app's own admin login page |
| `https://admin.alpha-eg.com/en` | Storefront renders (this project serves the whole app); it is still behind Vercel Authentication |
| `https://alpha-eg.com/en/admin` | **404** |
| `https://alpha-eg.com/api/admin/export/orders` | **404** |
| The admin project's `*.vercel.app` URL | Blocked by Deployment Protection; with protection off it would 404 the admin paths because of `ADMIN_HOST` |
| Response headers on the admin domain | `X-Frame-Options: DENY`, `nosniff`, the report-only CSP — from `next.config.ts`, unchanged |

### Rollback

Nothing here touches the storefront. To undo: remove the domain in
**Settings → Domains**, set Deployment Protection back to **None** (or delete the
project). Deleting the project does not affect the repo or the storefront
project.

## 6. Login throttling and audit logging (proposal — nothing here is implemented)

The login action is shared by the storefront and the dashboard, and nothing
records a refused login or a refused dashboard entry. This section is the plan
only: no code, no migration and no Supabase change was made for it.

### What exists today

Read from `src/lib/auth/actions.ts`, `src/lib/rate-limit.ts`,
`src/lib/auth/staff-check.ts` and `src/lib/admin/audit.ts`:

| Piece | Current behaviour |
| --- | --- |
| Login limit | `signInAction` calls `rate('auth_signin')` → one bucket per **IP hash**, **8 attempts / 10 minutes**. No per-email key, and the storefront and the dashboard share the same bucket |
| Storage | `check_rate_limit` RPC in Supabase (shared across instances); falls back to a per-process `Map` when the RPC errors or Supabase is unconfigured |
| Failure response | every bad password returns the same `{ error: 'invalid' }` — no hint whether the email exists |
| Admin entry | no separate route: the dashboard redirects to `/{locale}/login?next=/{locale}/admin`, so an admin signs in through the same action and the same 8/10min bucket |
| Role gate | `getStaffAccess()` reads `profiles.role` with the user's own session and additionally requires **aal2** (verified TOTP). A staff account without a factor is refused with `reason: 'mfa'` |
| Audit | `logAdminAction(session, entry)` inserts into `public.admin_audit_log` **with the staff member's own session**; the RLS insert policy is `is_staff() and actor_id = auth.uid()`. It is only called after a successful, authorized staff mutation |

Consequences worth naming: 8 attempts per 10 minutes is generous for a
dashboard; storefront noise and admin attempts share one bucket (a burst on the
shop can lock the owner out, and vice versa); an IP-only key does not slow a
distributed attempt; and **neither a refused login nor a refused dashboard entry
is recorded anywhere** — the only trace is a 401 or a redirect.

### Proposal A — a narrower limit for the admin entry

1. Leave the existing IP bucket for the storefront exactly as it is.
2. In `signInAction`, after parsing, look at the already-validated `next`
   target. When it starts with `/{en|ar}/admin`, apply a **second, narrower
   bucket** — e.g. `admin_signin:<ip-hash>` at **3 attempts / 10 minutes** —
   and return the same `{ error: 'rate' }` the form already renders.
3. Optionally add a **per-email soft gate** next to it
   (`admin_signin_email:<sha256(lower(trim(email)))>`, e.g. 5 / 30 min). The IP
   bucket stays the hard gate.

| Risk | Mitigation to decide on |
| --- | --- |
| A staff member mistypes three times and locks themselves out for 10 minutes | Keep the window short, document the wait, and say how long remains (the limiter already returns `retryAfterSec`) |
| Anyone who knows the owner's email can lock that account's login attempts (targeted DoS) | The email gate only **delays** sign-in, it never disables the account, and the source IP is blocked too — accept the trade, or drop the email gate |
| Case/whitespace variants become separate keys | Normalize before hashing (`trim().toLowerCase()`) |
| The per-instance in-memory fallback weakens the limit across serverless instances | Already true today; on the admin project Supabase is always configured, so the RPC path is the real one — state it rather than pretend otherwise |
| A shared bucket keeps coupling the two surfaces | The new key is separate, so storefront traffic never consumes the admin limit |

### Proposal B — record refused logins and access-denied

The table (`supabase/migrations/20260501000006_admin_dashboard.sql`) is
`public.admin_audit_log(id, actor_id, actor_email, actor_role, action,
target_table, target_id, summary, before, after, created_at)` with
`actor_id`/`actor_role`/`summary` nullable and `target_table` **not null**.
RLS: staff may insert only rows where `is_staff()` **and**
`actor_id = auth.uid()`; only admins may select; there is no update or delete
policy, so the table is append-only by construction.

That makes the two events impossible to write with the caller's session:

- a **refused login** has no session at all (anonymous);
- **access-denied** is a signed-in *customer* (or staff without aal2), so
  `is_staff()` is false and the insert is refused.

Two ways to close it, both needing a decision:

1. **Service-role insert** (`createAdminClient`) from the login action and the
   admin layout, with `actor_id = null`, `actor_role = null`,
   `action = 'admin.login.rejected' | 'admin.access.denied'`,
   `target_table = 'profiles'` and a summary of `reason` + hashed IP — never a
   password, never a raw IP. The admin project already carries
   `SUPABASE_SERVICE_ROLE_KEY` (Production only), so no new secret is needed.
2. **A `security definer` RPC** (`log_admin_security_event(...)`) granted to
   `anon`/`authenticated` with a fixed argument shape. The login path never
   touches the service-role key, but it adds a privileged function any
   anonymous caller can reach.

| Risk (both options) | Note |
| --- | --- |
| Write amplification | Every failed password becomes a row, and the attacker controls that volume. The table has no delete policy, so growth is permanent and needs a retention job — a migration |
| PII in an append-only table | Raw emails would live forever; store a hash, or accept it and document retention |
| Service-role key on a request path | It already exists in this project, but letting attacker-controlled text reach `summary`/`before` (jsonb) is a new injection surface — keep the shape fixed, never dump the payload |
| An anonymous-callable definer RPC | Must validate arguments, cap sizes and be rate-limited itself, or it becomes the amplification tool |
| `actor_id = null` means "unknown actor" | Correct for a refused login, and the schema allows it; never invent a fake actor |

**Cheaper alternative, worth considering first:** keep `admin_audit_log` for
authenticated staff actions only, and record refused logins as a structured
`console.warn` line (reason, hashed IP, timestamp) in the platform logs. No
migration, no PII table, no service-role write on an unauthenticated path — at
the cost of no dashboard view.

**Recommendation (for approval, not implemented):** Proposal A in full
(3 attempts / 10 min, plus the optional email gate), and for Proposal B log
**access-denied only** through the service-role insert — low volume, real signal
(a customer probing the dashboard, or a staff password used without the second
factor) — while refused logins stay in the platform log.

## Sources

- Projects, multiple projects per repository, per-project domains and env:
  <https://vercel.com/docs/projects>
- Deployment Protection methods, scopes and what they cover:
  <https://vercel.com/docs/deployment-protection>
- Deployment Protection availability and pricing per plan:
  <https://vercel.com/docs/deployment-protection/usage-and-pricing>
- Production deployments protected by Vercel Authentication at no cost (changelog,
  2026-09-09):
  <https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan>
- Password Protection, including how to protect a production domain:
  <https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/password-protection>
- Trusted IPs (Enterprise) and the Firewall conditions that reproduce each
  protection scope: <https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/trusted-ips>
- Vercel WAF limits per plan (custom rules, IP blocks, OWASP, account-level
  blocking): <https://vercel.com/docs/vercel-firewall/vercel-waf>
- WAF IP blocking (per-host rules, published to production):
  <https://vercel.com/docs/vercel-firewall/vercel-waf/ip-blocking>
- WAF custom rules (actions and immediate effect):
  <https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules>
- Cloudflare / reverse proxies in front of Vercel (warnings, Verified Proxy,
  Bot Protection limitation, TLS modes, direct URLs still reachable):
  <https://vercel.com/kb/guide/can-i-use-a-proxy-on-top-of-my-vercel-deployment>
- Vercel plan feature tables (custom rules, IP blocking, WAF rate-limit
  billing): <https://vercel.com/pricing>
- Root Directory, Node.js Version and build settings, step by step:
  <https://vercel.com/docs/builds/configure-a-build>
- Changing the production branch (Settings → Environments → Production →
  Branch Tracking): <https://vercel.com/docs/git#production-branch>
- Adding a custom domain and its DNS records:
  <https://vercel.com/docs/domains/working-with-domains/add-a-domain>
- Deployment Protection settings location, methods and scopes (All Deployments
  covers production domains, no add-on for Vercel Authentication):
  <https://vercel.com/docs/deployment-protection>
- Environment variables UI, per-environment scoping and the Sensitive toggle:
  <https://vercel.com/docs/environment-variables/managing-environment-variables>
- First deployment uses the Production environment variables:
  <https://vercel.com/docs/deployments/environments>
