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

`.env.staging.local` اتعمل وقت التنفيذ بالمفتاحين المسموحين. الاختبارات التكاملية (`concurrency.test.ts`) بتتعمل `skipIf` وبتشتغل بس لما `RUN_STAGING_CHECKS=1` **وكمان** `STAGING_SUPABASE_URL` و`STAGING_SUPABASE_SERVICE_ROLE_KEY` يكونوا موجودين في الملف ده حصريًا (مفيش أي fallback لمتغيرات الإنتاج). `npx vitest run` العادي مبيمسّش الشبكة.

**نتيجة فحص staging وقت التنفيذ:** `node scripts/inventory-reconcile.mjs` رجع **exit 2** برسالة `Could not find the table 'public.products' in the schema cache` — يعني مشروع staging **لسه فاضي** ومفيش عليه ولا واحدة من الـ 8 migrations الحالية. لازم المرحلة 0 تتخلص (تطبيق الـ 8) قبل أي تطبيق للـ migrations الجديدة، وقبل ما اختبارات التكامل تبقى ذات معنى.

---

## 1. خطة التبديل خطوة بخطوة (expand ثم contract)

الهدف: الكود والـ migration ما ينزلوش في نفس اللحظة، ومفيش لحظة يكون فيها الـ checkout شغال بنصّين.

| # | الخطوة | إزاي نتأكد إنها نجحت |
|---|---|---|
| 1 | نسخة/فرع من staging، ثم تطبيق `20261120000001_inventory_core.sql` | الاستعلام في آخر الملف بيشتغل، والجداول موجودة |
| 2 | تطبيق `20261120000002_inventory_opening_balance.sql` في نافذة قصيرة (الطلبات متوقفة) | `notice` بيطبع cache = ledger، ومفيش exception |
| 3 | `node scripts/inventory-reconcile.mjs` | `PASS` وكل منتج متطابق |
| 4 | فحص RLS/grants: `anon` مش قادر يقرأ، `authenticated` غير الأدمن بيقرأ صفر صفوف، والكتابة مرفوضة | استعلامات التحقق في §5 |
| 5 | نشر الكود على staging و`INVENTORY_LEDGER` لسه مش متظبط | الـ checkout القديم شغال زي ما هو (الـ flag مطفي) |
| 6 | `INVENTORY_LEDGER=1` على staging | حجز عند الطلب، confirm عند الدفع/COD، release عند الفشل/الإلغاء |
| 7 | اختبار حقيقي: COD + Paymob sandbox + إلغاء + استرداد بسبب | `stock_movements` فيها reserve/sale/release/sale_return صح |
| 8 | نفس الخطوات على الإنتاج (migration → reconcile → flag → نشر) | نفس الفحوص |
| 9 | **contract بعد ثبوت أسبوعين:** شيل المسار القديم (`stock` المطلق و`commit_order_stock`)، وبعدها الـ migration اللي بتحذفهم | `check-no-direct-stock-writes` من غير أي `stock-guard-allow` |

**الترتيب ده مقصود:** الـ migrations additive، والكود الجديد كله خلف `INVENTORY_LEDGER=1`. لو الـ flag اتشال أو الدالة الجديدة مش موجودة، الكود بيرجع للمسار القديم بدل ما يقع.

### 1.1 اختبار قبول: حجز COD مش بينتهي، وحجز الكارت بينتهي

الفرق مقصود: الدفع عند الاستلام بيتحصّل وقت التسليم، فالطلب اللي فضل `pending` بـ `payment_status = 'pending'` عادي ومش دفع فاشل، وحجزه **ما بيتفكّش** بالـ TTL — بيتفك بس بإلغاء الطلب. أما `paymob_card`/`paymob_wallet`/`paymob_meeza` اللي فضل `pending` فأكيد دفع أونلاين ما اتمّش، وحجزه بيتفك بعد 30 دقيقة. عشان كده `release_expired_reservations` بتستثني `payment_method::text <> 'cod'`.

