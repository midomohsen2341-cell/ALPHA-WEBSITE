# خطة الـ Backoffice: مخزون، مشتريات، حسابات، Editor، فاتورة إلكترونية

> **حالة المستند:** تصميم فقط — مفيش كود ولا migration ولا SQL اتطبّق.
> **التاريخ:** 20 نوفمبر 2026 · **الفرع:** `master` @ `ab7355f`
> **القراءة اللي بُني عليها:** `supabase/migrations/*` (8 ملفات)، `src/app/[locale]/admin/*` (14 صفحة)، `src/lib/admin/*`، `src/lib/commerce/*`، `src/lib/data/*`، `src/i18n/request.ts`، `next.config.ts`، `src/proxy.ts`.
> **قاعدة التنفيذ:** كل SQL هنا يتطبّق يدويًا على **staging** أولًا، وبعد مراجعتي، ومش على مشروع الإنتاج الحالي.

---

## 0. القرارات المثبّتة (مرجع سريع)

| البند | القرار |
|---|---|
| نموذج المتجر | أونلاين، مخزن فيزيائي واحد "المخزن الرئيسي" (بيتي/مكتبي) في جدول `warehouses` بصف افتراضي جاهز للتوسع |
| نموذج التوريد | هجين: `fulfillment_mode` على المنتج = `stocked` / `on_demand` / `hybrid` |
| الشراء المرتبط بطلب | أمر شراء مرتبط بطلب العميل، والاستلام يتحجز للعميل ومش بيدخل المتاح العام |
| التكلفة | تكلفة فعلية لكل استلام (lot) + متوسط مرجّح على المنتج + طبقات جاهزة لـ FIFO |
| الأسعار المعروضة | ثابتة كما هي، مش هتتغير بسبب التكلفة |
| الأدمن | 2 فقط، MFA (aal2) إجباري |
| الدفع | فوري فقط: Paymob أو عند الاستلام. مفيش آجل |
| الأدمن surface | `APP_SURFACE=admin` + دومين منفصل، وكل صفحة/API جديد يمر على `adminSurfaceAllowed` ويرث هيدرز noindex/no-store |
| الفاتورة الإلكترونية | مرحلة أخيرة مستقلة: تجهيز الداتا فقط، بدون ربط، مع مراجعة محاسب |

---

## 1. جرد الموجود (من الكود الفعلي)

### 1.1 صفحات الأدمن الحالية

كلها تحت `src/app/[locale]/admin/` وبتشتغل داخل الـ locale (`/en/admin/...` و `/ar/admin/...`):

| المسار | الملف | بيعمل إيه |
|---|---|---|
| `/admin` | `page.tsx` (143 سطر) | Overview: عدّادات الطلبات، إجمالي المدفوع، آخر الطلبات، منتجات قاربت على النفاد، رسائل جديدة |
| `/admin/orders` | `page.tsx` (190) | قائمة + فلترة بالحالة/الدفع + بحث |
| `/admin/orders/[id]` | `page.tsx` | تفاصيل + `updateOrderStatusAction` + سجل الحالات |
| `/admin/products` | `page.tsx` (208) | قائمة + فلترة قسم/حالة + CSV import/export |
| `/admin/products/new`, `/[id]` | `page.tsx` | `ProductForm` (فيه حقل `stock` مباشر) |
| `/admin/inventory` | `page.tsx` (96) | جدول منتجات `stock <= 5` + `updateStockAction` (قيمة مطلقة) |
| `/admin/coupons` | `page.tsx` (168) | كوبونات |
| `/admin/shipping` | `page.tsx` (147) | أسعار الشحن + حد الشحن المجاني |
| `/admin/messages` | `page.tsx` (93) | رسائل التواصل |
| `/admin/content` | `page.tsx` (83) | FAQs بس (سؤال/إجابة عربي وإنجليزي) |
| `/admin/settings` | `page.tsx` (91) | `settings.site` (اسم، هاتف، واتساب، إيميل، ضمان، **taxId**، **crNumber**) + `settings.commerce` (حد الشحن المجاني) |
| `/admin/staff` | `page.tsx` (97) | الأدوار |
| `/admin/audit` | `page.tsx` (92) | `admin_audit_log` مع حالة "unavailable" لو الجدول مش موجود |

الـ layout (`admin/layout.tsx`) بيعمل: `adminSurfaceAllowed(host)` → `notFound()`، ثم `getAdminAccess()`، ويعرض `AdminDenied` لو الدور مش staff، ويبني الـ nav من مصفوفة `can.*`.

### 1.2 الحراسة والأدوار

- `src/lib/admin/surface.ts`: `adminSurfaceAllowed(host)` — fail-closed في production بدون `ADMIN_HOST`، و`isAdminPath()` بيغطي `/admin`, `/en/admin`, `/api/admin`.
- `src/proxy.ts`: 404 نضيف لكل مسار أدمن على سطح المتجر + `x-robots-tag` و`cache-control: no-store` على سطح الأدمن.
- `src/lib/admin/roles.ts`: `can.manageCatalogue` (admin/editor)، `manageSettings/manageStaff/viewAudit` (admin)، `updateOrders/handleMessages` (الثلاثة).
- `src/lib/auth/staff-check.ts`: الدور من `profiles` + **MFA إجباري** عبر `mfa.getAuthenticatorAssuranceLevel() === 'aal2'`. **يعني شرط الـ MFA متحقّق بالفعل في الكود** — محتاج تأكيد بحسابين حقيقيين، مش تنفيذ جديد.
- كل server action بيعيد الفحص بنفسه عبر `authorize([...])` — مش معتمد على الـ layout.
- RLS: `is_admin()`, `is_staff()`, `can_manage_content()` (admin/editor) في `20260501000001_rls_policies.sql`، و`guard_order_financial_fields()` trigger في `000006` بيمنع غير الأدمن من تعديل الإجماليات/حالة الدفع/`stock_committed`.

### 1.3 جداول Supabase الحالية

| Migration | المحتوى |
|---|---|
| `000000_initial_schema` | `profiles, brands, categories, products, reviews, hero_slides, blog_posts, faqs, downloads, settings, pages, newsletter_subscribers, contact_messages, addresses, wishlist` + `set_updated_at()` + `handle_new_user()` |
| `000001_rls_policies` | تفعيل RLS + الدوال الأربع + سياسات لكل جدول |
| `000002_storage_buckets` | `product-images` (5MB), `brand-logos` (2MB), `hero-slides` (5MB), `blog-covers` (5MB), `downloads` (50MB), `avatars` (2MB) + سياسات staff |
| `000003_phase3_commerce` | `shipping_rates, coupons, coupon_redemptions, orders, order_items, order_status_history, payment_events` + `commit_order_stock()` + seed شحن |
| `000004_phase_a` | `rate_limits` + `check_rate_limit()` + `consume_coupon()` (الاتنين service_role فقط) |
| `000005_harden_definer_grants` | سحب EXECUTE من `PUBLIC/anon/authenticated` على دوال definer |
| `000006_admin_dashboard` | `admin_audit_log` + سياسة insert staff/select admin + staff insert على `order_status_history` + سد ثغرة `profiles` insert + `guard_order_financial_fields` |
| `000007_reviews_guest_insert` | **مقترح، غير مطبّق** (مكتوب في رأس الملف) |
| `000008_download_counters` | **مقترح، غير مطبّق** |

