# Paymob test-mode verification plan

Prepared 2026-11-27 on `feat/admin-mfa`. Scope: **test mode only**, no live
calls, no credentials anywhere in this file. Nothing here was executed against
Paymob; every claim about our code was read from the tree and every claim about
Paymob is cited to their documentation.

Legend: **READ-ONLY** = SELECTs only. No statement below writes anything.

---

## 1. What our code does today

| Where | Behaviour |
| --- | --- |
| `src/lib/payments/paymob.ts:22-88` | `createIntent`: `/auth/tokens` → `/ecommerce/orders` (`merchant_order_id` = our order number) → `/acceptance/payment_keys` → iframe URL. Billing fields are placeholders (`NA`) except name, email, phone. |
| `src/lib/payments/paymob.ts` | `paymobHmacFields` / `paymobHmacInput` / `verifyPaymobHmac`: SHA-512, hex, `PAYMOB_HMAC_SECRET`, 20 fields in Paymob's documented order, booleans as `"true"/"false"`, missing ⇒ `""`. `paymob.test.ts` pins the input string to Paymob's published sample. |
| `src/app/api/payments/paymob/webhook/route.ts` | Thin adapter: reads `hmac` from the `hmac` header, then `body.hmac`, then the `?hmac=` query parameter, and persists through a small Supabase-backed port. `GET` returns `{ok:true}` and does nothing — there is **no** response-callback handler. |
| `src/lib/payments/paymob-webhook.ts` | The decision logic, unit-tested with an in-memory port: HMAC check (**401**, nothing written), idempotency, order resolution, amount and currency comparison, refund/void/capture/authorization/pending handling. |
| `event_key` | `transaction:<id>:<outcome>`, outcome ∈ `success, failed, refunded, voided, capture, authorization, pending`, inserted into `payment_events` (unique `provider,event_key`); a duplicate returns `{ok:true,duplicate:true}` with **no** further writes. |
| Success | Order reference must resolve to **exactly one** order, and `amount_cents` / `currency` must equal `orders.total` (parsed to integer cents, no float maths) / `orders.currency`. Then: commit stock (ledger RPC or legacy `commit_order_stock`), set `payment_status='paid'`, `paymob_transaction_id`, `status='confirmed'` when it was `pending`, append history, send email. |
| Amount or currency mismatch | **Not** confirmed, not marked paid, no stock movement: the event is stored and the order gets `notes='manual_review:amount_mismatch …'` or `manual_review:currency_mismatch …` plus a history row; the response is still **200** so Paymob stops retrying. |
| Refund / void / capture / authorization / pending | Never the paid branch, never a stock movement (a Paymob refund does not return units — only the admin refund action does, with a reason): event stored, order flagged `manual_review:paymob_refund|paymob_void|paymob_capture|paymob_authorization|paymob_pending`, **200**. |
| `late_confirm` | Payment after the hold was released: stock sold, `notes='stock_confirmed_late:reservation_already_released'`. |
| Failure (`success:false`) | Release the hold (ledger on) and set `payment_status='failed'` only where it is still `pending`. |
| `payment_events.payload` | Allowlist only: transaction id, order id/merchant reference, amount, currency, success/pending/refunded/voided/capture/auth flags, refunded/captured amounts, timestamps, integration id, card type/brand. **No** customer name, phone or email, **no** masked PAN, **no** billing/shipping block, **no** payment-key claims. |

Consequences worth knowing before testing:

1. **No return/redirect URL is sent by the app.** Where the customer's browser
   lands after the iframe is whatever the integration/iframe is configured with
   in the Paymob dashboard.
2. **An ambiguous order reference is not resolved by guessing.** If the two
   references in one callback point at different orders, every candidate is
   flagged `manual_review:ambiguous_order_ref` and nothing is confirmed.
3. **A refund only ever flags.** Whether a refund happened at the Paymob
   dashboard or through their API, the parent transaction is re-delivered with
   `is_refunded: true`; the handler records `transaction:<id>:refunded` and asks
   a human to refund through `/admin/orders` (which writes `sale_return`).

## 2. HMAC status — verified against Paymob's own worked example

Paymob documents the transaction-callback HMAC at
<https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback>:
SHA-512, the secret from the dashboard, values concatenated in a **fixed**
20-field order, delivered as the `hmac` query parameter, hex-encoded.