**الخطوات (تنفّذها أنت على staging/نسخة — مفيش SQL بيتنفّذ من هنا، و`stock_movements` append-only فالبيانات بتفضل):**

```sql
-- 1) طلبان pending بعمر 45 دقيقة (أقدم من الـ TTL)
insert into public.orders (id, order_number, status, payment_method, payment_status,
  customer_name, customer_phone, governorate, city, street, subtotal, total, created_at)
values
  ('00000000-0000-0000-0000-0000000000c1', 'ACC-COD-EXPIRY',  'pending', 'cod',         'pending',
   'Acceptance COD',  '01000000000', 'Cairo', 'Cairo', 'Test', 0, 0, now() - interval '45 minutes'),
  ('00000000-0000-0000-0000-0000000000c2', 'ACC-CARD-EXPIRY', 'pending', 'paymob_card', 'pending',
   'Acceptance Card', '01000000001', 'Cairo', 'Cairo', 'Test', 0, 0, now() - interval '45 minutes');

-- 2) حجز وحدة لكل طلب على نفس المنتج
select public.apply_stock_movement(
  (select id from public.products order by created_at limit 1),
  'reserve', 1, null, null, 'order', '00000000-0000-0000-0000-0000000000c1', 'acceptance test');
select public.apply_stock_movement(
  (select id from public.products order by created_at limit 1),
  'reserve', 1, null, null, 'order', '00000000-0000-0000-0000-0000000000c2', 'acceptance test');

-- 3) شغّل المفك
select * from public.release_expired_reservations(50);
```

**التحقق (المتوقع: COD = 0 و CARD = 1):**

```sql
select o.order_number,
       count(*) filter (where m.type = 'release') as release_rows,
       count(*) filter (where m.type = 'reserve') as reserve_rows
  from public.orders o
  left join public.stock_movements m on m.ref_id = o.id and m.ref_type = 'order'
 where o.id in ('00000000-0000-0000-0000-0000000000c1',
                '00000000-0000-0000-0000-0000000000c2')
 group by o.order_number
 order by o.order_number;
```

كمان `stock_levels.reserved` بترجع لقيمتها للأصل بعد الكارت بس، وبتفضل منقوصة بوحدة للـ COD. تنظيف طلب الـ COD: `select public.release_order_stock('00000000-0000-0000-0000-0000000000c1', 'acceptance cleanup');` (أو إلغاء الطلب من مساره الطبيعي).

## 2. خطة rollback

- **أسرع رجوع:**`INVENTORY_LEDGER=0` + إعادة نشر. الكود بيرجع للمسار القديم فورًا، والـ migrations بتفضل موجودة ومش بتأذي (expand).
- **لأسباب في الداتا:** `scripts/inventory-reconcile.mjs` بيحدد المنتجات المنحرفة بالاسم. التصحيح بحركة `adjustment` **بسبب** عبر `/admin/inventory` — مش بتعديل `products.stock` مباشرة.
- **ملفات down:**`docs/rollback/*.down.sql` موجودة للمراجعة فقط. مش هتتنفّذ من هنا، وبترفض تشتغل لو فيه حركات غير افتتاحية (حماية من فقدان السجل).
- **حجز عالق:**`select * from public.release_expired_reservations(50);` كـ service_role، أو انتظار الـ 30 دقيقة + أي جدولة عندك. الحجز اللي مش بيتفكّ تلقائيًا هو بتاع **COD** (قسطه بيتحصّل عند التسليم) — ده بيتفك بإلغاء الطلب أو `release_order_stock`، انظر §1.1.

## 3. اللي اتنفّذ في هذه المرحلة