**ملاحظة مهمة:** `hero_slides` موجود في الـ schema لكن الصفحة الرئيسية مش بتقرأ منه — `getSlides()` في `src/lib/data/content.ts` بيرجّع `src/data/slides.json`. نفس الحكاية جزئيًا لـ `pages`/`faqs`/`blog_posts` (في مسارات بتقرأ من DB ومسارات بتقرأ JSON — تفاصيل في 1.6).

### 1.4 حقل `stock` — كل مكان بيقرأ أو يكتب

**التعريف:** `products.stock int not null default 0 check (stock >= 0)`.

**قراءة:**

| المكان | إيه بيحصل |
|---|---|
| `src/lib/data/catalog.ts` | `PRODUCT_SELECT` فيه `stock`، و`mapDbProduct` بيحوّله لـ `Product.stock` |
| `src/app/[locale]/(site)/products/[slug]/page.tsx` | `stockState(product.stock, lowStockThreshold)` → badge + `maxQuantity` + `schema.org/availability` |
| `src/components/cart/AddToCartButton.tsx` | `stock <= 0` → زر معطّل |
| `src/lib/commerce/cart.ts` | `clampQty()` و`validateStock()` |
| `src/components/cart/CartProvider.tsx` / `CartPageClient.tsx` | clamp + تحذير "المتاح N فقط" |
| `src/lib/commerce/actions.ts` (`resolveItems`) | بيقرأ `stock` جوه `placeOrder` قبل إنشاء الطلب |
| `src/lib/admin/queries.ts` | `getOverview()` (`lte('stock', 5)` **مثبّت**)، `listLowStock(threshold=5)`، `listProducts`، `getProductForEdit` |
| `src/app/[locale]/admin/inventory/page.tsx` | عرض + تحرير |
| `src/lib/admin/product-export.ts` و CSV export route | عمود `stock` |
| `supabase/seed/seed.mjs` | `stock: 5` للعينات أو `10 + (i % 20)` |

**كتابة:**

| المكان | إيه بيحصل | ملاحظة |
|---|---|---|
| `saveProductAction` | `stock` من الفورم (قيمة مطلقة) | مش بيسجّل حركة |
| `duplicateProductAction` | بينسخ `stock` للمنتج الجديد | النسخة بتاخد رصيد وهمي |
| `updateStockAction` | تحديث مطلق | هو "الجرد" الحالي |
| `importProductCsvAction` | `patch.stock` | تعديل جماعي مباشر |
| `commit_order_stock(order_id)` | `stock = stock - qty` مع `for update` | الـ RPC الوحيد اللي بيخصم |
| `placeOrder` (COD) | بينادي `commit_order_stock` فورًا ثم `status='confirmed'` | |
| `paymob webhook` | بينادي `commit_order_stock` بعد الدفع | idempotent بـ `stock_committed` |

**فجوات مؤكدة في الكود الحالي (مش تخمين):**

1. **مفيش إرجاع للمخزون** في أي مسار إلغاء/استرداد. `requestOrderCancel` بيحط `cancel_requested = true` بس، و`updateOrderStatusAction` بيغيّر الحالة ولا بيلمس المخزون. الطلب اللي بيتلغي بياكل الكمية للأبد.
2. **TOCTOU:** `placeOrder` بيتحقق من `stock` ثم بيكمّت لاحقًا — بينهم نافذة سباق.
3. **`commit_order_stock` بيلف على `order_items` بـ `for update` بدون `order by`** → احتمال deadlock بين طلبين بيتشاركوا منتجات (بترتيب مختلف).
4. **`raise exception` جوه الدالة بيتلقط في `exception when others`** ويرجّع `ok:false` — يعمل rollback صح، بس بيخفي السبب الحقيقي عن المسار اللي فوقه.
5. **عتبة "قارب على النفاد" متكررة ومتضاربة:** الـ storefront بيقرأ `settings.commerce.lowStockThreshold`، والأدمن `lte('stock', 5)` مثبّت.
6. **الـ CSV import بيكتب رصيد مطلق** بدون أي أثر — استيراد ملف غلط بيمسح الجرد.

### 1.5 `admin_audit_log` و`logAdminAction`

- الجدول: `actor_id, actor_email, actor_role, action, target_table, target_id, summary, before jsonb, after jsonb, created_at` + فهرسين.
- RLS: insert لـ `authenticated` بشرط `is_staff() and actor_id = auth.uid()`، select لـ `is_admin()` فقط، **بدون update/delete** → append-only بالبناء.
- `logAdminAction(session, entry)` (`src/lib/admin/audit.ts`) بيكتب بجلسة الموظف نفسه، ولو الجدول مش موجود بيـdegrade لـ `console.warn` ويرجّع `false` (مش بيكسر العملية).
- كل الـ actions بتنده عليه: تغيير حالة طلب، منتج (create/update/duplicate/stock)، كوبون، شحن، إعدادات، رسالة، FAQ، CSV import.
- `ADMIN_SURFACE.md` §6 فيه خطة rate limit/audit للدخول (اقتراح A/B) لسه مش منفّذة — **المرحلة 1 هنا هي المكان الطبيعي لضمّها**.

### 1.6 المحتوى اللي لازم ينتقل للـ DB

| المصدر | الحجم/المحتوى | المستهلك | الحالة |
|---|---|---|---|
| `messages/en.json` + `ar.json` | 58KB + 75KB، 32 namespace (`meta, nav, actions, header, hero, brands, categories, products, why, about, blog, offers, downloads, support, policy, contact, footer, category, cart, checkout, order, account, auth, invoicePage, theme, notFound, wishlist, errorPage, admin, legal, whatsapp, designPreview`) | `src/i18n/request.ts` عبر `import()` | أي نص تحريري (hero, why, about, footer, contact copy) المفروض يبقى قابل للتحرير |
| `src/data/slides.json` | 2.6KB، 3 سلايدات | `getSlides()` | **المرشح الأول للـ DB** (`hero_slides` موجود وفاضي) |
| `src/data/brands.json` | 751B | fallback لجدول `brands` | DB موجود |
| `src/data/faqs.json` | 3.5KB | fallback لـ `getSupportFaqs()` | DB موجود + محرّر FAQs موجود |
| `src/data/policies.json` | 11KB | fallback لـ `lib/legal/queries` (`pages`) | DB موجود |
| `src/data/posts.json` | 11.5KB | fallback فقط (المدونة بتقرأ `blog_posts`) | شبه ميت |
| `src/data/stats.json` | 594B | About counters | مفيش جدول |
| `src/lib/site.ts` | الاسم/الهاتف/الإيميل/العنوان/المواعيد **مثبتة في الكود** | Header/Footer/WhatsApp | فيه بالفعل `settings.contact` و`settings.site` — تعارض |
| `src/app/[locale]/(site)/page.tsx` | ترتيب 7 أقسام مثبّت: Hero → CategoryGrid → FeaturedProducts → BrandMarquee → AboutTeaser → LatestPosts → CtaBanner | — | الترتيب والإظهار لازم يبقوا DB |
| `categories.image_url/accent/highlights` | DB موجود | — | محتاج تحرير من الداشبورد |

### 1.7 اللي مش موجود خالص (الفراغات)

`warehouses, stock_levels, stock_movements, suppliers, purchase_orders, po_lines, goods_receipts, supplier_invoices, supplier_payments, expense_categories, expenses, site_content, media_assets, page_sections, content_revisions` — **كلها صفر**.
كذلك: `order_status` enum مفيهوش حالة توريد، `products` مفيهوش `fulfillment_mode`، `orders` مفيهوش `cost`/`tax`، ومفيش جدول أرباح.

