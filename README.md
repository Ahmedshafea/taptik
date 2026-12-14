# TapTik — منيو إلكتروني وإدارة طلبات للمطاعم والكافيهات

نظام SaaS متعدد المحلات: كل محل يشوف بياناته بس. الواجهة عربي (RTL) افتراضي وإنجليزي.

**الخدمة الأساسية:** منيو إلكتروني بكود QR لكل فرع، واستقبال طلبات على الترابيزة أو دليفري، وشاشة طلبات للموظفين.
**الولاء إضافة مدفوعة:** برامج الأختام/النقاط وكروت المحفظة موجودة زي ما هي، بس بقت في مجموعة لوحدها اسمها «خدمة الولاء (إضافة)» وجواها باقة أعلى.

اسم المنتج ووصفه ولوجو بتيجي من **إدارة المنصة ← هوية المنتج**، وكل شاشة بتقرا منهم. لو مفيش قيمة محفوظة، الاسم الافتراضي «TapTik».

**التشغيل الحقيقي:** https://taptikapp.com على Vercel (من فرع `main` على GitHub)، وقاعدة البيانات Postgres على Supabase، والإيميلات عن طريق SMTP (Brevo) من إعدادات المنصة. فرع `cloudflare` نسخة من `main` لنسخة Cloudflare، وVercel مش بيبنيه. أسماء المتغيرات المطلوبة على Vercel في `.env.example`.

**النشر (مهم):** أي تعديل يتعمله push على فرع `next` بس، مش على `main`. اختبارات GitHub Actions (`.github/workflows/e2e.yml`) بتشتغل على `next`، ولو نجحت بتنقل `main` و`cloudflare` لنفس الـ commit تلقائيًا، وVercel بينشر `main`. لو اختبار فشل، الموقع الحقيقي بيفضل زي ما هو. أي migration لقاعدة البيانات بتتطبق على الإنتاج قبل الـ push على `next`.

**التشغيل على جهازك للتطوير** (اللي تحت): محتاج Postgres محلي و `DATABASE_URL`، من غير أي حساب مدفوع.

---

## التشغيل على ويندوز في 5 خطوات

1. نزّل **Node.js** نسخة LTS من <https://nodejs.org> وثبّتها (Next Next Next).
2. فك ضغط المشروع في **مجلد جديد** (متفكش فوق نسخة قديمة)، وافتح **PowerShell** جوه مجلد `loyalty-saas-v21` (Shift + كليك يمين → Open PowerShell here).
3. اكتب:
   ```
   npm install
   ```
4. بعد ما يخلص:
   ```
   npm run dev
   ```
5. افتح المتصفح على <http://localhost:3000>

مش محتاج تفتح أي حساب في أي مكان، ولا تحط أي مفتاح.

### صفحات المنيو
- **المنيو الإلكتروني** (`/menu`): الأقسام، رابط كل فرع، وكود QR للطباعة.
- **الأصناف** (`/menu/items`): صفحة مستقلة لإضافة وتعديل وحذف وترتيب الأصناف، وإيقاف أي صنف مش متوفر. زر «أضف صنف جديد» بيفتح صفحة كاملة فيها البيانات الأساسية (الاسم، السعر، الصورة، القسم) والتفاصيل الاختيارية تحت.

### أول استخدام
1. اضغط "أنشئ حساب محل" واكتب اسمك وبريدك وباسورد (6 حروف على الأقل).
2. معالج إعداد المحل: اسم المحل، الدولة، العملة، وبعده أول فرع.
3. خلصت. صفحة الفروع والموظفين والعملاء وشاشة الكاشير كلها شغالة ببيانات حقيقية.

> أول حساب بيعمل محل في النظام بيبقى **مالك المنصة**، وبيشوف قسم "إدارة المنصة" في القائمة الجانبية.

### بيانات تجريبية (بتشتغل لوحدها)
لو عايز بيانات تجريبية شغّل `npm run dev:demo` بدل `npm run dev`: بيتملا الملف بمحل تجريبي اسمه "مقهى الواحة" بفرعين و6 عملاء وبطاقاتهم. `npm run dev` العادي مبقاش بيضيفها لوحده، علشان الحسابات التجريبية باسورد معروف.
لو مسحت الداتابيز وحبيت ترجّعها من الأول: امسح `data/app.db` وشغّل `npm run dev` تاني، أو نفّذ `npm run db:seed` لوحدها.

اللوجينات دي (الباسورد للكل `Demo@2026`):

| البريد | الدور |
| --- | --- |
| `owner@demo.local` | مالك + مالك المنصة |
| `manager@demo.local` | مدير |
| `cashier@demo.local` | كاشير (فرع الملز) |

### الأمان والتشغيل في الإنتاج
- **مدير المنصة مش بيتحدد تلقائيًا**: أول حساب بيعمل محل بيبقى مالك محل عادي بس. عشان تدّي صلاحيات المنصة: `npm run admin:grant -- you@example.com` أو حدّد `PLATFORM_ADMIN_EMAIL` قبل التشغيل.
- **البيانات التجريبية للتطوير بس**: `npm run dev:demo` بيعمل seed، لكن `npm start` مبقتش بتعمله، والـ seed بيرفض يشتغل لو `NODE_ENV=production` إلا لو كتبت `npm run db:seed -- --demo`.
- **كلمات المرور**: 10 حروف على الأقل، وكلمات شائعة مرفوضة. في مسار «نسيت كلمة المرور؟» في صفحة الدخول: الرابط صالح ساعة ولمرة واحدة، وبعد التغيير كل الجلسات القديمة بتتقفل.
- **صفحة الجلسات**: من قائمة الحساب ← «الجلسات» تشوف كل الأجهزة الداخلة وتقفل أي واحدة مش عارفها. الخروج POST بس.
- **صفحة متابعة الطلب** بقت بالتوكن: `/m/<slug>/order/<token>` — رقم الطلب لوحده مش بيفتح حاجة.
- **حدود المحاولات**: الدخول والطلبات العامة والانضمام والدعوات ليها حد لكل دقيقة وسقف يومي، والرد 429 برسالة عربي.

### الصفحات ومين يشوفها

| الصفحة | مالك | مدير | كاشير |
| --- | :-: | :-: | :-: |
| الرئيسية `/dashboard` | ✅ | ✅ | — |
| برامج الولاء `/programs` | ✅ | ✅ | — |
| المنيو الرقمي `/menu` | ✅ | ✅ | — |
| الطلبات `/orders` | ✅ | ✅ | ✅ (فرعه بس) |
| الفروع `/branches` | ✅ | ✅ | — |
| الموظفون `/staff` | ✅ | ✅ | — |
| العملاء `/customers` | ✅ | ✅ | — |
| السجل `/log` | ✅ | ✅ | — |
| التنبيهات `/alerts` | ✅ | ✅ | — |
| الملخص اليومي `/digest` | ✅ | ✅ | — |
| رسالة لكل العملاء `/messages` | ✅ | ✅ | — |
| الاشتراك `/billing` | ✅ (يغيّر الباقة ويدفع) | ✅ (عرض بس) | — |
| شاشة الكاشير `/cashier` | ✅ | ✅ | ✅ |
| الإعدادات `/settings` | ✅ | — | — |
| إدارة المنصة `/admin` | مالك المنصة بس | — | — |

الكاشير لو حاول يفتح أي صفحة تانية بيترجع لشاشة الكاشير.