Our field list matches that order exactly (`paymobHmacFields` in
`src/lib/payments/paymob.ts`), and `src/lib/payments/paymob.test.ts` pins the
input string to the sample below so any reorder fails the suite:

`amount_cents, created_at, currency, error_occured, has_parent_transaction, id, integration_id, is_3d_secure, is_auth, is_capture, is_refunded, is_standalone_payment, is_voided, order.id, owner, pending, source_data.pan, source_data.sub_type, source_data.type, success`

The same page publishes a sample transaction and the exact string it must
produce. Feeding that sample through our field list and stringification gives
the identical string, byte for byte:

```
1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue
```

That check covers the three things that usually break these integrations:
nested `order.id` / `source_data.*` lookups, booleans lowercased as strings, and
`amount_cents` rendered as an integer with no decimals.

Differences that are cosmetic, not bugs:

- Paymob delivers POST-callback HMAC as `?hmac=`. We also accept a header and a
  body field; that only widens what we tolerate, it does not weaken the check.
- `error_occured` is Paymob's spelling (one `r`); ours matches it on purpose.
- `timingSafeEqual` needs equal lengths and throws otherwise; our `catch`
  returns `false`, which is the same outcome the docs' length check produces.

## 3. Configure the TEST account (dashboard)

1. **Get test keys.** Paymob dashboard → *Developers* → *API keys*. Test and
   live keys are separate; use the test one. Copy it straight into the secret
   store — not into a file, not into chat.
2. **HMAC secret.** Dashboard → *Settings* → *Account settings* → **HMAC**
   (a long hex string). Test mode and live mode have **different** HMAC values;
   the test one only verifies test callbacks.
3. **Integration IDs (test copies).** *Developers* → *Payment integrations* →
   note the **test** integration ID for each method you want to exercise
   (Online Card, Meeza, Wallet). Do not use the live IDs with test keys.
4. **Iframe ID.** *Developers* → *iFrames* → the iframe configured for those
   integrations.
5. **Transaction processed callback** (this is the webhook):
   ```
   https://<public-host>/api/payments/paymob/webhook
   ```
   Method POST. This is the URL Paymob signs and delivers the transaction to.
6. **Transaction response callback** (browser redirect, GET):
   our app has no handler for it (`route.ts` GET returns `{ok:true}`), so point
   it at a page the customer can land on — e.g.
   `https://<public-host>/en/order-confirmation` — or at the webhook URL, which
   will answer 200 and do nothing. **Do not** expect the response callback to
   update any state; only the processed callback does.
7. Complete one full test flow within 30 days: Paymob stores sandbox
   transactions for 30 days.

## 4. Environment variable names

Names only — values live in the secret store. The server reads these
(`paymob.ts:6-10`, documented in `.env.example:42-47`):

| Name | Used for |
| --- | --- |
| `PAYMOB_API_KEY` | `/auth/tokens` |
| `PAYMOB_HMAC_SECRET` | callback verification |
| `PAYMOB_CARD_INTEGRATION_ID` | card payment key |
| `PAYMOB_MEEZA_INTEGRATION_ID` | Meeza payment key |
| `PAYMOB_WALLET_INTEGRATION_ID` | wallet payment key |
| `PAYMOB_IFRAME_ID` | iframe URL |
| `NEXT_PUBLIC_SITE_URL` | absolute links in the app |

`isPaymobConfigured()` (`paymob.ts:26-31`) requires the API key **and** the HMAC
secret, plus, for a non-COD method, an integration ID **and** the iframe ID.
Missing any of them makes checkout refuse the method rather than half-work.

For staging: Vercel project → *Settings* → *Environment Variables* (scope
**Preview**), or the local `.env.development.local` for a local run. Never put
these in a committed file.

## 5. Giving staging a public HTTPS URL for the callback

Paymob must reach the webhook over public HTTPS. Two workable options.

### Option A — a Vercel **preview** deployment of the storefront project

Point a preview at the staging Supabase project (preview-scoped env vars) and
use its `*.vercel.app` URL.

- Every preview URL is **public** — unlisted, not private. Anyone who learns it
  can reach the staging storefront and `/api` routes.
- **Deployment Protection** (Pro) answers unknown requests with an HTML login
  page, so Paymob's POST gets a redirect/401 and the HMAC never runs. Either
  turn protection off for that deployment or exempt
  `/api/payments/paymob/webhook`.