---

## 2. تصميم المخزون

### 2.1 المبدأ: ledger هو الحقيقة، والرصيد مشتق

```
stock_levels  = الرصيد الحالي لكل (مخزن × منتج): on_hand, reserved
stock_movements = كل تغيير في صف مستقل، ممنوع يتعدّل أو يتشال
products.stock  = كاش مشتق = sum(on_hand - reserved) عبر كل المخازن
```

**ليه `products.stock` يفضل؟** لأنه مقروء في 11 مكان (1.4) وبعضها صفحات ISR/static. تغيير الـ read path كله في نفس المرحلة = مخاطرة مالهاش داعي. الكاش بيتحدّث بنفس الـ transaction، فالقراءات الحالية تفضل صح بدون أي تعديل في `lib/data/catalog.ts`، و`Product.stock` بيبقى "المتاح للبيع" فعليًا.

البدائل ومخاطرها:

| الخيار | إيجابيات | مخاطر |
|---|---|---|
| **A) `products.stock` كاش مشتق (موصى به)** | صفر تغيير في قراءات المتجر، ISR كما هو، التصدير/الفورم شغالين | لازم ضمان إن مفيش كتابة مباشرة لـ `products.stock` (نشيل `updateStockAction`/CSV المباشر ونحوّلهم لحركات) + drift لو trigger اتخطى |
| B) القراءة من `stock_levels` مباشرة | مصدر واحد بدون تكرار | كل استعلام منتج محتاج join، وسياسة anon read على جدول داخلي، وأداء أسوأ في القوائم |
| C) حذف `products.stock` | أنضف تصميم | يكسر 11 موضع + التصدير + CSV + فورم المنتج، وبدون فايدة مقابل المخاطرة |

### 2.2 أنواع الحركة

```sql
create type stock_movement_type as enum (
  'opening',          -- رصيد افتتاحي (الترحيل)
  'purchase_receipt', -- استلام مشتريات
  'sale',             -- بيع (خصم فعلي)
  'sale_return',      -- مرتجع عميل
  'purchase_return',  -- مرتجع لمورد
  'adjustment',       -- تسوية جرد (بالاتجاه)
  'damage',           -- تالف
  'reserve',          -- حجز لطلب (بيزود reserved)
  'release'           -- فك حجز (بيقلل reserved)
)
```

`on_hand` بيتأثر بـ: `opening, purchase_receipt, sale_return, purchase_return, adjustment, damage (+/- حسب الإشارة)`.
`reserved` بيتأثر بـ: `reserve, release` فقط.
**قاعدة صارمة:** `available = on_hand - reserved >= 0` على مستوى الصف (CHECK) وعلى مستوى الحركة (الدالة بترفض).

### 2.3 الـ RPC الذرّي (قلب التصميم)

```sql
-- تصميم، مش مطبّق
create or replace function public.apply_stock_movement(
  p_product_id    uuid,
  p_warehouse_id  uuid,
  p_type          stock_movement_type,
  p_quantity      numeric(14,3),      -- دايمًا موجب، الإشارة من النوع
  p_unit_cost     numeric(14,4) default null,  -- للاستلام/التكلفة
  p_ref_type      text default null,  -- 'order' | 'goods_receipt' | 'adjustment_batch'
  p_ref_id        uuid default null,
  p_note          text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.stock_levels; v_delta numeric; v_id uuid;
begin
  if p_quantity <= 0 then raise exception 'quantity_must_be_positive'; end if;

  -- 1) قفل الصف (أو إنشاؤه) — ON CONFLICT DO UPDATE بياخد row lock
  insert into public.stock_levels (warehouse_id, product_id, on_hand, reserved)
  values (p_warehouse_id, p_product_id, 0, 0)
  on conflict (warehouse_id, product_id) do update set updated_at = now()
  returning * into v_row;

  -- 2) الاتجاه
  v_delta := case p_type
    when 'reserve'  then 0
    when 'release'  then 0
    when 'sale'     then -p_quantity
    when 'purchase_return' then -p_quantity
    when 'damage'   then -p_quantity
    when 'adjustment' then p_quantity   -- التسوية بتيجي بإشارة سالبة لو نقص
    else p_quantity
  end;

  if p_type = 'reserve' then
    update public.stock_levels set reserved = reserved + p_quantity
     where warehouse_id = p_warehouse_id and product_id = p_product_id;
  elsif p_type = 'release' then
    update public.stock_levels set reserved = reserved - p_quantity
     where warehouse_id = p_warehouse_id and product_id = p_product_id
       and reserved >= p_quantity;   -- لو مش لاقي صف → not found → رفض
  else
    update public.stock_levels set on_hand = on_hand + v_delta
     where warehouse_id = p_warehouse_id and product_id = p_product_id;
  end if;
  if not found then raise exception 'insufficient_reserved'; end if;

  -- 3) القيد في الـ ledger (نفس الـ transaction)
  insert into public.stock_movements (
    warehouse_id, product_id, type, quantity, unit_cost, ref_type, ref_id, note, created_by
  ) values (
    p_warehouse_id, p_product_id, p_type, p_quantity, p_unit_cost, p_ref_type, p_ref_id, p_note, auth.uid()
  ) returning id into v_id;

  -- 4) تحديث الكاش
  update public.products p
     set stock = (select coalesce(sum(sl.on_hand - sl.reserved), 0)
                    from public.stock_levels sl where sl.product_id = p.id)
   where p.id = p_product_id;

  return v_id;
end; $$;

revoke all on function public.apply_stock_movement(uuid,uuid,stock_movement_type,numeric,numeric,text,uuid,text) from public, anon, authenticated;
grant execute on function public.apply_stock_movement(uuid,uuid,stock_movement_type,numeric,numeric,text,uuid,text) to service_role;
```

**ليه ده بيمنع التعارض؟**
`insert ... on conflict do update` بياخد قفل على صف `stock_levels`، فأي طلبين على نفس المنتج بيتسلسلوا. مفيش `select then update` (اللي هو مصدر الـ lost update). الـ ledger والحساب في نفس الـ transaction، فأي `raise` بيلغي الاتنين.

**Idempotency:**
```sql
create unique index stock_movements_once
  on public.stock_movements (ref_type, ref_id, type, product_id)
  where ref_id is not null and type in ('sale','reserve','release','purchase_receipt');
```
ده بيخلي إعادة تشغيل webhook أو retry من الـ checkout آمنة من غير ما نعتمد على فلاج واحد.

### 2.4 الحجز (reserve) وربطه بالـ checkout الحالي

الترتيب المقترح، بدون كسر أي مسار:

1. **عند إنشاء الطلب** (`placeOrder`): بدل `validateStock` + لاحقًا commit، نعمل:
   - `stocked` أو `hybrid` ومتاح كفاية → `reserve` لكل بند (ref `order`).
   - `on_demand` أو `hybrid` والمتاح مش كفاية → **مفيش reserve**، والطلب يتعلّم `needs_supply`.
2. **COD:** تأكيد فوري → `commit_order_stock_v2` (sale + release في نفس الـ transaction) بدل الخصم المباشر.
3. **Paymob:** الطلب `pending` والـ reserve قائم، والحجز له **TTL** (مثلًا 60 دقيقة، عمود `reservations_expires_at` على الطلب). الـ webhook بيكمّت عند النجاح؛ لو فشل/انتهى الوقت → `release` (cron).
4. **الإلغاء/الاسترداد:** `sale_return` للكمية (بس لو كان اتخصم فعلاً، و`stock_committed = true`).
5. **الحجز المنتهي** بيتفك بـ `release` مع `ref_type='reservation_expiry'`.