### الدعوات
من صفحة **الموظفين** → "دعوة موظف": تكتب بريده ودوره (والفرع لو كاشير)، وبعدها بيظهرلك **رابط الدعوة** تنسخه وتبعته له بنفسك. مش محتاج إيميل ولا مفتاح.

لو حبيت الدعوة تتبعت إيميل تلقائي بعدين: ضيف مفتاح Resend من **إدارة المنصة** (أو في ملف `.env.local`)، وساعتها هيتبعت لوحده.

### برامج الولاء (محرر البرنامج)
من القائمة → **برامج الولاء** (`/programs`). تقدر تعمل أكتر من برنامج، ولكل واحد:
- **النوع**: أختام (عدد الأختام + المكافأة) أو نقاط (نقطة لكل كام من العملة + جدول مكافآت بأكتر من مكافأة).
- **الشكل**: رفع لوجو (PNG أو JPG)، لون الخلفية، لون النص، اسم البرنامج، شروط مختصرة.
- **إعدادات الحماية**: الحد الزمني بين كل ختم (افتراضي 30 دقيقة)، أقصى مبلغ للفاتورة، وهل رقم الفاتورة إجباري.
- **معاينة حية**: الكارت بيتغير جنب الفورم وانت بتكتب، والحفظ لما تدوس حفظ بس.

### لينك الانضمام و QR والبوسترات
كل برنامج له لينك ثابت `/join/<slug>`. من صفحة البرامج أو من المحرر:
- **QR صورة PNG** جاهزة للطباعة.
- **PDF مقاس A5** للكاونتر.
- **PDF ستاند ترابيزة**: A5 بالعرض بيتطبق من النص، والوجه اللي جوّه فاضي.

الـQR والـPDF بيتولدوا جوه التطبيق نفسه (`src/lib/png.ts` و`src/lib/poster.ts`) — مفيش أي خدمة QR برة. الـPDF بيستخدم خط Noto Sans Arabic (رخصة OFL، في `assets/fonts`) عشان العربي يطلع مظبوط وموصول.

### المنيو الرقمي `/menu`

منيو للمطعم أو الكافيه جوه نفس النظام، عربي وإنجليزي:

- أقسام وأصناف: اسم عربي وإنجليزي، سعر، وصف قصير، وصورة اختيارية (PNG أو JPG أقل من 1.5 ميجا).
- **إخفاء الصنف لما يخلص**: زر «علّمه خلص» بيخفيه من منيو العملاء على طول، و«رجّعه متاح» بيرجّعه.
- الترتيب بالسهام (فوق/تحت) للأقسام والأصناف، والتعديل كله من الموبايل.
- **QR لكل فرع**: من نفس الصفحة فيه كود لكل فرع، مع لينك جاهز للنسخ وزرار تنزيل الصورة للطباعة. الكود بيفتح `/m/<كود الفرع>`.
- منيو العملاء `/m/<code>` بيفتح من غير حساب، وبيفتح بلغة العميل (عربي أو إنجليزي)، وفيه زرار لكارت الولاء لو فيه برنامج انضمام شغال.
- شكل المنيو من الإعدادات: وضع غامق أو فاتح، ولون أساسي للمحل (لو سيبته فاضي بنجيب اللون من اللوجو PNG، ولو مفيش بنستخدم الذهبي).
- أيقونة لكل قسم، وشارة «جديد» أو «مميز» على أي صنف، ووقت التحضير والسعرات خانتين اختياريتين.

### الطلبات `/orders`

العميل بيجمع طلبه من المنيو نفسه (زرار «أضف للطلب»)، والسلة بتتحفظ في متصفحه، وبعدين:

1. يختار «على الترابيزة» ويكتب رقم الترابيزة، أو «استلام من الكاشير».
2. يكتب اسمه وتليفونه وملاحظة للمطبخ (كلها اختيارية).
3. يبعت الطلب، فتظهرله صفحة متابعة بتتحدث لوحدها: طلب #رقم، الحالة، الأصناف، الإجمالي.

**الدفع في المحل بس، مفيش أي دفع أونلاين.** الطلب بيوصل لصفحة `/orders` عند الموظفين:

- الحالات: جديد → قيد التحضير → جاهز → تم التسليم، وفي أي وقت «إلغاء».
- زرار واحد بيقدّم الطلب للمرحلة اللي بعدها، والصفحة بتتحدث لوحدها كل 15 ثانية.
- الكاشير بيشوف طلبات فرعه بس؛ المالك والمدير بيشوفوا كل الفروع.
- الأسعار والأسماء بتتنسخ من المنيو وقت الطلب، فمفيش حاجة جاية من المتصفح بتحدد السعر.

المنيو نفسه فيه «إضافة للطلب» بس، من غير modifiers ولا أوردرات دليفري.

الصفحة الرئيسية `/` بقت landing page للمطاعم والكافيهات: الزائر بيشوفها، واللي داخل بحساب بيروح على طول لصفحته.

### صفحة الانضمام `/join/<slug>`
- عامة، من غير تسجيل دخول: بتعرض لوجو المحل واسم البرنامج والمكافأة والشروط.
- العميل بيكتب **اسمه ورقم موبايله**، ويوافق (اختياري) على استقبال العروض.
- لو عنده كارت في نفس البرنامج، بيفتح كارت موجود بدل ما يتعمل واحد جديد.
- **مفيش مكافأة ترحيب قبل أول ختم من الكاشير**: الكارت بيبدأ صفر، ونقاط الترحيب (لو محددة) بتتصرف مع أول عملية من الكاشير بس.

### كارت الويب `/card/<code>`
- كود الكارت عشوائي طويل (48 حرف) وميتخمنش، والرابط نفسه هو المفتاح.
- بيعرض اسم العميل والرصيد (أختام أو نقاط) وQR فيه كود الكارت — والكاشير بيبحث بكود الكارت أو برقم الموبايل.
- **PWA**: يتحمل على الشاشة الرئيسية (manifest لكل كارت + service worker) ويفتح من غير نت بعد أول مرة.
- فيه مكان جاهز لزرار **Save to Google Wallet** متعطّل حاليًا، هيتفعّل في المرحلة الجاية.

### شاشة الكاشير `/cashier`
مصممة للموبايل والتابلت: أزرار كبيرة، وحقول بحجم إصبع.

- **مسح QR بالكاميرا**: زرار "امسح كود العميل" بيفتح الكاميرا (مكتبة `html5-qrcode`)، وأول ما يقرأ كود الكارت بيروح على العميل على طول.
  لو الكاميرا مش مسموحة أو مش موجودة، بيفضل يظهر رسالة عربي واضحة والبحث برقم الموبايل أو كود الكارت شغال عادي. الكاميرا بتتقفل وبتتحرر لما تقفل الماسح أو تسيب الشاشة، والقفل المتكرر مش بيعمل خطأ.
- **بحث بالموبايل أو كود الكارت** لو الكاميرا مش متاحة.
- بعد ما العميل يظهر: **اسمه، الرصيد الحالي، والمكافآت المتاحة** لكل كارت عنده.
- **إضافة عملية**: برنامج أختام → ختم واحد. برنامج نقاط → النقاط = قيمة الفاتورة ÷ قيمة النقطة (الكسر بينزل لتحت)، يعني لو النقطة بـ 10 جنيه وفاتورة 37 جنيه = 3 نقاط.
- **رقم الفاتورة** إجباري أو اختياري حسب إعداد البرنامج، و**أقصى مبلغ** كذلك.
- **صرف مكافأة**: زرار استبدال → شاشة تأكيد بتقول هيتخصم كام من مين → أيوه اصرف. الرصيد بينزل في نفس اللحظة.
- أي عملية مرفوضة بترجع **رسالة عربي واضحة** للكاشير (مثال: "لسه بدري على ختم جديد — فاضل 12 دقيقة")، والمحاولة المرفوضة بتتسجل.