- A new commit produces a new URL, which must be re-entered in Paymob. Do the
  final recorded run on a deployment you will not redeploy.
- Keep the preview on **staging** credentials only. A preview wired to
  production would take real money through a public unlisted URL.

### Option B — a tunnel to a machine running the staging app

`cloudflared tunnel --url http://localhost:4890` (or ngrok) gives a temporary
HTTPS hostname for the dev server on port 4890.

- The URL changes on every restart, so re-enter it in Paymob each session.
- The machine must stay awake for the callback to land; a laptop sleeping
  mid-payment loses the callback (and the order stays `pending` until you
  re-deliver it from the dashboard).
- A tunnel exposes the **whole app**, not just the webhook, without any
  authentication of its own. The admin surface is still gated by the MFA/aal2
  check and the 404-on-storefront rule, but treat the URL as public: stop the
  tunnel when the session ends and never run one against production keys.

Recommendation: tunnel for iteration, then one Vercel preview run to record the
final evidence.

## 6. Scenarios and expected results

Use `INVENTORY_LEDGER=1` on the staging app for the ledger column. `R` = the
order's `order_number` (`AEG-YYYYMMDD-XXXXXX`).

| # | Scenario | Expected order row | Expected ledger | Expected `payment_events` |
| --- | --- | --- | --- | --- |
| 1 | **Success** — card, test credentials | `payment_status='paid'`, `status='confirmed'`, `paymob_transaction_id=<tx>`, `stock_committed=true` | `reserve` then `release` then `sale`, all quantity = units; `on_hand` −units, `reserved` 0; `products.stock` −units (once) | one row `transaction:<tx>:success` |
| 2 | **Declined** — bank refuses | `payment_status='failed'`, status unchanged (`pending`), `paymob_transaction_id=<tx>` | `reserve` then `release`; `reserved` back to 0 | one row `transaction:<tx>:failed` |
| 3 | **Duplicate delivery** — replay the same callback | unchanged | unchanged (no second `sale`) | still **one** row; response `{ok:true,duplicate:true}` |
| 4 | **Refund from the admin** (reason filled) | `status='refunded'`, `payment_status` unchanged by the app | one `sale_return`; `on_hand` and cache back to pre-order | unchanged |
| 5 | **Refund at Paymob only** (dashboard or API) | `payment_status` unchanged, `notes='manual_review:paymob_refund refunded_amount_cents=… tx=…'`, one history row | **no movement** (only the admin refund returns units) | one row `transaction:<tx>:refunded`; response `{ok:true,manual_review:'refunded'}` |
| 6 | **Late payment after hold expiry** — checkout, wait >30 min so pg_cron releases the hold, then pay | `payment_status='paid'`, `notes='stock_confirmed_late:reservation_already_released'`, `status='confirmed'` | `reserve` → `release` (cron) → `sale`; `late_confirm` in the RPC result, logged as a warning | one row `...:success` |
| 7 | **Amount mismatch** — re-deliver a signed callback whose `amount_cents` is not `round(orders.total*100)` | **not** confirmed: `payment_status` unchanged, `notes='manual_review:amount_mismatch callback_cents=… order_cents=… tx=…'` | unchanged | one row `transaction:<tx>:success`; response **200** with `manual_review:'amount_mismatch'` |
| 8 | **Currency mismatch** — signed callback with a different `currency` | **not** confirmed: `payment_status` unchanged, `notes='manual_review:currency_mismatch …'` | unchanged | one row; response **200** with `manual_review:'currency_mismatch'` |
| 9 | **Void callback** — void the transaction at Paymob | `payment_status` unchanged, `notes='manual_review:paymob_void tx=…'` | **no movement** | one row `transaction:<tx>:voided` |
| 10 | **Successful-but-pending callback** — `success:true` with `pending:true` | **not** confirmed, `notes='manual_review:paymob_pending tx=…'` | unchanged | one row `transaction:<tx>:pending` |

Scenarios 7–10 need a signed callback with altered or refund/void fields. Paymob
publishes a **Webhook Testing Tool**
(<https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/webhook-testing-tool>)
for exactly this; if the staging host only accepts signed traffic, the same
bodies can be replayed from a script that holds the test HMAC secret — never the
live one. Scenario 9 needs a real void (auth/capture transaction) at Paymob; it
cannot be forged by editing a payment callback, because `is_voided` is inside
the HMAC.