معنى ده للـ `stock_committed` الحالي: يفضل زي ما هو كعلامة "تم الخصم الفعلي"، والـ `commit_order_stock(uuid)` تتحوّل لـ wrapper على المنطق الجديد بنفس التوقيع — فالكود الحالي (`placeOrder` والـ webhook) يفضل شغال، ونغيّر جسم الدالة في migration واحدة.

**مخاطر الترتيب ده:**
- لو الـ migration اتطبّقت والكود لسه القديم (أو العكس) → خصم مزدوج أو رصيد وهمي. لازم **deploy واحد** للاتنين، وخطة rollback: disable الـ reserve flag بـ env، والرجوع للدالة القديمة المحفوظة في migration منفصلة.
- `reserve` على منتج `stocked` بيقلل المتاح المعروض للزوار → صفحات ISR ممكن تعرض رقم قديم لحد 300 ثانية. مقبول، بس لازم يبقى معروف.
- منتج `hybrid` بيقلب بين reserve و needs_supply حسب اللحظة → رسالة العميل لازم تبقى واضحة: "متوفر — هيتشحن فورًا" / "بيتورد خصيصًا — بانتظار التوريد".

### 2.5 ترحيل الكميات الحالية (رصيد افتتاحي)

سكربت data-migration منفصل (مش DDL) بيتنفّذ مرة على staging ثم الإنتاج:

```sql
-- تصميم، مش مطبّق
insert into public.stock_movements (warehouse_id, product_id, type, quantity, note)
select (select id from public.warehouses where is_default),
       p.id, 'opening', p.stock, 'Opening balance from products.stock'
from public.products p
where p.stock > 0;

insert into public.stock_levels (warehouse_id, product_id, on_hand, reserved)
select (select id from public.warehouses where is_default), p.id, p.stock, 0
from public.products p
on conflict (warehouse_id, product_id) do update set on_hand = excluded.on_hand;
```

**فحص قبول (Assertions):**
```sql
select count(*) from public.products p
join public.stock_levels sl on sl.product_id = p.id
where sl.reserved <> 0;  -- لازم 0
select coalesce(sum(stock),0) from public.products;  -- لازم يساوي
select coalesce(sum(on_hand),0) from public.stock_levels;
```
لو الأرقام اختلفت → الـ transaction كله يترجع، ومفيش تشغيل.

**مخاطر الترحيل:** أي طلب بيتعمل أثناء الترحيل. الحل: نافذة صيانة قصيرة (دقيقتين) أو تعطيل الطلبات مؤقتًا بـ flag، وتشغيل الـ migration في transaction واحدة.

---

## 3. ERD نصي (الجداول والأعمدة والسياسات)

### 3.1 المخزون

```
warehouses
  id uuid pk
  name jsonb {en, ar}
  code text unique            -- 'MAIN'
  address text
  is_default bool default false
  is_active bool default true
  created_at, updated_at
  -- صف واحد افتراضي: MAIN / المخزن الرئيسي / is_default = true

stock_levels
  warehouse_id uuid fk warehouses on delete restrict
  product_id   uuid fk products on delete restrict
  on_hand      numeric(14,3) not null default 0 check (on_hand >= 0)
  reserved     numeric(14,3) not null default 0 check (reserved >= 0)
  updated_at
  pk (warehouse_id, product_id)
  check (reserved <= on_hand)   -- يمنع حجز أكتر من الموجود
  index on product_id

stock_movements                -- append-only
  id uuid pk
  warehouse_id uuid fk
  product_id uuid fk products on delete restrict
  type stock_movement_type not null
  quantity numeric(14,3) not null check (quantity > 0)
  unit_cost numeric(14,4)          -- تكلفة الوحدة وقت الحركة (للاستلام والتكلفة)
  cost_total numeric(14,4) generated always as (quantity * coalesce(unit_cost,0)) stored
  ref_type text                    -- 'order' | 'goods_receipt' | 'adjustment_batch' | 'supplier_return'
  ref_id uuid
  note text
  created_by uuid references auth.users on delete set null
  created_at timestamptz default now()
  -- مفيش update/delete policy خالص
  index (product_id, created_at desc), (ref_type, ref_id), (type, created_at)
```

`stock_quantity` بالكسور (`numeric(14,3)`) لأن فيه منتجات بتتباع بالمتر (كابل). للقطع الصحيحة القيمة هتبقى `.000`.

### 3.2 المشتريات

```
suppliers
  id uuid pk
  name text not null
  contact_name, phone, email, address text
  tax_id text                     -- الرقم الضريبي للمورد (للفاتورة الإلكترونية)
  payment_terms_days int default 0
  notes text
  is_active bool default true
  created_at, updated_at

purchase_orders
  id uuid pk
  po_number text not null unique  -- 'PO-2026-0001' من تسلسل
  supplier_id uuid fk suppliers
  status po_status not null default 'draft'
    -- draft | needed | ordered | partially_received | received | cancelled
  order_id uuid fk orders on delete set null     -- شراء مرتبط بطلب عميل
  currency text not null default 'EGP'
  subtotal, tax_amount, shipping_cost, total numeric(12,2) not null default 0
  expected_at date
  notes text
  created_by uuid, approved_by uuid, approved_at timestamptz
  created_at, updated_at

po_lines
  id uuid pk
  purchase_order_id uuid fk on delete cascade
  product_id uuid fk products on delete restrict
  order_item_id uuid fk order_items on delete set null   -- ربط اختياري ببند طلب العميل
  description text
  quantity numeric(14,3) not null check (quantity > 0)
  received_quantity numeric(14,3) not null default 0
  unit_cost numeric(14,4) not null check (unit_cost >= 0)
  line_total numeric(14,4) generated always as (quantity * unit_cost) stored
  index (purchase_order_id), (product_id), (order_item_id)

goods_receipts
  id uuid pk
  receipt_number text unique
  purchase_order_id uuid fk
  supplier_id uuid fk
  received_at timestamptz default now()
  received_by uuid
  supplier_invoice_number text
  notes text

goods_receipt_lines
  id uuid pk
  goods_receipt_id uuid fk on delete cascade
  po_line_id uuid fk po_lines on delete restrict
  product_id uuid fk
  quantity numeric(14,3) check (quantity > 0)     -- الجزئي مسموح
  unit_cost numeric(14,4) not null                -- التكلفة الفعلية للاستلام
  warehouse_id uuid fk warehouses
  stock_movement_id uuid fk stock_movements       -- حركة purchase_receipt
  reserve_movement_id uuid fk stock_movements     -- حركة reserve لو الاستلام لطلب عميل

supplier_invoices
  id uuid pk
  supplier_id uuid fk
  purchase_order_id uuid fk
  invoice_number text not null                    -- رقم فاتورة المورد
  invoice_date date not null
  due_date date
  subtotal, tax_amount, total numeric(12,2) not null
  paid_amount numeric(12,2) not null default 0    -- مشتق من المدفوعات (view)
  status text check (status in ('open','partial','paid','overdue','cancelled'))
  unique (supplier_id, invoice_number)

supplier_payments
  id uuid pk
  supplier_id uuid fk
  supplier_invoice_id uuid fk on delete restrict
  amount numeric(12,2) check (amount > 0)
  method text check (method in ('cash','bank_transfer','cheque','wallet'))
  reference text
  paid_at date not null
  created_by uuid
  created_at
```

