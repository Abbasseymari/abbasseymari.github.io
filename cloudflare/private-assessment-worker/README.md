# سامانه آزمون خصوصی سیمری

این Worker مستقل از `seymari-assessment-ai` است و برای مدیریت لینک‌های اختصاصی اجرای آزمون، پرونده مراجعان و نتایج خصوصی ساخته می‌شود.

## وضعیت
- هسته API، رابط‌های مدیر و مراجع، طرح D1 و ماژول‌های نمره‌گذاری BDI-II و BAI پیاده‌سازی شده‌اند.
- پایگاه داده مستقل `seymari-private-assessments-db` در Cloudflare D1 ساخته شده و شناسه آن در `wrangler.toml` ثبت شده است.
- بانک‌های نسخه ۱.۰ آزمون BDI-II و BAI در مخزن خصوصی `Abbasseymari/seymari-assessment-bank` ثبت شده‌اند.
- استقرار Worker و اجرای migration از طریق Cloudflare Workers Builds در انتظار اتصال مخزن به حساب Cloudflare است.

## معماری
- رابط کاربری: `/private/admin/` و `/private/assessment/` در سایت
- API: دامنه `private-api.seymari.ir`
- Worker: `seymari-private-assessments`
- D1: دیتابیس مستقل با محدوده جغرافیایی EU
- لینک مراجع: توکن ۲۵۶ بیتی در fragment آدرس؛ توکن در URL ارسالی به سرور یا Referer قرار نمی‌گیرد.
- داده‌های هویتی، پاسخ‌ها، نمره‌ها و گزارش‌ها: رمزنگاری AES-GCM در سطح برنامه؛ کلید فقط در Worker Secret.
- بانک سؤال: فقط در مخزن خصوصی GitHub؛ Worker با GitHub token فقط‌خواندنی و از طریق GitHub API آن را دریافت می‌کند.
- D1: هیچ متن سؤال یا گزینه‌ای ذخیره نمی‌کند؛ فقط فراداده نسخه، پرونده، لینک، پاسخ، نتیجه و گزارش را نگه می‌دارد.

## استقرار با Cloudflare Workers Builds
تنظیمات پروژه برای استقرار از مخزن GitHub آماده شده است:
- Repository: `Abbasseymari/abbasseymari.github.io`
- Production branch: `main`
- Root directory: `cloudflare/private-assessment-worker`
- Build command: خالی
- Deploy command: `npm run deploy`
- Worker name در `wrangler.toml`: `seymari-private-assessments`

فرمان استقرار ابتدا migrationهای موجود در `migrations/` را روی دیتابیس راه دور و از طریق binding با نام `DB` اجرا می‌کند و سپس Worker را منتشر می‌کند. Bindingهای `DB`، `AUTH_LIMITER` و `AI` در `wrangler.toml` تعریف شده‌اند.

## Secrets و دامنه
1. با اسکریپت محلی `ADMIN_PASSWORD=<رمز-قوی> npm run secrets` سه مقدار تولید کنید.
2. خروجی را فقط در بخش Settings > Variables and Secrets مربوط به Worker، به‌عنوان Secret با نام‌های `ADMIN_PASSWORD_SALT`، `ADMIN_PASSWORD_HASH` و `DATA_ENCRYPTION_KEY` ثبت کنید. این مقادیر را در GitHub، کد یا پیام‌رسان قرار ندهید.
3. یک Fine-grained Personal Access Token فقط‌خواندنی بسازید که دسترسی آن فقط به مخزن `seymari-assessment-bank` و مجوز Contents: Read-only محدود باشد؛ آن را با نام Secret برابر `ASSESSMENT_BANK_GITHUB_TOKEN` در همین Worker ثبت کنید. هرگز مقدار Token را در گفتگو یا مخزن قرار ندهید.
4. از کلید `DATA_ENCRYPTION_KEY` یک نسخه پشتیبان آفلاین و امن نگه دارید؛ گم‌شدن آن باعث غیرقابل‌خواندن‌شدن اطلاعات رمزنگاری‌شده می‌شود.
4. پس از استقرار، Custom Domain را روی `private-api.seymari.ir` تنظیم کنید.