For scenario 6, stretch the wait instead of calling the RPC by hand: the point
is the scheduled sweep, and `docs/rollout/10-verify-cron.sql` shows whether it
ran.

The app logs `[paymob] late stock confirmation order=… tx=…` on success and
`[paymob] stock commit failed order=… tx=… error=…` when stock cannot cover a
successful payment (that order gets `notes='stock_commit_failed:<reason>:manual_review'`).

### READ-ONLY verification SQL (paste into the staging SQL Editor)

Replace `AEG-…` with the real order number.

```sql
-- READ-ONLY. Order + payment fields for one order.
select o.order_number, o.status, o.payment_status, o.paymob_transaction_id,
       o.paymob_order_id, o.stock_committed, o.shipping_cost, o.total, o.notes,
       o.created_at, o.updated_at
  from public.orders o
 where o.order_number = 'AEG-…';
```

```sql
-- READ-ONLY. Callbacks received for that order (one row per transaction+outcome).
select e.event_key, e.processed_at, e.order_id
  from public.payment_events e
 where e.order_id = (select id from public.orders where order_number = 'AEG-…')
 order by e.processed_at;
```

```sql
-- READ-ONLY. Every movement booked against the order, in order.
select m.created_at, m.type, m.quantity, m.reason, m.ref_type
  from public.stock_movements m
 where m.ref_id = (select id from public.orders where order_number = 'AEG-…')
 order by m.created_at;
```

```sql
-- READ-ONLY. Ledger level vs the products.stock cache for the ordered products.
select p.slug, l.on_hand, l.reserved, p.stock,
       (l.on_hand - l.reserved) as available
  from public.stock_levels l
  join public.products p on p.id = l.product_id
 where l.product_id in (
   select oi.product_id from public.order_items oi
    where oi.order_id = (select id from public.orders where order_number = 'AEG-…')
 )
 order by p.slug;
```

```sql
-- READ-ONLY. Expected cents for the amount check the handler now enforces.
select o.order_number, round(o.total * 100) as expected_amount_cents, o.currency
  from public.orders o
 where o.order_number = 'AEG-…';
```

```sql
-- READ-ONLY. Stored callback payloads: confirm no PII is kept
-- (no name, phone, email, pan, billing_data, shipping_data, payment_key_claims).
select e.event_key, e.payload
  from public.payment_events e
 where e.order_id = (select id from public.orders where order_number = 'AEG-…')
 order by e.processed_at;
```

## 7. Published test credentials

Only the values Paymob publishes at
<https://developers.paymob.com/paymob-docs/need-help/faq/test-credentials>
(re-checked 2026-11-27). Use them **only** with test-mode keys and test
integration IDs.

| Method | Field | Value |
| --- | --- | --- |
| Mastercard | Card number | `5123456789012346` |
| Mastercard | Cardholder / expiry / CVV | `Test Account` / `01/39` / `123` |
| Mastercard (2) | Card number | `5123450000000008` |
| Visa | Card number | `4111111111111111` |
| Mobile wallet | Wallet number | `01010101010` |
| Mobile wallet | MPIN / OTP | `123456` / `123456` |

Paymob's published list contains **success** data only. For scenario 2 there is
no official decline card on that page — either use a deliberately invalid CVV /
expiry and record what the sandbox actually does (some sandboxes still approve),
or ask Paymob support for a decline test card. Do not invent one and do not
assume an arbitrary number declines.

## 8. What this plan does not prove

- Nothing was called: no transaction, no callback, no HMAC computed against a
  live secret. The HMAC field list is verified against Paymob's sample string,
  not against a real delivery.
- Whether the staging deployment can receive POSTs at all (Deployment
  Protection, firewall) is untested.
- Refund behaviour at Paymob and whether their account sends a callback for
  refunds is unverified (their docs say it does: the parent transaction is
  re-delivered with `is_refunded: true`).
- The amount and currency checks, the refund/void/capture branches and the
  payload allowlist are covered by unit tests against Paymob's published sample
  (`src/lib/payments/paymob-webhook.test.ts`); no real delivery has exercised
  them yet.
- `payment_events.payload` now stores an allowlist only. Rows written **before**
  this change still hold the old body, including the masked PAN and customer
  name/phone; they are short-lived audit data, not a migration target here.