### 3.3 الحسابات

```
expense_categories
  id uuid pk, name jsonb {en, ar}, slug text unique, is_active bool, sort_order int

expenses
  id uuid pk
  category_id uuid fk expense_categories on delete restrict
  description text not null
  amount numeric(12,2) check (amount > 0)
  tax_amount numeric(12,2) not null default 0
  currency text default 'EGP'
  spent_at date not null
  payment_method text
  receipt_url text                 -- media_assets
  notes text
  created_by uuid, created_at, updated_at

product_costs           -- المتوسط المرجّح
  product_id uuid pk fk products on delete cascade
  avg_cost numeric(14,4) not null default 0
  last_cost numeric(14,4)
  updated_at

cost_layers             -- جاهز لـ FIFO لاحقًا
  id uuid pk
  product_id uuid fk
  goods_receipt_line_id uuid fk goods_receipt_lines
  quantity_received numeric(14,3)
  quantity_remaining numeric(14,3) check (quantity_remaining >= 0)
  unit_cost numeric(14,4)
  received_at timestamptz
  index (product_id, received_at) where quantity_remaining > 0

order_costs             -- COGS لكل بند وقت البيع
  order_item_id uuid pk fk order_items on delete cascade
  unit_cost numeric(14,4) not null     -- snapshot من avg_cost وقت الـ sale
  total_cost numeric(14,4) not null
  method text not null default 'weighted_average'
```

**المبالغ:** `numeric` دايمًا، مفيش `float`/`double`. قررت:
- **أسعار البيع والمدفوعات والفواتير:** `numeric(12,2)` — نفس اصطلاح الموجود (`products.price`, `orders.total`).
- **تكلفة الوحدة والمتوسط المرجّح:** `numeric(14,4)` — لأن المتوسط بيحتاج كسور أعشارية.
- **الكميات:** `numeric(14,3)`.

### 3.4 الـ CMS

```
site_content
  key text not null                 -- 'home.hero.1.title'
  locale text not null check (locale in ('en','ar'))
  value text not null
  status content_status not null default 'draft'  -- draft | published | archived
  updated_by uuid, updated_at
  pk (key, locale)
  index (status)

media_assets
  id uuid pk
  bucket text not null              -- 'product-images' | 'hero-slides' | 'videos' | ...
  path text not null                -- 'products/wifi-cam/1.webp'
  mime text not null
  bytes bigint not null check (bytes > 0)
  width int, height int
  duration_seconds numeric(8,2)     -- فيديو
  alt jsonb {en, ar}
  credit text
  checksum text
  uploaded_by uuid, created_at
  unique (bucket, path)

page_sections
  id uuid pk
  page text not null                -- 'home'
  section_key text not null         -- 'hero' | 'categories' | 'featured' | 'brands' | 'about' | 'blog' | 'cta'
  is_visible bool not null default true
  sort_order int not null default 0
  settings jsonb not null default '{}'   -- headline override, count, variant
  unique (page, section_key)

content_revisions
  id uuid pk
  table_name text not null          -- 'site_content' | 'media_assets' | 'page_sections' | 'products'
  row_id text not null
  before jsonb, after jsonb
  actor_id uuid, actor_email text
  created_at timestamptz default now()
  index (table_name, row_id, created_at desc)
```

`site_content` بمفتاح نصي + صف لكل لغة (مش jsonb) عشان: تحديث لغة واحدة من غير ما نكتب فوق التانية، والـ fallback لكل مفتاح مستقل، والـ diff في سجل التغييرات يبقى مقروء. لكن الـ API اللي بيقرأ بيرجّع `{en, ar}` عشان يطابق `LocalizedText` الحالي.

### 3.5 تعديلات على جداول موجودة

```sql
-- products
alter table public.products
  add column if not exists fulfillment_mode text not null default 'stocked'
    check (fulfillment_mode in ('stocked','on_demand','hybrid')),
  add column if not exists eta_item_code text,      -- GS1/EGS
  add column if not exists eta_item_type text check (eta_item_type in ('GS1','EGS')),
  add column if not exists unit_type text default 'EA',
  add column if not exists tax_code text;           -- كود فئة الضريبة

-- orders
alter type order_status add value if not exists 'awaiting_supply';  -- migration منفصلة
alter table public.orders
  add column if not exists tax_amount numeric(12,2) not null default 0,
  add column if not exists tax_rate numeric(5,2) not null default 0,
  add column if not exists needs_supply boolean not null default false,
  add column if not exists reservations_expires_at timestamptz,
  add column if not exists invoice_series text,
  add column if not exists invoice_serial bigint,
  add column if not exists eta_uuid text,
  add column if not exists eta_status text,
  add column if not exists eta_submitted_at timestamptz;
```

**تنبيه تقني مهم:** `alter type ... add value` في Postgres ما ينفعش تُستخدم في نفس الـ transaction اللي هتكتب القيمة الجديدة. لازم migration مستقلة (أو تشغيل القيمة بعدها). وده معناه إن مرحلة "بانتظار التوريد" محتاجة **migration إضافية واحدة** قبل أي كود بيستخدم الحالة.

### 3.6 RLS و audit لكل جدول جديد

| الجدول | select | insert/update/delete | audit |
|---|---|---|---|
| `warehouses` | `is_staff()` | `is_admin()` | `admin_audit_log` من الـ action |
| `stock_levels` | `is_staff()` | **بدون سياسات** — الكتابة عبر `apply_stock_movement` (service_role) فقط | الحركة نفسها هي الأثر |
| `stock_movements` | `is_staff()` | **append-only**: مفيش update/delete policy؛ insert من الدالة definer | الـ ledger |
| `suppliers, purchase_orders, po_lines, goods_receipts, goods_receipt_lines` | `is_staff()` | `can_manage_content()` أو `is_admin()` حسب الحساسية → الموصى: `is_admin()` للمشتريات | `admin_audit_log` + `content_revisions` |
| `supplier_invoices, supplier_payments, expenses, expense_categories, product_costs, cost_layers, order_costs` | `is_admin()` فقط | `is_admin()` | `admin_audit_log` إجباري |
| `site_content, media_assets, page_sections, content_revisions` | published للجميع (`status='published'`)، الكل لـ `can_manage_content()` | `can_manage_content()` | `content_revisions` |
| `storage.objects` (bucket جديد `videos`) | public read | `can_manage_content()` | — |

**قاعدة:** أي جدول جديد بيتفعّل عليه `enable row level security` **في نفس الـ migration**، وأي دالة `security definer` بتتسحب منها الصلاحيات زي `000005`.

**التكلفة والأرباح:** مفيش عمود ربح على `products` (السعر مش بيتأثر بالتكلفة). الربح محسوب في view:
```sql
create view public.v_order_profit as
select o.id, o.order_number, o.created_at,
       o.total, o.tax_amount,
       coalesce(sum(oc.total_cost),0) as cogs,
       o.total - o.tax_amount - coalesce(sum(oc.total_cost),0) as gross_profit
from public.orders o
left join public.order_items oi on oi.order_id = o.id
left join public.order_costs oc on oc.order_item_id = oi.id
group by o.id;
```
الـ view بـ `security_invoker = true` عشان يحترم RLS.

### 3.7 ضريبة القيمة المضافة