## مجوز و بانک سؤال
طبق اعلام مالک پروژه، مجوز کتبی لازم برای استفاده الکترونیکی از BDI-II و BAI اخذ شده است. نسخه‌های فارسی ۱.۰ در مخزن خصوصی GitHub نگهداری می‌شوند. هر نسخه با SHA ثابت Git ذخیره می‌شود تا لینک‌های صادرشده به همان محتوای آزمون متصل بمانند. متن سؤال‌ها و گزینه‌ها در D1 ذخیره نمی‌شوند.

## APIهای پیاده‌سازی‌شده

### مدیریت (نیازمند نشست مدیر)
- `POST /api/admin/login`
- `POST /api/admin/logout`
- `GET /api/admin/me`
- `GET /api/admin/assessments`
- `GET|POST /api/admin/clients`
- `POST /api/admin/clients/:id/delete`
- `GET|POST /api/admin/links`
- `POST /api/admin/links/:id/revoke`
- `GET /api/admin/results`
- `GET /api/admin/results/:id`
- `POST /api/admin/results/:id/ai` (فقط در صورت ثبت رضایت جداگانه مراجع)

### اجرای مراجع (نیازمند توکن لینک)
- `POST /api/public/resolve`
- `POST /api/public/start`
- `POST /api/public/save`
- `POST /api/public/submit`

توکن لینک در fragment صفحه قرار می‌گیرد و مرورگر آن را در sessionStorage همان زبانه نگه می‌دارد تا ادامه آزمون پس از refresh ممکن باشد. توکن به‌صورت path یا query به API ارسال نمی‌شود.

## ماژول‌های آماده
- `bdi-ii-fa`، نسخه `1.0`، الگوریتم `bdi-ii-scoring-1.0`؛ امتیازگذاری ویژه سؤال‌های خواب و اشتها و علامت‌گذاری جداگانه پاسخ سؤال ۹.
- `bai-21-fa`، نسخه `1.0`، الگوریتم `bai-scoring-1.0`.
- آزمون‌های رگرسیون مرزهای نمره‌گذاری و اعتبارسنجی پاسخ‌ها در `src/tests/assessments.test.js`.

## قرارداد ماژول آزمون خصوصی

هر ماژول فعال در `src/assessments/catalog.js` باید این قرارداد را رعایت کند:
- `id`, `version`, `scoringVersion`
- `validateDefinition(items, scoringConfig)`: اعتبارسنجی ساختار اختصاصی بانک سؤال، در صورت نیاز.
- `validateAnswers(answers, items, { partial })`: اعتبارسنجی پاسخ‌های ناقص/کامل و بازگرداندن boolean.
- `score(answers, scoringConfig)`: محاسبه نمره استاندارد در سمت سرور.
- `buildAiPrompt(result, scoringConfig)`: در صورت پشتیبانی تحلیل هوشمند، تولید system و prompt بدون نام یا مشخصات هویتی.

متن سؤال‌ها، گزینه‌ها و تنظیمات نمره‌گذاری در فایل ماژول قرار نمی‌گیرند؛ آن‌ها از طریق پنل مدیر وارد D1 می‌شوند و با AES-GCM رمزنگاری می‌شوند.

## دریافت بانک سؤال
Worker فایل نسخه‌دار را از مسیر ثبت‌شده در `BANK_FILES` و با GitHub API دریافت می‌کند. در D1 فقط `bank_path` و `bank_sha` به‌عنوان فراداده نگهداری می‌شوند و محتوای سؤال‌ها هرگز در D1 نوشته نمی‌شود. لینک مراجع به SHA ثابت فایل متصل است؛ بنابراین انتشار نسخه جدید، محتوای لینک‌های قبلی را تغییر نمی‌دهد. برای هر نسخه جدید باید فایل خصوصی، ماژول نمره‌گذاری و نگاشت `BANK_FILES` با هم به‌روزرسانی شوند.

## قالب‌های ساختاری BDI-II و BAI
برای آماده‌سازی فایل بانک سؤال، دو قالب JSON در مسیر `private/templates/` قرار دارد. این قالب‌ها فقط شناسه سؤال‌ها و تعداد گزینه‌های مورد انتظار را مشخص می‌کنند و عمداً متن واقعی آزمون را شامل نمی‌شوند. ویژگی `templateOnly: true` باعث می‌شود API از واردکردن تصادفی قالب جلوگیری کند. پس از جایگزینی متن و گزینه‌ها با محتوای مجاز، این ویژگی باید حذف شود. قالب‌ها در پنل مدیر نیز قابل دریافت‌اند.