**كل عملية بتمر من دالة سيرفر واحدة** (`src/lib/cashier.ts` → `performOperation`) بتشتغل جوه **transaction** حقيقي على قاعدة البيانات، وبتراجع بالترتيب:
1. الكارت بتاع نفس المحل.
2. الكاشير حساب شغّال ومربوط بفرع من نفس المحل.
3. البرنامج شغّال والكارت مش موقوف.
4. الحد الزمني بين الأختام ما اتحرقش.
5. رقم الفاتورة ما اتستخدمش قبل كده في نفس المحل (وفيه unique index في الداتابيز كضمان تاني).
6. المبلغ تحت الحد الأقصى — لو أكبر، لازم **موافقة مدير**: المدير بيدخل إيميله وباسورده في نفس الشاشة والسيرفر بيتأكد إنه مدير/مالك في نفس المحل، والموافقة بتتسجل على العملية.
7. في الصرف: الرصيد يغطي المكافأة.

نجاح العملية = كتابة الحركة + تحديث الرصيد + تسجيل طلب تحديث كارت المحفظة (`updateWalletPass`، لسه stub بيسجل الطلب في `wallet_sync_queue` لحد ما إصدار المحافظ يتبني).

> ملاحظة: في الطلب مكتوب "Postgres function"، بس قاعدة البيانات هنا SQLite (ملف محلي)، فالمكافئ الحقيقي هو دالة سيرفر واحدة + transaction على الملف، مش دالة جوّه الداتابيز.

### التنبيهات
الصفحة الرئيسية فيها قسم **تنبيهات** بيتولد لوحده بعد كل عملية (تنبيه واحد لكل حالة في اليوم):
- كارت أخد **أكتر من 3 أختام في يوم**.
- كاشير عنده **5 محاولات مرفوضة أو أكتر في يوم**.
- كاشير **أعلى من ضعف متوسط زملائه** (بحد أدنى 5 عمليات).
وفي نفس القسم قائمة بالمحاولات المرفوضة وآخر العمليات. الحدود دي في `src/lib/alerts.ts` وسهلة التغيير.

### لوحة التحكم والتقارير

**الرئيسية `/dashboard`**: فوق فيها فلتر مدة (7 / 30 / 90 يوم) وفلتر فرع، وتحتها 9 أرقام:

- **عملاء جدد:** عملاء اتسجلوا في الفترة.
- **عملاء رجعوا:** عملاء لهم زيارات في يومين مختلفين أو أكتر داخل الفترة.
- **نسبة الرجوع:** اللي رجعوا ÷ اللي زاروا.
- **زيارات:** كل عملية كسب (ختم أو نقاط) = زيارة واحدة.
- **أختام / نقاط اتضافت** و**مكافآت اتصرفت** (عمليات الاستبدال).
- **إجمالي المبالغ المسجلة:** مجموع مبالغ العمليات، يعني اللي الكاشير سجله مش إيراد محسوب.
- **تنبيهات مفتوحة.**

وتحتها رسم خط للزيارات يوم بيوم، وعلى المحور تواريخ حقيقية. كل الأرقام بتيجي من دالة واحدة: `loadMetrics` في `src/lib/insights.ts`، فالصفحة والملخص اليومي والسجل بيحسبوا بنفس الطريقة.

**العملاء `/customers`**: بحث بالاسم أو الموبايل أو رقم الكارت، فلتر جاهز (كل العملاء / **مش رجعوا من 30 يوم** / نشطين آخر 30 يوم / عمرهم ما زاروا)، وترتيب. الأعمدة: الرصيد، عدد الزيارات، آخر زيارة.

**السجل `/log`**: كل العمليات وكل المحاولات المرفوضة في جدول واحد، بفلتر كاشير وفرع ومن تاريخ / لحد تاريخ، والمرفوض جنبه سببه بالعربي. زرار **تصدير CSV** بينزّل كل الصفوف المطابقة للفلتر (مش أول صفحة بس)، بترميز UTF-8 مع BOM عشان إكسل يفتح العربي صح، والأعمدة فيها النوع والمبلغ والأختام والنقاط ورقم الفاتورة والسبب.

**التنبيهات `/alerts`**: التنبيهات المفتوحة وتحتها زر **إغلاق**، وقسم تحتها باللي اتقفل. الإغلاق بيسجل مين قفله وامتى (`alerts.closed_at` و`closed_by`)، وعدد التنبيهات المفتوحة في الرئيسية بينقص فوراً.

**الملخص اليومي `/digest`**:

- الصفحة بتعرض نص الملخص كامل لكل يوم، وحالته (اتكتب محلياً / اتبعت بالإيميل / فشل).
- **دايماً** بيتكتب ملف محلي: `data/outbox/<اليوم>-<اسم المحل>.txt` و`.html`، وكمان سطر في جدول `digests`. يعني الملخص بيشتغل من غير أي مفتاح.
- الإيميل بيتبعت **بس** لو حساب الإيميل (Gmail بكلمة سر تطبيقات) متضاف في إعدادات المنصة، أو `SMTP_USER` و`SMTP_PASS` في `.env.local`. من غيره الصفحة بتقولك إنه مش مظبوط وبتفضل تكتب الملف.
- **بأمر واحد على جهازك** (والتطبيق شغال في نافذة تانية): `npm run digest`، أو ليوم معين: `npm run digest -- 2026-12-05`. لو التطبيق على بورت تاني: `APP_LOCAL_URL=http://localhost:3100 npm run digest`.
- **على Vercel بعد ما تنشر:** `vercel.json` فيه cron بينادي `/api/cron/digest` الساعة 4 الصبح UTC. لو حطيت `CRON_SECRET` في متغيرات البيئة، Vercel بيبعته تلقائياً كـ Bearer. من غير سر، الراوت بيقبل الطلبات من localhost بس. مفيش أي حاجة في التطبيق بتعتمد على Vercel.

**رسالة لكل حاملي الكارت `/messages`**: بتكتب عنوان وسطرين، وبتتضاف على كارت Google Wallet بتاع كل عميل عنده كارت مربوط بالمحفظة (addMessage). الحدود دي من توثيق Google نفسه (اتقرأ في 6 ديسمبر 2026):

- **3 رسائل بإشعار لكل كارت في 24 ساعة.** الرابعة Google بترفضها بـ QuotaExceededException، فالكود بيبعت الرابعة كـ `TEXT` (بدون إشعار) بدل ما يفشل، وده الحل اللي Google نفسها كاتبه.
- **10 رسائل كحد أقصى متخزنة على الكارت الواحد**، فلما نوصل للعاشر بنمسح الأقدم.
- **مفيش حد أقصى موثق على مستوى الـ issuer كله**؛ المذكور في التوثيق هو حد الكارت.

الصفحة بتقول لك بالعربي فاضل كام رسالة بإشعار لكل كارت وامتى الحد يرجع (بعد 24 ساعة من أقدم رسالة في النافذة)، ولو الحد خلص بترفض بلطف مع السبب والوقت. ولو مفاتيح Google مش مظبوطة، الصفحة بتقول كده بالعربي وبتخفي الفورم بدل ما تفشل.