- `settings.tax` = `{ vatRate: 14, pricesIncludeTax: true, taxId: "..." }`.
- الأسعار المعروضة **شاملة** (قرارك: الأسعار مش هتتغير) → `net = gross / (1 + rate/100)`، `vat = gross - net`، والتقريب لنصف قرش (`round(x, 2)`).
- على مستوى الطلب: `orders.tax_amount` = مجموع ضريبة البنود + الشحن (لو الشحن خاضع — قرار محاسب).
- في الواجهة: "ضريبة القيمة المضافة (14%) مشمولة في السعر" + تنبيه إن ده **حقل مضبوط وليس بديل عن محاسب قانوني**.

---

## 4. تصميم الـ Editor

### 4.1 قراءة المحتوى: DB فوق JSON

```
site_content (published)  ──┐
                            ├──> merge ──> messages[locale] ──> next-intl
messages/{locale}.json ─────┘
```

- `src/i18n/request.ts` بيقرأ JSON حاليًا. التعديل: يبني الرسائل من JSON كـ **defaults**، ثم يطبّق فوقها صفوف `site_content` المنشورة لنفس اللغة (deep merge على مسار المفتاح).
- **fallback لكل مفتاح مش لكل ملف**: مفتاح ناقص في DB → النص من JSON. مفتاح جديد في JSON → يظهر فورًا بدون migration.
- الـ merge يتم في `unstable_cache` مع tag `site-content`، وإلا كل صفحة بقت dynamic وضاع الـ ISR.
- `revalidate = 300` الموجود في `/` يفضل زي ما هو.

### 4.2 مسودة/نشر وسجل تغييرات

| الخطوة | السلوك |
|---|---|
| تحرير | يكتب `site_content` بـ `status = 'draft'` + `content_revisions` |
| معاينة | `?preview=1` على سطح الأدمن فقط (بيقرأ draft بجلسة الموظف) |
| نشر | `status = 'published'` + `revalidateTag('site-content')` + `revalidatePath('/{locale}', 'layout')` |
| تراجع | نسخة من `content_revisions` تُكتب كصف جديد + audit |
| صلاحية | `can_manage_content()` (admin/editor) |

**مخاطر:**
- لو الـ merge اتخطى `unstable_cache` → كل صفحة بقت dynamic (وهو بالظبط اللي اتصلح قبل كده في `lib/data/catalog.ts`)، و`npm run build` هيقع في routes ثابتة.
- نصوص جوه `messages` فيها ICU (جمع/متغيرات زي `{count}`). تحريرها من الداشبورد لازم يتحقق من صحة ICU قبل الحفظ (`new IntlMessageFormat(value, locale)` في server action)، وإلا الصفحة بتقع.
- الترجمة العربية والإنجليزية لازم تتحرروا مع بعض (شاشة جانب-بجانب) وإلا يبقى فيه مفتاح ناقص.

### 4.3 رفع الملفات: من المتصفح مباشرة لـ Storage

**حد Vercel Functions:** أقصى حجم لـ request/response body هو **4.5 MB**، وأي زيادة بترجّع `413 FUNCTION_PAYLOAD_TOO_LARGE` (المصدر: `https://vercel.com/docs/functions/limitations`). يعني أي رفع بيمر جوه Server Action/Route Handler محدود بـ 4.5MB — **صورة موبايل واحدة ممكن تكسره، والفيديو مستحيل**.

**الحل:**
1. Server action بيتحقق من الصلاحية + نوع الملف + الحجم المتوقع، ويعمل `createSignedUploadUrl(bucket, path)` (Supabase Storage) ويرجّع الـ token + path.
2. المتصفح بيعمل `uploadToSignedUrl(path, token, file)` مباشرة — مفيش أي byte بيعدّي على Vercel.
3. بعد الرفع، action تاني (`registerMediaAsset`) بيتحقق بالـ metadata (الحجم/النوع من Storage، مش من العميل) ويكتب `media_assets` + audit.
4. **الفيديو:** نفس الفكرة برفع مقسّم (resumable/TUS من Supabase) للملفات الكبيرة. الحد الفعلي بيتظبط على مستوى الـ bucket في Supabase (بيختلف بحسب الخطة) وبيتنفّذ قبل الرفع — **راجع حد مشروعك في لوحة Supabase قبل ما تحدد رقم في الواجهة**.
5. الحماية على 3 طبقات: bucket (`file_size_limit`, `allowed_mime_types`), server action (تحقق), و`media_assets` (سجل).

**الحدود المقترحة (تقدر تغيّرها):**

| النوع | الصيغ | الحد | ملاحظة |
|---|---|---|---|
| صور منتجات/بانرات | `jpeg, png, webp, avif` | 5 MB | نفس حدود الـ buckets الحالية |
| صور hero | `jpeg, png, webp` | 5 MB | موجود بالفعل |
| فيديو hero | `mp4 (H.264), webm` | 50 MB | bucket جديد `videos` |
| PDF/مستندات | `pdf` | 25 MB | `downloads` موجود بـ 50MB |

**التعامل مع `next/image` وCSP:**
- `next.config.ts` فيه بالفعل `images.remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }]` → الصور من Storage **هتشتغل** بدون تعديل، و`normalizeImageSrc` بيسيب الـ URLs المطلقة كما هي.
- **الفيديو مش `<Image>`**: لازم `media-src` في الـ CSP. الحالي فيه `img-src 'self' data: blob: https://*.supabase.co` **ومفيش `media-src`** → لما السياسة تتحول من Report-Only لـ Enforced، الفيديو هيتحجب. التعديل المطلوب جوه `CSP_REPORT_ONLY`: `"media-src 'self' https://*.supabase.co blob:"`.
- صور Storage مش بتحتاج `loader` مخصص، بس يفضل `sizes` صحيحة؛ ممكن نضيف `formats: ['image/avif','image/webp']` (Next 16 بيعمل كده افتراضيًا).

### 4.4 أقسام الصفحة الرئيسية

`page_sections` + الأدمن `/admin/content/home`:
- ترتيب بالسحب (`sort_order`) وإظهار/إخفاء (`is_visible`).
- `page.tsx` بيقرأ `getHomeSections()` (cached, tag `page-sections`) ويبني الـ JSX بترتيب ديناميكي من map ثابت من `section_key` → component. مفيش مكوّن بيتحمّل ديناميكيًا بالاسم (أمان + bundle).
- `revalidateTag('page-sections')` بعد الحفظ.

---

## 5. المراحل

الترتيب المطلوب منك: مخزن → مشتريات → حسابات → Editor نصوص/صور → فيديو/أقسام → فاتورة إلكترونية. **ده ترتيب سليم** وأنا موافق عليه، لسبب واحد: الحسابات والمشتريات بيعتمدوا على الـ ledger، والـ Editor مستقل تمامًا فمش بيحجز الطريق.

**الترتيب الوحيد اللي أنصح بتغييره:** إدخال **المرحلة 0** (staging + تأكيد MFA + قياس) قبل أي حاجة، وتقديم **حالة "بانتظار التوريد"** جوه المرحلة 1 مش 2، لأنها enum على `orders` ولمسها بعد ما المشتريات تتبني بيبقى أغلى.

### المرحلة 0 — Staging وتأكيد الأساس (2–3 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | مشروع Supabase منفصل للـ staging، نسخة من الـ schema، تأكيد إن الـ MFA شغال فعلاً بحسابين، فحص RLS |
| الجداول/الصفحات | لا شيء جديد |
| الـ migrations | تطبيق الـ 8 الحالية على staging فقط |
| الاختبارات | `supabase/RLS_TEST_CHECKLIST.md` + تسجيل دخول admin بـ aal1 (لازم يترفض) وaal2 (لازم يعدي) |
| المخاطر | اختلاف إعدادات المشروعين (auth redirects، storage) — تفضل غير مكتشفة لحد أول رفع |
| التقدير | 2–3 أيام |

