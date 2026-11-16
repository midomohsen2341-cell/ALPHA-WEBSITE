# Paymob (Accept) sandbox integration — Alpha Solutions

This project implements Paymob behind the `PaymentGateway` interface (`src/lib/payments/types.ts`) with:
- `src/lib/payments/cod.ts` — Cash on Delivery (default, working)
- `src/lib/payments/paymob.ts` — card/Meeza/wallet via Paymob Accept (iframe/redirect)
- `src/app/api/payments/paymob/webhook/route.ts` — signed webhook (HMAC SHA-512) with **idempotent** processing

## Environment variables (server-side secrets; never commit)
```env
PAYMOB_API_KEY=            # Paymob dashboard API key
PAYMOB_HMAC_SECRET=        # HMAC secret for callback/webhook verification
PAYMOB_CARD_INTEGRATION_ID=
PAYMOB_MEEZA_INTEGRATION_ID=
PAYMOB_WALLET_INTEGRATION_ID=
PAYMOB_IFRAME_ID=
NEXT_PUBLIC_SITE_URL=https://your-domain.example
```

## Sandbox test steps
1. Create/configure a Paymob **test/sandbox** account and obtain the API key, HMAC secret, integration IDs, and iframe ID.
2. Set the env vars above in `.env.local` (local) or your host's secret store (production/sandbox). Restart the app.
3. In Paymob dashboard, configure the **Transaction processed callback** (webhook) URL to:
   `https://<your-public-url>/api/payments/paymob/webhook`
   For local testing, expose the app via a tunnel (e.g. ngrok/cloudflared) that serves the same Next.js app.
4. Ensure Supabase is configured and Phase 3 migrations are applied (`supabase/migrations/20260501000003_phase3_commerce.sql`), so orders/stock/payment_events exist.
5. Place an order in `/[locale]/checkout` selecting **Card / Meeza / Wallet**. The app creates a pending order and redirects to Paymob's iframe/payment page.
6. Complete payment using Paymob sandbox/test credentials/cards provided by Paymob.
7. Verify webhook handling:
   - `payment_events` gets a row with unique `(provider, event_key)` (idempotency).
   - `orders.payment_status` becomes `paid`, status becomes `confirmed` (if pending), `paymob_transaction_id` set.
   - Stock is decremented **once** via `commit_order_stock` (idempotent: `orders.stock_committed` prevents double deduction).
8. Retry/replay the same webhook payload (same transaction): the endpoint returns `{ ok: true, duplicate: true }` and **does not** deduct stock again.

## Security notes
- HMAC is verified using `PAYMOB_HMAC_SECRET` over Paymob's documented transaction field order (`verifyPaymobHmac`).
- Never expose `PAYMOB_API_KEY`/`PAYMOB_HMAC_SECRET` to the browser.
- Webhook processing is idempotent via `payment_events(provider, event_key)` unique constraint and `commit_order_stock`'s `stock_committed` flag.

## Limitations / follow-ups
- Meeza/wallet may require integration-specific payment key/flow details per your Paymob account; validate integration IDs and test each method in sandbox.
- Full production go-live requires Paymob live keys, verified callback URLs, and compliance review.