### الاشتراكات والدفع (Paymob)

**النظام بيشتغل كامل من غير أي مفتاح.** لو مفاتيح Paymob فاضية، صفحة `/billing` بتشتغل في **وضع تجريبي** مكتوب عليه بوضوح: تغيير الباقة بيتطبق على طول، والدفع بيروح لصفحة محاكاة محلية بتبعت نفس الـ callback الموقّع للـ webhook، فدورة الاشتراك كلها تتجرب أوفلاين.

- **الباقات** (جدولان `plans` و `plan_prices`): المنيو، المنيو + الطلبات، المنيو + الطلبات + الولاء. لكل باقة حد فروع (فاضي = بلا حد) وقائمة مزايا (`csv_export` و `wallet_messages` و `daily_digest`)، وسعر مستقل لكل عملة بيع (جنيه مصري وريال سعودي).
- **تعديل الباقات** من **إدارة المنصة ← الباقات** (`/admin/plans`، مالك المنصة بس): الاسم والسعر لكل عملة وحد الفروع والمزايا والترتيب والتشغيل، وحفظ واحد. الأسعار لازم أرقام موجبة أو فاضية، والسعر الفاضي معناه «يُحدد قريبًا» مش صفر. التعديل بيظهر على `/billing` على طول.
- **عملة الاشتراك** هي عملة المحل وقت الاشتراك، وبتتعرض بنفس عملة المحل. لو الباقة مفيهاش سعر بالعملة دي، الكارت بيقول «يُحدد قريبًا» بدل ما يعرض رقم بعملة تانية، ومفيش شاشة فيها عملتين مع بعض.
- **تجربة 14 يوم:** أي محل جديد بياخد باقة Professional ومزاياها 14 يوم من غير كارت. المحلات الموجودة قبل التحديث بتاخد 14 يوم من أول تشغيل.
- **حالة الاشتراك بتتحسب على السيرفر** من وقت السيرفر وسجل الاشتراك، مش من أي قيمة جاية من المتصفح:
  - **نشط / تجريبي:** قبل تاريخ النهاية، كل حاجة شغالة.
  - **فترة سماح (7 أيام بعد النهاية):** كل حاجة لسه شغالة وفي إشعار أعلى كل صفحة للمالك والمدير.
  - **موقوف (بعد السماح):** شاشة الكاشير بتقف والمزايا المدفوعة بتتقفل. **العملاء والكروت والأرصدة والسجل بتفضل زي ما هي**، وكارت العميل على الويب بيفضل يفتح، وأول ما الدفع يتأكد الكاشير يرجع.
- **حدود الباقة بتتطبق في طبقة البيانات** (جنب `merchant_id`): إضافة فرع أو إعادة تفعيل فرع بترفض لو عدد الفروع النشطة وصل لحد الباقة، وتصدير CSV ورسايل المحفظة والملخص اليومي بيتحققوا من الباقة على السيرفر. **التخفيض بيتطبق فوراً ومفيش حاجة بتتمسح:** فروعك الحالية بتفضل، بس مش هتقدر تضيف.
- **المفاتيح من صفحة إدارة المنصة** (نفس مكان Resend وGoogle، الحقل الفاضي بيحافظ على القيمة المحفوظة، والأسرار بتظهر آخر حروفها بس): `paymob_api_key` (المفتاح السري، بيتبعت كـ `Authorization: Token ...`) و `paymob_public_key` (لصفحة الدفع) و `paymob_integration_id` (كارت) و `paymob_wallet_integration_id` (محافظ، اختياري) و `paymob_moto_integration_id` (للخصم من كارت محفوظ بس) و `paymob_iframe_id` (اختياري، بدل الـ public key) و `paymob_hmac_secret` و `paymob_billing_mode` و `paymob_base_url` (اختياري). **الوضع الحقيقي بيشتغل بس لما يكون فيه** المفتاح السري + HMAC secret + integration id + (public key أو iframe id). أي نقص = الوضع التجريبي.
- **التجديد:** `paymob_billing_mode` الافتراضي `link`: قبل النهاية بـ 3 أيام بيتعمل لينك دفع ويتبعت للمالك (ملف في `data/outbox/billing-*.txt` دايماً، وإيميل Resend لو فيه مفتاح). القيمة `saved_card` بتخصم من كارت محفوظ (لازم Paymob تفعّل حفظ الكروت وMOTO على حسابك)، ولو الخصم فشل أو مفيش كارت محفوظ بيتبعت اللينك. التشغيل بأمر واحد (والتطبيق شغال): `npm run billing`، وعلى Vercel `vercel.json` فيه cron `/api/cron/billing`. مفيش حاجة بتعتمد على Vercel.
- **الـ webhook:** `POST /api/paymob/webhook?hmac=...`. بيتحقق من توقيع HMAC (SHA-512) **قبل** أي حاجة ويرفض (401) أي توقيع غلط، وبيتأكد إن المبلغ والعملة هما المتوقعين، وتكرار نفس الـ callback ملوش أثر. في الوضع التجريبي بيقبل بس اللي متوقّع بسر محلي بيتولّد لوحده (`paymob_test_hmac_secret`). لتجربته من برّه الواجهة: `node scripts/paymob-test-webhook.mjs <special_reference> [amount_cents]` (و`--bad` بتبعت توقيع غلط).
- **اللي محدش يثبته غير دومين عام + حساب Paymob حقيقي:** إن Paymob نفسها توصل للـ webhook (محتاج `https` عام في `notification_url`، وعلى localhost مش هتوصل أبداً) وشكل الـ callback الفعلي، وصفحة الدفع الحقيقية و3DS والمحافظ، وإن حسابك مفعّل عليه حفظ الكروت وMOTO. كل ده اتجرب هنا على stub محلي بس.

### تثبيت شاشة الكاشير على الموبايل (PWA)
- من متصفح الموبايل: قائمة المتصفح → "إضافة إلى الشاشة الرئيسية" (Chrome على أندرويد بيعرض زرار تثبيت لوحده).
- **الكاميرا لازم تشتغل على `https` أو `localhost`**. لو فتحت من موبايل على `http://192.168.x.x:3000` الكاميرا مش هتشتغل، والبحث بالموبايل هيفضل شغال. حل عملي للتجربة: `npx next dev --experimental-https` أو نفق https.
- التثبيت الكامل (standalone) بيحتاج https برضه على الموبايل؛ على `localhost` من الكمبيوتر بيفتح في تاب عادي.

### فين البيانات؟
- كل حاجة في ملف واحد: `data/app.db`
- **نسخة احتياطية:** انسخ الملف ده.
- **بداية جديدة:** امسح `data/app.db` واكتب `npm run db:migrate`.
- لوجوهات البرامج بتتخزن في `data/uploads/` — انسخ الفولدر ده مع ملف الداتابيز في النسخة الاحتياطية.
- الملخصات اليومية بتتكتب في `data/outbox/` (نص + HTML) — مش مهمة للنسخة الاحتياطية، بتتعاد بأمر `npm run digest`.

