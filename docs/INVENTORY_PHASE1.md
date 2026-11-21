# المرحلة 1 — المخزن والـ ledger

> **الفرع:** `feat/inventory-ledger` · **التاريخ:** 20 نوفمبر 2026
> **المرجع:** `docs/BACKOFFICE_PLAN.md` (المرحلة 0 و1، §2 المخزون، §6 الأمان).
> **القاعدة:** مفيش SQL بيتنفّذ من هنا. الـ migrations ملفات على القرص، والمستخدم هو اللي بيطبّقها على staging.

---

## 0. baseline — جرد `products.stock` قبل أي تعديل

### 0.1 التعريف

```sql
-- supabase/migrations/20260501000000_initial_schema.sql:72
stock int not null default 0 check (stock >= 0)
```

`stock` **int** (مش numeric). الـ ledger الجديد بيستخدم `numeric(14,3)` للكميات، والكاش هيفضل int — التفاصيل في 0.5.

### 0.2 كل مكان بيقرأ `products.stock`

| # | الملف | السطر | إيه بيقرأ |
|---|---|---|---|
| 1 | `src/lib/data/catalog.ts` | 63, 95, 134 | `Product.stock` + `PRODUCT_SELECT` — المسار الأساسي للمتجر |
| 2 | `src/app/[locale]/(site)/products/[slug]/page.tsx` | 126, 167–169, 180–185, 220, 314 | `stockState()` → badge + `schema.org/availability` + `maxQuantity` |
| 3 | `src/components/cart/AddToCartButton.tsx` | 20 | `stock <= 0` → زر معطّل |
| 4 | `src/lib/commerce/cart.ts` | 12–14, 35–36 | `clampQty()` و`validateStock()` |
| 5 | `src/components/cart/CartProvider.tsx` | 98, 102, 114 | clamp |
| 6 | `src/app/[locale]/cart/CartPageClient.tsx` | 32, 40, 48 | تحذير "المتاح N فقط" |
| 7 | `src/lib/commerce/actions.ts` | 114, 131, 181 | `resolveItems()` + `validateStock()` جوه `placeOrder` |
| 8 | `src/lib/admin/queries.ts` | 109 (`lte('stock', 5)` مثبّت)، 288 (`lte('stock', threshold)`) | Overview + `listLowStock` |
| 9 | `src/app/[locale]/admin/products/page.tsx` | 169 (`product.stock <= 5` مثبّت) | لون/بادج |
| 10 | `src/app/[locale]/admin/inventory/page.tsx` | 59, 65, 82 | عرض + تحرير |
| 11 | `src/lib/admin/product-export.ts` | 19, 35, 64 | عمود `stock` في التصدير |
| 12 | `supabase/seed/seed.mjs` | 150 | بذرة أولية |

**النتيجة:** 12 موضع قراءة. ولا واحد منهم محتاج يتغيّر في هذه المرحلة — ده سبب اختيار `products.stock` كـ**كاش مشتق** بدل حذفه (الخطة §2.1 خيار A).

### 0.3 كل مكان بيكتب `products.stock`

| # | الملف | السطر | نوع الكتابة |
|---|---|---|---|
| 1 | `src/lib/admin/actions.ts` — `saveProductAction` | 193 (`stock: v.stock`)، 206 (update)، 219 (insert) | قيمة مطلقة من الفورم |
| 2 | `src/lib/admin/actions.ts` — `duplicateProductAction` | 288 (`stock: source.stock`) | نسخ رصيد المصدر |
| 3 | `src/lib/admin/actions.ts` — `updateStockAction` | 316, 332 | قيمة مطلقة |
| 4 | `src/lib/admin/actions.ts` — `importProductCsvAction` | 730, 738, 749–750 | قيمة مطلقة من CSV |
| 5 | `supabase/migrations/20260501000003_phase3_commerce.sql` — `commit_order_stock` | 192–193 | `stock = stock - qty` |
| 6 | `src/lib/commerce/actions.ts` — `placeOrder` (COD) | 230 | بينادي `commit_order_stock` |
| 7 | `src/app/api/payments/paymob/webhook/route.ts` | 62 | بينادي `commit_order_stock` |

**النتيجة:** 7 مواضع كتابة. الأربعة الأولى (الأدمن) بتتحوّل لحركات `adjustment`/`opening_balance`. التلاتة الأخيرة بتفضل زي ما هي لما الـ flag مطفي، وبتتحوّل لـ reserve/confirm/release لما يتفعّل.

**ملاحظة:** الـ `schema check (stock >= 0)` بيمنع السالب أصلًا على مستوى القاعدة، لكن مش بيمنع **lost update** لأن كل الكتابات `select` ثم `update` على قيمة مطلقة.