| البند | الملف |
|---|---|
| جداول المخزن والـ ledger وأنواع الحركة | `supabase/migrations/20261120000001_inventory_core.sql` |
| الرصيد الافتتاحي مع assertions | `supabase/migrations/20261120000002_inventory_opening_balance.sql` |
| rollback (مراجعة فقط) | `docs/rollback/2026112000000{1,2}_*.down.sql` |
| قواعد خالصة | `src/lib/inventory/ledger.ts`, `flag.ts` |
| wrapper السيرفر للـ RPC | `src/lib/inventory/server.ts` |
| ربط الـ checkout والـ webhook | `src/lib/commerce/actions.ts`, `src/app/api/payments/paymob/webhook/route.ts` |
| ربط الأدمن | `src/lib/admin/actions.ts`, `queries.ts`, `src/app/[locale]/admin/inventory/page.tsx`, `ProductForm.tsx`, `products/page.tsx` |
| اختبارات | `src/lib/inventory/{ledger,reservation,concurrency}.test.ts` |
| حراسة ومطابقة | `scripts/check-no-direct-stock-writes.mjs`, `scripts/inventory-reconcile.mjs` |

## 4. قرارات اتاخدت من غير سؤال

1. **فهرس الـ idempotency** = `(type, ref_id, product_id)` — `(type, ref_id)` لوحده بيتعارض مع أي طلب فيه أكتر من بند.
2. **كاش `products.stock` بـ `floor`** لأن العمود int والواجهة بتعرضه لكل الزوار؛ الكسر بيفضل في `stock_levels`.
3. **TTL من `orders.created_at`** بدل عمود جديد، عشان المرحلة تفضل additive على `orders`.
4. **`release_expired_reservations(limit)`** كـ RPC بدل cron مدمج — الجدولة مسؤولية النشر، والمستخدم يقدر يناديها من SQL Editor.
5. **التسوية بـ delta (+/-)** مش قيمة مطلقة، عشان تعديلين متزامنين ما يضيعوش بعض.
6. **الاسترداد يتطلب سبب**، والإلغاء بيفك الحجز؛ المرتجع الفعلي (`sale_return`) يدوي بعد الفحص.
7. **مسار `stock` المطلق القديم باقي** خلف الـ flag، وموسوم بـ `stock-guard-allow` — يتشال في خطوة contract.
8. **الاختبارات التكاملية opt-in** بـ `RUN_STAGING_CHECKS=1` حتى مع وجود المفاتيح، عشان أي `vitest run` عادي ما يكتبش على staging.

---

## 5. نتائج الفحوص (وقت التنفيذ)

| الفحص | الأمر | النتيجة |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | ✅ exit 0 |
| Lint | `npm run lint` | ✅ exit 0 |
| Unit tests | `npx vitest run` | ✅ 327 passed / 7 skipped (34 ملف) |
| Build بدون `.env.local` | `npm run build` | ✅ exit 0 |
| حارس الكتابة المباشرة | `node scripts/check-no-direct-stock-writes.mjs` | ✅ PASS — 277 ملف |
| `npm run verify -- --skip-runtime` | messages parity + guard + drift | ✅ 3/3 |
| مطابقة staging | `node scripts/inventory-reconcile.mjs` | ⚠️ exit 2 — staging بدون schema |
| اختبارات التكامل | تحتاج `RUN_STAGING_CHECKS=1` + schema على staging | ⏸️ skipped |

الـ 7 skipped = 4 في `product-export.integration.test.ts` (بتشتغل بـ `RUN_DB_CHECKS=1`) + 2 staging في `concurrency.test.ts` + 1 مجموعة إضافية.

## 6. استعلامات تحقق RLS (تنفّذها أنت على staging)

```sql
-- anon / authenticated: لا صلاحية قراءة
select has_table_privilege('anon', 'public.stock_movements', 'select');            -- false
select has_table_privilege('anon', 'public.stock_levels', 'select');              -- false
select has_table_privilege('authenticated', 'public.stock_movements', 'insert');  -- false
select has_table_privilege('authenticated', 'public.stock_movements', 'update');  -- false

-- دوال definer: service_role فقط
select has_function_privilege('anon', 'public.apply_stock_movement(uuid, stock_movement_type, numeric, uuid, numeric, text, uuid, text, uuid)', 'execute'); -- false
select has_function_privilege('service_role', 'public.adjust_stock(uuid, numeric, text, uuid, uuid)', 'execute'); -- true
```