### ملاحظات مهمة
- **عزل بيانات المحلات متطبق في كود التطبيق** (ملف `src/lib/repo.ts`)، لأن قاعدة البيانات SQLite مفيهاش RLS زي Postgres. كل استعلام بيفلتر على `merchant_id` اللي جاي من جلسة المستخدم نفسه، مش من أي حقل في الفورم.
- الباسوردات متخزنة بـ scrypt (من Node نفسه)، والجلسات في الداتابيز والكوكي `httpOnly`.
- مفاتيح الخدمات اللي بتضيفها في إدارة المنصة بتتخزن على السيرفر وبتظهر لك آخر 4 حروف بس، ومش بتوصل للمتصفح.
- **محفظة Google** مبنية وشغالة (اختياري): تحتاج Issuer ID ومفتاح حساب خدمة من حسابك في Google، وتفاصيلها تحت. **محفظة Apple** لسه مش مبنية: محتاجة شهادة من Apple، والجداول جاهزة لها (`wallet_passes`).
- نسيت الباسورد؟ مفيش استرجاع بالإيميل دلوقتي؛ المالك يقدر يعمل دعوة جديدة لنفس البريد من صفحة الموظفين.
- تسجيل العميل في صفحة الانضمام بالاسم والموبايل بس. تسجيل الدخول بـ Google محتاج حساب Google Cloud ومفتاح، فمكانه متساب في الجدول (`customers.auth_provider` و`customers.external_id`) لحد ما تقرر.
- عشان محدش يفتح كارت حد تاني برقم موبايله، الانضمام بيرفض الرقم لو الاسم مختلف عن الاسم المسجل.

---

## محفظة Google (اختياري تماماً)

النظام بيشتغل كامل من غير أي حاجة من Google. لو عايز زرار "Add to Google Wallet" يشتغل:

1. **Issuer ID:** ادخل على Google Pay & Wallet Console (pay.google.com/business/console)، سجّل كـ issuer، وانسخ الـ Issuer ID (رقم طويل).
2. **تفعيل الـ API:** في Google Cloud Console اختار مشروع واعمل Enable لـ "Google Wallet API".
3. **حساب خدمة:** IAM & Admin ← Service accounts ← Create. مش محتاج تدّيله أي Role جوه Google Cloud. ادخل على Keys ← Add key ← JSON ونزّل الملف.
4. **ربطه بالـ Issuer:** في Google Pay & Wallet Console ← Users ← Invite a user، اكتب إيميل حساب الخدمة واديله صلاحية **Developer** (ده الـ role المطلوب).
5. **حط القيم** (واحدة من الطريقتين، والـ environment ليه الأولوية):
   - متغيرات بيئة: `GOOGLE_WALLET_ISSUER_ID` و `GOOGLE_WALLET_SA_KEY` (محتوى ملف الـ JSON كله أو base64 منه).
   - أو من صفحة مدير المنصة ← مفاتيح المزوّدين (`google_wallet_issuer_id`, `google_wallet_sa_key`).
6. **`APP_BASE_URL`:** لازم يكون دومين https عام (مثلاً `https://cards.example.com`)، لأن Google هي اللي بتجيب الصور بنفسها. على `localhost` النظام بيشتغل عادي لكن من غير صورة الأختام (heroImage) ومن غير تحديث كلاس البرنامج.
7. أول ما الـ Issuer يكون في وضع Demo، Google بتقبل الكروت لحسابات الاختبار بس. لازم تطلب Publishing access من الـ Console عشان أي عميل يضيف الكارت.

لو Google وقفت أو رفضت: العملية عند الكاشير بتكمل عادي، والتحديث بيتحط في طابور وبيتعاد بتأخير متزايد (1، 5، 15 دقيقة... لحد 8 محاولات). تقدر تشوف الأخطاء وتدوس "جرّب تاني دلوقتي" من صفحة مدير المنصة، أو من الطرفية: `WALLET_CRON_SECRET=xxx npm run wallet:sync` (والتطبيق شغال بنفس القيمة).

# English

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js 15 (App Router) + TypeScript + React 19 | server components + server actions, one process, no separate API |
| UI | Tailwind CSS + shadcn/ui (vendored in `src/components/ui`) | RTL-safe logical properties, no runtime dependency on a UI service |
| i18n | next-intl, locale in a cookie (`NEXT_LOCALE`), Arabic default + RTL | no `/ar` `/en` prefixes, so URLs stay simple |
| Database | SQLite file `data/app.db` through **sql.js** (WebAssembly) | pure JS/WASM: `npm install` needs no compiler, no Python, no Docker on Windows |
| Auth | app-owned: `users` + `sessions` tables, scrypt hashes, httpOnly cookie | zero external accounts, works offline |
| Email | optional Resend REST call | invites work as copyable links without it |
| QR + print PDFs | generated in process: `qrcode-generator` for the matrix, a hand-written PNG encoder, `pdf-lib` for the posters | no QR service, no image library, no native build |

## Requirements

Node.js 20 or newer (built and tested on Node 22). Windows, macOS or Linux. No build tools, no Docker, no accounts, no keys.

## Scripts