### 0.4 هل تصميم الـ ledger في الخطة لسه صح؟

**نعم، مع 4 تصحيحات مبنية على الكود الفعلي:**

1. **نوع الحركة الافتتاحية:** الخطة سمّته `opening`، والقرار المثبّت هنا `opening_balance`. الاتفاقية النهائية: `opening_balance`.
2. **`products.stock` int مقابل `numeric(14,3)`:** الكاش لازم يفضل int (12 قارئ فوق بيفترضون عدد صحيح). القرار: الكاش = `floor(sum(on_hand - reserved))`، والكسر يفضل في `stock_levels` فقط. منتج بالمتر بيتحسب في الكاش بعدد الوحدات الكاملة، والبيع الدقيق بيتحقق من `stock_levels` مش من الكاش.
3. **فهرس الـ idempotency:** `unique (type, ref_id)` لوحده **مش كافي** — الطلب الواحد فيه أكتر من بند، فـ `reserve` مرتين بنفس `(reserve, order_id)` هيتعارض. الفهرس التنفيذي: `unique (type, ref_id, product_id) where ref_id is not null`. ده يمنع إعادة التشغيل ويسمح ببنود متعددة.
4. **TTL الحجز 30 دقيقة:** مش محتاج عمود جديد — `orders.created_at + interval '30 minutes'`. ده يخلي المرحلة 1 additive بالكامل على `orders`.

**اللي في الخطة واتأكد إنه صح:** `commit_order_stock` الحالي (000003) بيخصم مباشرة بـ `for update` بدون `order by` (سطر 182) → احتمال deadlock؛ ومفيش إرجاع مخزون في أي مسار إلغاء. الاتنين بيتعالجوا بحركات `release`/`sale_return` في المرحلة دي.

### 0.5 حدود الكاش (drift) — كيف بيتشاف

- الـ RPC بيكتب الحركة + `stock_levels` + `products.stock` في نفس الـ transaction → مفيش drift لو كل الكتابات عدّت من الـ RPC.
- الحارس: `scripts/check-no-direct-stock-writes.mjs` بيفشل لو لقى كتابة مباشرة على `products.stock` في `src/`.
- الكاشف: `scripts/inventory-reconcile.mjs` (قراءة فقط) بيقارن الكاش بالـ ledger على staging ويطبع الفروق.

### 0.6 تأكيد MFA (aal2) على كل سطح الأدمن

`src/lib/auth/staff-check.ts:47–55` بيقرأ `mfa.getAuthenticatorAssuranceLevel()` و بيرجّع `false` لأي حاجة غير `aal2` (fail-closed). `getStaffAccess()` (سطر 83–85) بيرمي `forbidden` بسبب `mfa` قبل أي قراءة بيانات.

| السطح | الحراسة | النتيجة |
|---|---|---|
| 14 صفحة تحت `src/app/[locale]/admin/` | `admin/layout.tsx:36` → `adminSurfaceAllowed(host)` + `getAdminAccess()` | ✅ كلها تحت الـ layout |
| `src/app/api/admin/export/orders/route.ts` | سطر 19 `adminSurfaceAllowed` + سطر 23 `authorize()` | ✅ |
| `src/app/api/admin/export/products/route.ts` | سطر 29 `adminSurfaceAllowed` + سطر 33 `authorize()` | ✅ |
| كل server action في `src/lib/admin/actions.ts` | `authorize([...])` في أول كل action | ✅ (مش معتمد على الـ layout) |

**النتيجة:** مفيش صفحة أو API أدمن بدون aal2. الاختبار الحقيقي بحسابين لسه مطلوب على staging (المرحلة 0) — مش تنفيذ كود.

### 0.7 عتبة "قارب على النفاد"

- المصدر الصح: `settings.commerce.lowStockThreshold` عبر `getLowStockThreshold()` (`src/lib/commerce/settings.ts:56`)، والافتراضي 5 لو الصف مش موجود.
- المخالف: `src/lib/admin/queries.ts:109` (`lte('stock', 5)`) و`src/app/[locale]/admin/products/page.tsx:169` (`product.stock <= 5`).
- **القرار المنفّذ:** الاتنين بيقروا العتبة من الإعدادات، ومفيش رقم مثبّت في الأدمن.

### 0.8 حالة بيئة الاختبار

`.env.staging.local` **مش موجود** على الجهاز وقت التنفيذ. الاختبارات التكاملية (`concurrency.test.ts` وغيرها) بتتعمل `skipIf` وبتشتغل بس لما `STAGING_SUPABASE_URL` و`STAGING_SUPABASE_SERVICE_ROLE_KEY` يكونوا محمّلين من الملف ده حصريًا. اختبارات الوحدة شغالة عادي.
