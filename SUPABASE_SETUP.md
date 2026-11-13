# Supabase Setup for Alpha Solutions (alpha-eg)

## prerequisites
-	Node installed (`node --version` ≥ 20).
-	`npm` (or `bun`).
-	A **Password Manager** (Bitwarden / 1Password) — you will generate and store a strong DB password that you will **never see again**.

---

## 1.1 إنشاء المشروع (Create project)

1. اذهب إلى <https://supabase.com> وادخل دخولك.
2. اضغط **New project**.
3. **اسم المشروع**: `alpha-eg`.
4. **كلمة سر قاعدة البيانات**: اعمل كلمة سر قوية جداً واحفظها في مدير كلمات المرور فوراً (لن تستطيع رؤيتها بعد الآن).
5. **Region**: اختار الأقرب لمصر، cioè **Frankfurt (eu-central-1)** أو أي منطقة أوروبية قريبة.
6. اضغط **Create** واستنى دقيقة أو اثنين لحد ما المشروع يجهز.

---

## 1.2 نسخ المفاتيح (Copy keys)

1. من لوحة التحكم افتح **Project Settings → API** (أو **API Keys** في الواجهة الأحدث).
2. انسخ القيم دي في ملف **.env.local** في_root المشروع:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon / publishable key>
SUPABASE_SERVICE_ROLE_KEY=<service_role / secret key>
```

> ⚠️ **مفتاح `service_role`**: بيمسح كل صلاحيات الأمان (RLS). ما يظهرش أبداً في المتصفح. اسمه ما يبدأش بـ `NEXT_PUBLIC_`.

---

## 1.3 توليد `ORDER_TOKEN_SECRET`

شغّل الأمر ده في الترمنال:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

الناتج (96 حرف) تحطه في `.env.local`:

```env
ORDER_TOKEN_SECRET=<الناتج هنا>
```

وتأكد كمان من السطر ده من غير شرطة أخيرة في الآخر:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:4886
```

---

## 1.4 تطبيق الـ migrations (Apply migrations)

افتح **SQL Editor → New query**، وانسخ محتوى كل ملف من فولدر `supabase/migrations/` **بالترتيب ده بالظبط**، واضغط **Run** بعد كل واحد:

1. `20260501000000_initial_schema.sql`
2. `20260501000001_rls_policies.sql`
3. `20260501000002_storage_buckets.sql`
4. `20260501000003_phase3_commerce.sql`
5. `20260501000004_phase_a.sql`
6. `20260501000005_harden_definer_grants.sql` — locks `commit_order_stock` / `consume_coupon` / `check_rate_limit` to `service_role` only (revokes EXECUTE from `PUBLIC`, `anon`, `authenticated`)

> **Important**: كل ملف خلص بدون رسالة خطأ حمراء. لو ظهر خطأ: **وقّف**، صور الرسالة وابعها للمطوّر. ما تكمّلش على الملف اللي بعده.

> ⚠️ **بعد تغيير `.env.local` لازم rebuild**: قيم `NEXT_PUBLIC_*` بتتضمّن (inlined) وقت الـ build في Next.js. بعد أي تغيير في `NEXT_PUBLIC_SUPABASE_URL` أو `NEXT_PUBLIC_SUPABASE_ANON_KEY` أو `NEXT_PUBLIC_SITE_URL`، شغّل `npm run build` من جديد (أو restart الـ dev server) — التغيير مش هينعكس غير كده. القيم اللي من غير `NEXT_PUBLIC_` (زي `SUPABASE_SERVICE_ROLE_KEY`) بتتقرأ وقت التشغيل، لكن الـ `NEXT_PUBLIC_*` لأ.

---

## 1.5 إعدادات تسجيل الدخول (Auth)

افتح **Authentication → URL Configuration**:

- [ ] **Site URL**: `http://localhost:4886`
- [ ] **Redirect URLs**: أضف
  - `http://localhost:4886/auth/callback`
  - (وبعدين وقت الإطلاق) `https://alpha-eg.com/auth/callback`

افتح **Authentication → Providers → Email** (أو **Sign In / Providers**):

- [ ] decidir option **Confirm email**. للاختبار المحلي الأسهل تطفيه، وقبل الإطلاق **لازم تشغّله**.

---

## 1.6 التخزين (Storage)

افتح **Storage** وتأكد إن الـ 6 buckets موجودين:

- [ ] `product-images`
- [ ] `brand-logos`
- [ ] `hero-slides`
- [ ] `blog-covers`
- [ ] `downloads`
- [ ] `avatars`

---

## 1.7 تحقق من الإعداد (Verify setup)

شغّل بالترتيب:

```bash
npm run env:check      # لازم كل المتغيرات المطلوبة PRESENT
npm run db:seed        # يملأ البيانات التجريبية
npm run db:verify      # يتأكد من الجداول والدوال
```

- [ ] `env:check` عدّى.
- [ ] `db:verify` طلّع أعداد صفوف منطقية (مثلاً 10 ماركات، 45 تصنيف، 25 منتج).

---

## 1.8 (Optional) جلب بيانات_seed

إذا عايز تعرف مين البيانات اللي inserted، شغّل:

```bash
node --env-file=.env.local supabase/seed/seed.mjs
```

ويطلع لك إنتايج لكل جدول.

---

## Troubleshooting

| Problem | Solution |
|---|---|
| `env:check` يفشل: "missing env vars" | تأكد إن `.env.local` فيه القيم دي: `NEXT_PUBLIC_SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY`، من غيرSuffix `NEXT_PUBLIC_` على service_role. |
| `db:verify` ينقصه جدول | تأكد طبقت migrations بالترتيب من 000000 ل 000005. |
| `db:verify` يقول function does not exist | تأكد RPC اسم الدالة مطابق للمنشأ في migration، وان keys الصالحة. |
| صفحة الدخول/login تعطي 401 | تأكد أضفت redirect URLs في لوحة Supabase، وحاول تاني. |
| Images/uploads ما تظهرش | تأكد اشتريت buckets Storage إنك صح، ورابط الـ policyEnabledByDefault صح. |

---

## Quick checklist (copy-paste to track)

```text
✅ Created Supabase project "alpha-eg" (Region: Frankfurt)
✅ Saved DB password in password manager
✅ Copied keys to .env.local:
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
✅ Generated ORDER_TOKEN_SECRET (96 hex chars)
✅ Set NEXT_PUBLIC_SITE_URL=http://localhost:4886
✅ Applied 6 migrations in order (000000→000005)
✅ Rebuilt / restarted dev server after .env.local changes (NEXT_PUBLIC_* are inlined at build time)
✅ Set Auth redirect URLs (http://localhost:4886/auth/callback)
✅ Created 6 Storage buckets (product-images, brand-logos, hero-slides, blog-covers, downloads, avatars)
✅ npm run env:check PASSED
✅ npm run db:seed PASSED
✅ npm run db:verify PASSED (row counts + functions present)
```