| Command | What it does |
| --- | --- |
| `npm install` | installs dependencies (sql.js ships a `.wasm` file, nothing compiles) |
| `npm run dev` | applies pending migrations, then starts Next on <http://localhost:3000> |
| `npm run build` | migrations, then a production build |
| `npm run start` | migrations, then serves the production build |
| `npm run db:migrate` | applies `db/migrations/*.sql` to `data/app.db` (idempotent) |
| `npm run db:seed` | optional demo merchant, branches, customers, cards, logins |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint with Next's rules on `src` and `tests` (also run on GitHub before the E2E tests) |
| `npm run test:e2e` | end-to-end checks in `tests/e2e` against a running build; needs `DATABASE_URL` (the app's database, migrated and seeded) and `E2E_BASE_URL` (default <http://localhost:3000>). GitHub runs them on every push to main (`.github/workflows/e2e.yml`); set `APP_DATABASE_URL` (the restricted `menuos_app` role) to also run the row level security check |
| `npm run digest` | writes yesterday's digest for every shop (and emails it when a Resend key is set); the app must be running |
| `npm run digest -- 2026-12-05` | the same for one day, forcing a re-run |
| `npm run billing` | creates renewal payment links (or charges saved cards) for subscriptions ending within 3 days; app must be running |
| `node scripts/paymob-test-webhook.mjs <special_reference> [cents] [--bad]` | sends a signed TEST callback to `/api/paymob/webhook` (test mode only) |
| `npm run wallet:sync` | drains the Google Wallet retry queue and pending wallet messages; needs `WALLET_CRON_SECRET` set on the app too |

## How it works

**Migrations.** Plain SQL files in `db/migrations`, applied in filename order and recorded in the `_migrations` table. `npm run dev`, `npm run build` and `npm run start` run the migrator first, and `src/lib/db.ts` also applies anything pending the first time the database is opened. Adding a table = drop a new `.sql` file in that folder.

**Auth.** `POST`-style server actions create a row in `sessions` and set a `loyalty_session` httpOnly cookie for 30 days. Passwords are hashed with scrypt (`scrypt$N$salt$hash`) using only `node:crypto`. Middleware only checks that the cookie exists; the real checks (session row valid, staff row active, role, merchant) run on the server in `src/lib/auth.ts`.

**Tenant isolation.** SQLite has no row level security, so it is enforced in the data layer: `src/lib/repo.ts` is the only module that touches the database, and every tenant query takes a `merchantId` and puts it in the `WHERE` clause. Callers always pass `staff.merchant_id` from the signed-in session, never a value from a form. Cross-tenant reads/writes were tested (see below).

**Roles.** `owner` (everything, including merchant settings), `manager` (dashboard, branches, staff, customers, cashier), `cashier` (cashier screen only, bound to one branch). Guards live in `requireRole()` per page and are re-checked inside every server action.

**Invites.** Creating a staff row with `status='invited'` and an `invite_token` produces `/invite/<token>`; the owner copies it from the Staff page. The invited person sets their name and password there, and the staff row is linked to that user. If the mail account (Gmail SMTP) is set in the platform settings, or `SMTP_USER`/`SMTP_PASS` in `.env.local`, the same link is also emailed.

**Platform admin.** `staff.is_platform_admin` marks the platform owner. The first account that creates a merchant gets the flag; later owners do not. `/admin` (provider keys), `/admin/links` (hosting/domain links) and `/admin/merchants` (all tenants, read-only counts) are guarded server-side. Secrets are read on the server only; the UI shows a mask with the last 4 characters, and an empty field keeps the stored value.

**Programs.** A merchant can run several programs. `type` is `stamps` (N stamps for a reward) or `points` (points per currency unit plus a rewards table in `program_rewards`). The editor writes `name`, colours, logo, terms and the protection settings, and a live preview beside the form redraws as you type. Logos are stored under `data/uploads` and served back through `/api/media/<file>`; uploads are restricted to PNG/JPEG and checked by magic bytes, not by the declared type.

**Cashier operations.** Every earn and redemption goes through one server-side function, `performOperation()` in `src/lib/cashier.ts`. The brief asked for a Postgres function, but the database here is a SQLite file, so the equivalent is that function running inside a real `BEGIN IMMEDIATE` / `COMMIT` transaction (`withTransaction()` in `src/lib/db.ts`); the callback is synchronous because sql.js has a single connection. Checks run in order: the card belongs to the cashier's merchant, the staff row is active and bound to a branch of that merchant, the program is active and the card is not suspended, `min_minutes_between_stamps` has not been violated on that card, the invoice number has not been used in this merchant (also a partial unique index on `transactions(merchant_id, invoice_number)`), the amount is under `max_invoice_amount` or a manager approved it, and for a redemption the balance covers the reward. A refusal rolls the transaction back and is then written to `cashier_attempts` in its own statement, so no rejected attempt is lost; the cashier gets a specific Arabic message. On success the function writes the transaction, updates the card and customer, and queues a wallet update. Points are `floor(amount / currency_per_point)`; a stamps program adds exactly one stamp.

**Manager approval.** An amount above the program maximum opens an approval panel on the same screen. The manager (or owner) of that same merchant types their email and password; the server verifies the hash and that the staff row is `manager`/`owner` for that merchant, then stores `approved_by_staff_id` on the transaction. The cashier's own credentials cannot approve.

**Alerts.** `src/lib/alerts.ts` re-derives the merchant's current day (in the merchant's timezone) after every operation and inserts at most one row per condition per day, keyed by `alerts.dedupe_key`: a card taking more than 3 stamps in a day, a cashier with 5 or more rejected attempts in a day, and a cashier above twice the peer average with at least 5 operations. The thresholds are constants at the top of that file.

**Cashier PWA.** `/cashier` is mobile-first with large touch targets, a camera scanner (`html5-qrcode`, loaded dynamically so it never reaches the login pages), and phone/card-code search as the fallback. `/cashier/manifest.webmanifest` gives it its own install scope, and `/sw.js` is registered with `scope: '/cashier/'`; the worker deliberately caches nothing under `/cashier/` so balances are never stale, which means the cashier screen needs a connection while the customer card still works offline.