### المرحلة 1 — المخزن + الـ ledger + الترحيل + حالة التوريد (6–8 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | `warehouses` بصف MAIN، `stock_levels`, `stock_movements`, `apply_stock_movement`, `reserve/commit/release`، ترحيل الأرصدة، تحويل كل الكتابات المباشرة لحركات، حالة `awaiting_supply` |
| الصفحات | `/admin/inventory` جديدة: كل منتج + رصيده + المتاح + المحجوز + آخر الحركات + نموذج تسوية/تالف. `/admin/inventory/movements` بسجل وفلاتر |
| الـ migrations | `2026xxxx_01_inventory_core.sql`، `_02_opening_balance.sql` (data)، `_03_order_status_awaiting_supply.sql`، `_04_commit_order_stock_v2.sql` |
| تغييرات الكود | `updateStockAction` → حركة `adjustment`؛ CSV import → حركات؛ `saveProductAction` يشيل `stock` من الفورم (يبقى read-only مع سبب)؛ `placeOrder` يستخدم reserve؛ الإلغاء/الاسترداد يعمل `sale_return`؛ `commit_order_stock` wrapper |
| الاختبارات (vitest) | حساب المتاح، رفض `on_hand < 0`، رفض `reserved > on_hand`، idempotency (نفس `ref_id` مرتين = حركة واحدة)، **طلبين متزامنين** على آخر قطعة |
| المخاطر | أعلى مخاطرة في الخطة: كسر الـ checkout، drift بين الكاش والـ ledger، طلبات أثناء الترحيل |
| التقدير | 6–8 أيام (منها 2 للاختبارات والترحيل) |

### المرحلة 2 — المشتريات + الشراء المرتبط بطلب (8–10 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | موردين، أوامر شراء، استلام جزئي/كامل، فواتير ومدفوعات الموردين، مرتجعات شراء، تكلفة الاستلام، الشراء المرتبط بطلب عميل |
| الصفحات | `/admin/suppliers`، `/admin/purchasing` (قائمة + إنشاء)، `/admin/purchasing/[id]` (استلام)، `/admin/suppliers/[id]/invoices`، تبويب "نواقص التوريد" من `needs_supply` |
| الـ migrations | `_10_purchasing.sql`, `_11_receipts_cost.sql` (+ تحديث `product_costs` و`cost_layers` + trigger) |
| الاختبارات | استلام جزئي مرتين = received_quantity صح، متوسط مرجّح (قديم × كمية + جديد × تكلفة) / الإجمالي، استلام لطلب عميل لا يزيد المتاح، مرتجع مورد يخصم |
| المخاطر | استلام مرتبط بطلب عميل بيدخل ثم يحجز — لو الحركتين مش في transaction واحدة، المتاح بيعلى لحظيًا ويظهر للغير |
| التقدير | 8–10 أيام |

### المرحلة 3 — الحسابات الإدارية (6–8 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | إيرادات، COGS، مصروفات بفئات، مستحقات الموردين، ربح حسب المنتج/الفترة، ضريبة كحقل مضبوط |
| الصفحات | `/admin/accounting` (ملخص فترة)، `/admin/expenses`, `/admin/reports/profit` |
| الـ migrations | `_20_accounting.sql` (+ `order_costs`, views) |
| الاختبارات | تقريب الضريبة (14% شاملة)، COGS من snapshot، ربح = total - tax - cogs، مستحقات = فواتير - مدفوعات |
| المخاطر | أرقام غلط في تقرير مالي أسوأ من مفيش تقرير → كل view لازم يبقى عليه اختبار بأرقام ثابتة، ولازم تنبيه "ليس بديل عن محاسب" في الواجهة والتصدير |
| التقدير | 6–8 أيام |

### المرحلة 4 — Editor النصوص والصور (6–8 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | `site_content` + merge مع `messages/*.json`، تحرير نصوص عربي/إنجليزي، رفع صور مباشر، `media_assets`، مسودة/نشر، سجل تغييرات |
| الصفحات | `/admin/content/text` (شجرة مفاتيح + جانب-بجانب)، `/admin/media` |
| الـ migrations | `_30_site_content.sql`, `_31_media_assets.sql` |
| الاختبارات | merge (DB فوق JSON، fallback لكل مفتاح)، ICU صالح، نشر → `revalidateTag`، رفض رفع نوع/حجم غلط |
| المخاطر | كسر الـ ISR، وICU غير صالح بيوقع صفحات كاملة |
| التقدير | 6–8 أيام |

### المرحلة 5 — الفيديو وأقسام الرئيسية (4–5 أيام)

| البند | التفاصيل |
|---|---|
| النطاق | bucket `videos`، رفع مقسّم، `page_sections`، ترتيب/إظهار أقسام الرئيسية، تعديل `media-src` في CSP |
| الصفحات | `/admin/content/home` |
| الـ migrations | `_40_page_sections.sql`, `_41_videos_bucket.sql` |
| الاختبارات | ترتيب الأقسام، إخفاء قسم، فيديو mp4/webm، رفض صيغة غير مسموحة |
| المخاطر | الفيديو الثقيل بيستهلك bandwidth/حصة Storage؛ والـ CSP لازم يتظبط قبل Enforce |
| التقدير | 4–5 أيام |

### المرحلة 6 — الفاتورة الإلكترونية (8–12 يوم + وقت تسجيل خارجي)

| البند | التفاصيل |
|---|---|
| النطاق | **تجهيز الداتا فقط**: الرقم الضريبي، أكواد الأصناف GS1/EGS، رقم فاتورة تسلسلي، UUID، previousUUID، حالة الإرسال |
| الصفحات | `/admin/einvoice` (حالة التجهيز + نواقص البيانات لكل منتج) |
| الـ migrations | `_50_einvoice_data.sql` (أعمدة `eta_*` + `invoice_sequences` + RPC `next_invoice_serial`) |
| الاختبارات | تسلسل بدون فجوات تحت التزامن، UUID = SHA-256 للمحتوى، منع إعادة الاستخدام، رفض إصدار فاتورة بمنتج بدون كود صنف |
| المخاطر | الربط الفعلي محتاج شهادة توقيع (CADES-BES) وتسجيل على منظومة ETA — **مش حاجة تتعمل من الكود لوحده** |
| التقدير | 8–12 يوم تطوير + مدة التسجيل الخارجي |

### أين يدخل MFA وتحسين الـ audit

- **MFA:** منفّذ بالفعل. مكانه في الخطة = **المرحلة 0 كتحقق**، وأي شاشة جديدة للأدمن بترث نفس الفحص لأنها تحت `admin/layout.tsx`.
- **تحسين audit:** المرحلة 1 (لأن الـ ledger هو أثر المخزون، ولازم `admin_audit_log` يسجّل التسويات)، والمرحلة 2 (اعتماد أمر شراء/مدفوعات = عمليات مالية محتاجة أثر)، والمرحلة 3. خطة `ADMIN_SURFACE.md §6` (تسجيل محاولات الدخول المرفوضة) تتدخل في المرحلة 1 كـ migration صغيرة + سجل.

**الإجمالي:** 40–54 يوم تطوير (بدون انتظار التسجيل الخارجي للفاتورة).

