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