**Protection rules.** The same rules also back the older dashboard flow: `min_minutes_between_stamps` blocks a second stamp too soon (checked against the card's last earn transaction), `max_invoice_amount` requires a manager above the limit, and `invoice_required` rejects a missing invoice number. A welcome bonus is granted inside the same operation on the first earn only, never at join time.

**Join link and QR.** Every program has a permanent `/join/<slug>`. The QR PNG (`/api/qr`) is drawn from the module matrix by a small PNG encoder in `src/lib/png.ts`; the A5 poster and the folding table stand (`/api/programs/<id>/poster?format=a5|stand`) are built with `pdf-lib`, embed the merchant logo and a Noto Sans Arabic font (OFL, `assets/fonts`), and require a signed-in owner or manager. Arabic in a PDF needs bidi handling that pdf-lib does not do, so `src/lib/pdf-text.ts` splits a line into Arabic and Latin runs and places them in visual order; that is why digits inside Arabic text are not reversed.

**Public join page.** `/join/<slug>` shows the logo and the reward, then takes a name and a mobile number (plus an optional marketing opt-in). One card per customer per program: an existing card is opened instead of issuing a new one. The card starts at zero, so no welcome reward is active before the first cashier operation. Because there is no customer login yet, a number that is already registered is only opened when the typed name matches the stored one.

**Web card.** `/card/<code>` is a PWA: a per-card `manifest.webmanifest`, a service worker scoped to `/card/`, generated icons, and an add-to-home-screen affordance. The code is 24 random bytes in hex (48 characters), so the URL is the bearer secret. The QR on the card holds the card code, which the cashier can search by. A disabled "Save to Google Wallet" button marks where the wallet pass will go.

## Google Wallet (optional)

Nothing in the app needs Google to boot, to run the cashier or to save a program.

- Config: `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SA_KEY` (service account JSON, raw or base64). The same two values can be saved on the platform admin page (`google_wallet_issuer_id`, `google_wallet_sa_key`). The environment wins when both are set.
- Class id `<issuerId>.program_<programId>`, written (POST, PATCH on 409) after every program create/save with merchant name, logo, background colour, programName, reward text and `reviewStatus: UNDER_REVIEW` (a `draft` class cannot create objects; Google approves it itself).
- Object id `<issuerId>.card_<cardId>`: `accountName`, `accountId`, `barcode` QR_CODE with the card code, `loyaltyPoints` (stamps: label "6 / 9", balance int 6; points: label "نقاط", balance int N) and, for stamps programs, `heroImage` = `/api/wallet/stamp?program=<id>&count=<n>`, generated in process (1032x336 PNG, no storage).
- `APP_BASE_URL` is the one absolute base used for images and save-link origins. If it is localhost or a private address, `heroImage` is omitted and the class is not pushed (Google must fetch the class logo itself). The pass still saves.
- Save link: `GET /api/wallet/save?code=<card code>` signs a JWT (RS256, `node:crypto`) with the service account and redirects to `https://pay.google.com/gp/v/save/<jwt>`. The card page shows Google's official button asset, or a disabled one with a plain Arabic note when not configured.
- Card creation and every earn/redeem only insert a row in `wallet_sync_queue`. The queue drains after the response (`after()`), from the admin "Retry now" button, or `WALLET_CRON_SECRET=x npm run wallet:sync`. Backoff 1, 5, 15, 30, 60, 120, 240, 480 min, then `failed`. Errors show in the platform admin page only.
- Needs Google to prove: token grant, acceptance of class/object JSON, class approval, rendering in the Wallet app, Demo-mode limits.

## Data model

Tenant tables (all carry `merchant_id`): `branches`, `staff`, `programs`, `customers`, `cards`, `transactions`, `wallet_passes`, `alerts`, `subscriptions`. Platform tables: `merchants`, `users`, `sessions`, `platform_settings`, `platform_links`, `_migrations`.

| Table | Fields |
| --- | --- |
| `merchants` | id, name, slug, country, currency, phone, email, logo_url, timezone, default_locale, onboarding_completed, created_at, updated_at |
| `branches` | id, merchant_id, name, code (unique per merchant), address, city, country, phone, is_active, created_at, updated_at |
| `staff` | id, merchant_id, user_id, email (unique per merchant), full_name, phone, role (owner/manager/cashier), branch_id, status (invited/active/disabled), is_platform_admin, invite_token, invited_at, accepted_at, created_at, updated_at |
| `programs` | id, merchant_id, name, slug (unique, used by `/join`), description, type (points/stamps/cashback), currency_per_point (how much one point costs, used by the cashier), points_per_currency, stamps_required, reward_title, reward_description, reward_cost_points, logo_url, background_color, text_color, terms, min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points, join_enabled, is_active |
| `program_rewards` | id, merchant_id, program_id, title, cost_points, description, sort_order, is_active |
| `customers` | id, merchant_id, full_name, phone (unique per merchant), email, birthday, notes, total_visits, total_spent, marketing_opt_in, auth_provider (local; seam for Google), external_id, created_at, updated_at |
| `cards` | id, merchant_id, customer_id, program_id (unique per customer), card_number (unique, short, for staff), card_code (unique, 48 random hex chars, the web card secret), welcome_granted, points, stamps, balance, status (active/suspended/expired), issued_at, expires_at, last_visit_at |
| `transactions` | id, merchant_id, card_id, branch_id, staff_id, type (earn/redeem/adjust/refund), amount, points, stamps, note, invoice_number (unique per merchant), approved_by_staff_id, created_at |
| `cashier_attempts` | id, merchant_id, branch_id, staff_id, card_id, kind (earn/redeem), amount, invoice_number, reason (the rejection code), created_at |
| `wallet_sync_queue` | id, merchant_id, card_id, platform, reason (earn/redeem), status (queued/sent/failed), created_at |
| `wallet_passes` | id, merchant_id, card_id, platform (apple/google), serial_number, pass_type_id, auth_token, status, last_pushed_at |
| `alerts` | id, merchant_id, type (low_balance/expiring_card/inactive_customer/system/card_velocity/cashier_rejections/cashier_outlier), title, body, severity, audience, is_read, dedupe_key (unique), related_customer_id, related_card_id, created_at, closed_at, closed_by |
| `subscriptions` | id, merchant_id (unique), plan_id (references plans), plan (= plan_id), status (trialing/active/past_due/canceled), price_per_month, currency, trial_ends_at, current_period_start, current_period_end (access runs to this instant; grace and block are computed from it), provider, provider_ref, card_token + card_masked + card_brand (saved card, never card numbers), renewal_notice_for |
| `users` | id, email (unique), password_hash, full_name, created_at |
| `sessions` | id, user_id, expires_at, created_at |
| `plans` | id, name, price (major units), currency, branch_limit (null = unlimited), features (JSON), sort_order, is_active |
| `payments` | id, merchant_id, plan_id, amount_cents, currency, kind (checkout/renewal_link/renewal_card), provider (paymob/test), status (pending/paid/failed), special_reference (unique), provider_order_id, provider_txn_id, payment_url, paid_at |
| `webhook_events` | id, provider, event_key (unique, makes a repeated callback a no-op) |
| `digests` | id, merchant_id, day_key (unique per merchant), recipient, subject, body_text, outbox_path, status (written/sent/failed), error, created_at, updated_at |
| `wallet_messages` | id, merchant_id, header, body, notify, created_by, created_at |
| `wallet_message_deliveries` | id, merchant_id, message_id, card_id, object_id, message_type (TEXT/TEXT_AND_NOTIFY), status (queued/sent/failed), attempts, last_error, next_attempt_at, pruned, sent_at, created_at, updated_at |
| `platform_settings` | key, label, value, is_secret, updated_by, updated_at |
| `platform_links` | id, label, url, kind (hosting/domain/docs/other), is_active, created_at, updated_at |

## Verified

- `npm install` and `npm run build` complete with no errors (TypeScript checked with `tsc --noEmit`).
- `npm run db:migrate` creates the schema; `npm run db:seed` loads the demo merchant.
- Data layer exercised end to end: purchase accrual, reward redemption, manual adjust, negative-balance guard, invite create/accept/reuse guard, dashboard counts, platform settings and links.
- Tenant isolation checked: a second merchant sees none of the first merchant's customers or branches, and cannot post a transaction against the first merchant's card.
- Served pages checked over HTTP: login renders `lang="ar" dir="rtl"`; owner sees dashboard, branches, staff, customers, cashier, settings and admin; cashier is redirected from dashboard, staff and admin to `/cashier`.
- Phase 2 checked end to end over HTTP against `next start` (44 assertions, all passing): programs list and editor render, the editor save persists the protection settings, the public join page renders without a session, joining creates a card that starts at zero, joining again with the same name and number opens the same card, a different name on the same number is refused, `/card/<code>` and its manifest render, the QR and icon endpoints return real PNGs, both posters return real PDFs (401 without a session, 404 for an unknown program), the cashier finds the customer by card code and by phone, the first stamp is recorded, a second stamp inside 30 minutes is refused, an invoice above the maximum is refused, a missing invoice number is refused, a valid invoice is stored on the transaction, and the welcome bonus lands only with the first purchase (30 spent + 20 welcome = 50).
- The generated posters and the card icon were rendered to images and inspected by eye: Arabic joins correctly, digits inside Arabic are not reversed, the logo is embedded, and the A5 and table-stand layouts have no overlapping text.
- Phase 3 checked over HTTP against `next start` with a freshly migrated and seeded database (25 assertions, all passing): the cashier screen renders with its manifest, the manifest is served with `scope: /cashier`, search by mobile finds the customer, a stamp is added, a second stamp inside the 30 minute interval is refused with `too_soon`, a 37 invoice on the points program yields exactly 37 points, the same invoice number is refused the second time with `invoice_used`, an amount above the maximum returns `needs_approval`, a wrong manager password returns `approval_invalid`, the right one lets the operation through, the redeem confirmation is shown before anything is deducted, the redemption succeeds and the balance drops, a reward above the balance returns `not_enough_points`, a card belonging to another merchant returns `card_not_found`, a cashier with no branch returns `cashier_branch_required`, a cashier is still bounced off `/dashboard`, and both alert types (a card with 4 stamps in a day, a cashier with 5 rejections) appear on the owner's dashboard.
- The database was read back after that run: 7 rejected attempts, one row per reason; 7 earn and 1 redeem wallet-sync rows; one `INV-77` transaction and one transaction carrying `approved_by_staff_id`; the two alerts with their dedupe keys; the customer's balances at 6/8 stamps and 107 points (120 + 37 - 50); and a hand-written duplicate invoice insert rejected by the unique index.
- The cashier screen was rendered in headless Chrome at phone (390x844) and tablet (820x1180) sizes and inspected: the search and scan controls, the customer panel, both card types, the reward rows with the confirmation panel open, the approval panel, the scanner dialog with a live camera stream, and the dashboard alerts.

- Phase 5 (dashboard, log, alerts, digest, wallet messages) checked over HTTP against `next start`/`next dev` on a database seeded with 90 days of activity across 2 branches and 3 staff, then every headline number was recomputed with plain SQLite and the two agreed for all three periods:
  - 7 days: 5 visitors, 0 returning, 0%, 5 visits, 5 stamps, 1 reward, 250 SAR, 14 new customers. 30 days: 9 visitors, 3 returning, 33.3%, 16 visits, 16 stamps, 3 rewards, 975 SAR. 90 days: 14 visitors, 13 returning, 92.9%, 73 visits, 73 stamps, 4 rewards, 4,915 SAR.
  - The visits chart was rendered from the page's own SVG in headless Chrome and looked at: Arabic day-month labels under the axis, no overlap, the last day labelled, points on real values.
- The log page and the CSV export were compared row for row: the page reported 82 rows / 77 done / 5 rejected / 4,915 SAR / 41 stamps, and the downloaded CSV parsed to 82 rows, 77 ok, 5 rejected, 4,915 and 41. Each rejected row carries its Arabic reason (invoice already used, too early for a new stamp, amount too small), and the CSV opens as UTF-8 with a BOM.
- Closing an alert from the page ran the server action and the open count on `/alerts` and on the dashboard dropped from 3 to 2; the database shows the row with `closed_at`/`closed_by` filled.
- The digest was produced locally with no Resend key: `npm run digest` wrote `data/outbox/2026-12-05-مقهى-الواحة.txt` and a `digests` row with status `written`, and its text was read (operations, per-cashier totals, rejected attempts, open alerts). The same run with `RESEND_API_KEY` and `RESEND_API_URL` pointed at a stub captured one POST to the Resend API whose `text` was byte-identical to the outbox body, and the row flipped to `sent`.
- Wallet messages: with the Google base pointed at a stub, three campaigns delivered 9 `addMessage` calls with the captured body `{"message":{"id":"offer_…","header":"…","body":"…","messageType":"TEXT_AND_NOTIFY"}}` to `POST /loyaltyObject/{id}/addMessage`. A fourth campaign was refused before sending, and the page showed the Arabic refusal with the reset time plus `فاضل لك 0 من 3`. A queued delivery for a card that already had 3 notifying messages in 24 hours went out as `messageType: "TEXT"` instead of failing.
- With no Google credentials and no Resend key: `/messages` renders the Arabic "needs a Google Wallet connection" note instead of the form, `/digest` shows the "no key, files only" note, and both pages return 200. The cashier is redirected to `/cashier` from `/log`, `/alerts`, `/digest`, `/messages`, `/customers` and `/dashboard`.
- `tsc --noEmit` and `npm run build` pass, and the zip was extracted fresh, installed and started once.

- Phase 6 (plans, trial, billing, Paymob) was run against `next dev` on a fresh database, using signed payloads and a local stub for Paymob's API:
  - Signup: `createMerchantForUser` (the function the signup and onboarding action calls) gave a new shop plan `professional`, status `trialing`, trial end exactly 14 days ahead, state `trial`, all three features, branch limit 5.
  - Plan change in test mode applied at once. In live mode a dearer plan (starter to business) stayed on the old plan until the signed callback arrived; a cheaper or equal one applied at once.
  - Webhook: a wrong signature returned 401 and changed nothing; no signature returned 401; a correctly signed payload with the wrong amount returned 400; the correctly signed one returned 200, marked the payment paid, activated the subscription and extended it by 30 days; the same payment sent again returned `duplicate`. In live mode a payload signed with the test secret returned 401 and one signed with the live HMAC secret returned 200.
  - The transaction HMAC field order comes from Paymob's page, and the string the code builds for the sample object on that page is identical to the page's sample string. The sample's HMAC value could not be reproduced because the secret behind it is not published.
  - Grace and block: period ended 3 days ago gave state `grace`, a notice with 4 days left, and a cashier stamp went through. Period ended 10 days ago gave `blocked`: the cashier page showed the stopped notice, the earn action posted straight to the server was refused with `subscription_blocked` and logged as a rejected attempt, the stamp count did not change, and the customer, card and transaction counts were identical before and after. The customer web card and the customers page still showed the data. A signed payment then unblocked the cashier.
  - Downgrade: professional with 3 branches to starter kept all 3 branches, and creating a branch or re-activating an inactive one was refused on the server with `plan_branch_limit`. CSV export returned 402 on starter and 200 on professional; the digest page and run were refused on starter.
  - Renewals: a shop ending in 2 days got one payment link and an outbox file, a second run in the same period did nothing, saved-card mode charged the saved token (in test mode through the signed callback), and with no token it fell back to the link.
  - Paymob API shape against a stub: `POST /v1/intention/` with `Authorization: Token <secret>`, amount in cents, `payment_methods` from the card and wallet integration ids, `special_reference`, `notification_url`, `redirection_url`; checkout link `https://eg.checkout.paymob.com/?publicKey=..&clientSecret=..`; a saved-card renewal made an intention on the MOTO integration and then `POST /api/acceptance/payments/pay` with `source: { identifier: <token>, subtype: "TOKEN" }` and the intention's payment key.
  - Not tested: the cashier create-customer and issue-card actions while blocked (the gate is in the code, only the earn action was posted); the real Paymob servers; delivery of a callback from the internet.

## Known limitations

- One staff row per user: a person belongs to one merchant. Multi-merchant membership would need a merchant switcher and a change to the `user_id` uniqueness.
- The database is a single file opened by one Node process; fine for local use and a single small server, not for several app instances at once.
- No password reset by email yet (an owner can re-invite the same address).
- Apple Wallet passes are not implemented (they need an Apple certificate); `wallet_passes` is the seam. Google Wallet is implemented and optional.
- Customers register with a name and a mobile number. Google sign-in is not built: it needs a Google Cloud account and a key, which the project deliberately avoids. `customers.auth_provider` and `customers.external_id` are the seam for it.
- With no customer login, a phone number that is already registered only re-opens that card when the typed name matches the stored one. A real check would need a one-time code by SMS.
- The PDF posters use a bundled Arabic font and a simple two-direction line layout. Very long mixed-script lines wrap by word, not by full bidi reordering.
- Locale is stored in a cookie, so there are no separate `/ar` and `/en` URLs to index.
- Camera access needs `https` or `localhost`. Opening the app from a phone at `http://192.168.x.x:3000` shows the scanner's permission message instead of a camera; phone search keeps working. Full PWA install on a phone also needs https.
- The cashier service worker caches nothing, so the cashier screen needs a connection (the customer web card still works offline).
- Alert titles are written into the database in Arabic when the alert is created, so they stay Arabic if you switch the interface to English.
- Paymob: the HMAC order, intention body, checkout URL and saved-card flow follow Paymob's current docs (https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback, .../hmac-for-card-tokens, .../intention-apis/create-intention, .../pay-with-saved-cards/mit, .../checkout-experiences/unified-checkout-redirection). The docs page for the MIT pay request hides its parameter table, so the `Authorization` header on that call and its exact response are unverified. A card-token callback is matched to a shop by `order_id`, a payment callback by `order.merchant_order_id` (our `special_reference`) with `order.id` as fallback; both need a real callback to confirm.
- Plan prices are placeholders in EGP (Paymob integrations are per currency, so all plans share one). There is no plans editor page yet: edit the `plans` table.
- There is no cancel-subscription button; a subscription that is not renewed runs out, then grace, then block.
- The digest command needs the app running (`npm run digest` calls `/api/cron/digest` on localhost); it is not a standalone CLI. On Vercel the cron calls the same route.
- The notifying-message limit is 3 per card per 24 hours and 10 stored messages per card, enforced in code. Google documents no per-issuer message cap; if it throttles, the delivery row records the error and retries.

## Deploying later (not needed now)

The app is a normal Next.js server, so any Node host works: keep `data/` on a persistent disk, run `npm run build` then `npm run start`, and set `NEXT_PUBLIC_APP_URL` so invite links point at the real domain. That step is deliberately out of scope here.