---

## 6. الأمان والاختبار

### 6.1 الـ migrations

- كل ملف في `supabase/migrations/` باسم `YYYYMMDDHHMMSS_وصف.sql` (نفس الاصطلاح الحالي).
- **تُطبّق يدويًا على staging أولًا**، وبعد مراجعتي، ومش على الإنتاج الحالي.
- كل migration additive وقابل لإعادة التشغيل (`if not exists`, `drop policy if exists`).
- أي `alter type ... add value` في ملف لوحده (قيد Postgres).
- قبل أي تطبيق: نسخة احتياطية/فرع (branch) من staging، وبعدها فحص الـ assertions.
- **ممنوع** أي SQL على الإنتاج قبل ما staging يخلص + مراجعة.

### 6.2 اختبارات vitest

الموجود: `src/lib/commerce/commerce.test.ts` فيه اختبارات وحدة + `skipIf(!hasDb)` للـ integration. نكمل نفس النمط:

| الملف | بيغطي |
|---|---|
| `src/lib/inventory/ledger.test.ts` | دالة خالصة `computeAvailable`, `signForType`, رفض الكميات السالبة |
| `src/lib/inventory/costing.test.ts` | المتوسط المرجّح (بما فيها استلام بتكلفة مختلفة، استلام بكمية صفر، رصيد سالب مرفوض) |
| `src/lib/accounting/tax.test.ts` | 14% شاملة: `net/vat` مع تقريب، مجموع البنود = إجمالي الطلب (بحد أقصى قرش) |
| `src/lib/inventory/reservation.test.ts` | حجز/فك حجز، الحجز المنتهي، عدم تجاوز المتاح |
| `src/lib/inventory/concurrency.test.ts` | **محاكاة طلبين متزامنين** على آخر قطعة |
| `src/lib/purchasing/receive.test.ts` | استلام جزئي، ربط بطلب عميل، تكلفة الاستلام |
| `src/lib/content/merge.test.ts` | DB فوق JSON + fallback لكل مفتاح + ICU غير صالح يترفض |

**محاكاة التزامن** — طريقتان:
1. **وحدة (سريعة، بلا DB):** محاكاة الدالة بـ state في الذاكرة + قفل، وإثبات إن واحدة بس بتنجح (بتختبر المنطق مش الـ SQL).
2. **تكامل (على staging فقط، `skipIf(!hasDb)`):** `Promise.all([rpc('apply_stock_movement','sale'), rpc('apply_stock_movement','sale')])` على منتج بـ كمية 1 → لازم واحد `ok` والتاني يرمي `insufficient_stock`، والمجموع النهائي `on_hand = 0` وحركة واحدة.

الاختبار الحقيقي الوحيد لسلوك القفل هو رقم 2 — رقم 1 بيمنع الـ regressions في المنطق.

### 6.3 فحوص قبل كل مرحلة تخلص

```
npx tsc --noEmit
npm run lint
npx vitest run
npm run build            # بدون .env.local لاختبار الـ fallback
```
+ فحص RLS: `anon`/`authenticated` مش قادرين يقرأوا `stock_movements` ولا `expenses`، و`authenticated` مش قادر يعمل insert فيها.

### 6.4 الأمان العام

- كل صفحة/API جديد للأدمن: `adminSurfaceAllowed` + هيدرز `no-store/noindex` تلقائيًا (الـ proxy بيغطي كل `/admin` و`/api/admin`).
- كل server action: `authorize([...])` + `logAdminAction`.
- `apply_stock_movement` وكل دوال definer: `revoke from public, anon, authenticated` + `grant to service_role` فقط (زي `000005`).
- مفيش service-role key في أي كود client.
- الملفات المرفوعة: التحقق من النوع/الحجم **على السيرفر** مش في المتصفح بس.

---

## 7. أسئلة مفتوحة (محتاجة قرارك — مش هفترضها)

1. **الأسعار شاملة الضريبة ولا غير شاملة؟** افترضت شاملة (14%) لأنك قلت الأسعار مش هتتغير — أكد.
2. **الشحن خاضع للضريبة؟** بيأثر على `orders.tax_amount`.
3. **هل الشركة مسجّلة فعلاً في منظومة الفاتورة الإلكترونية B2B، ولا المطلوب إيصال B2C؟** الاتنين لهم schema مختلف (Invoice v1.0 vs Receipt v1.2) ورقم تسلسلي مختلف. وكود الصنف GS1 ولا EGS؟
4. **أكواد الأصناف مين هيوفّرها؟** كل منتج محتاج `eta_item_code` قبل أي إصدار.
5. **سياسة النقص:** لو منتج `stocked` ورصيده صفر، نخفيه من المتجر ولا يظهر "غير متوفر" بس؟
6. **الحجز كام دقيقة** لطلبات Paymob غير المدفوعة قبل ما يتفك؟
7. **البيع بالسالب ممنوع تمامًا** ولا مسموح للأدمن بتسوية؟ (أنا صممت: ممنوع، والتسوية بتصحح)
8. **مرتجع العميل بيرجع للمخزون تلقائيًا** ولا بعد فحص؟ (تصميمي: حركة `sale_return` يدوية من الأدمن مع سبب)
9. **الفواتير والمدفوعات:** عندك موردين بنظام آجل؟ وهل محتاج تتبع أعمار الديون (aging) في المرحلة 3؟
10. **الرواتب/المصروفات الثابتة** داخلة في "مصروفات بفئات"؟ (أنا فصلتها)
11. **الفيديو:** hero بس ولا فيديو لكل منتج؟ ومساحة Storage المتاحة في خطتك؟
12. **محتوى الـ Editor:** كل نصوص `messages/*.json` (32 namespace) ولا قائمة مختارة (hero/about/why/footer/contact)؟
13. **الـ 2 أدمن:** مين هما، وهل `editor`/`support` هيفضلوا موجودين ولا الأدوار تتقفل على admin بس؟
14. **مشروع staging:** هيتعمل إمتى وبأي خطة Supabase (لأن حدود الـ Storage والـ Function timeout بتختلف)؟
15. **أرقام الفواتير:** تسلسل سنوي يبدأ من 1 ولا متصل بالطلب (`AEG-...`)؟ ومين المسؤول عن أول رقم؟

---

## المصادر

- **حد حجم طلب Vercel Functions (4.5 MB):** https://vercel.com/docs/functions/limitations
- **منظومة الفاتورة الإلكترونية — الموقع الرسمي:** https://invoicing.eta.gov.eg/content?lng=en
- **مواصفات الإيصال الإلكتروني v1.2 (UUID، previousUUID، حقول المنشئ/POS):** https://sdk.invoicing.eta.gov.eg/documents/receipt-v1-2
- **Retail Receipt v1.2 (RIN، branchCode، orderdeliveryMode) — بيئة preprod:** https://sdk.preprod.invoicing.eta.gov.eg/documents/retail-receipt-v1-2
- **Invoice v1.0 (itemType GS1/EGS، unitType، التوقيع CADES-BES):** https://sdk.invoicing.eta.gov.eg/documents/invoice-v1-0
- **قواعد التحقق من الحقول الأساسية:** https://sdk.invoicing.eta.gov.eg/receiptissuancefaq

> **تنبيه:** الجزء الضريبي في المستند ده تجهيز بيانات وهيكلة فقط. لازم مراجعة **محاسب قانوني** قبل أي ربط أو إصدار، لأن المتطلبات بتتغير بمراحل إلزامية وقرارات ETA.
