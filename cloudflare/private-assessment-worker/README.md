# سامانه آزمون خصوصی سیمری

این Worker مستقل از `seymari-assessment-ai` است و برای مدیریت لینک‌های اختصاصی اجرای آزمون، پرونده مراجعان و نتایج خصوصی ساخته می‌شود.

## وضعیت
- هسته API و طرح پایگاه داده: در حال توسعه
- ماژول‌های نمره‌گذاری BDI-II و BAI: پیاده‌سازی شده؛ بانک سؤال هنوز وارد نشده است
- استقرار Cloudflare: نیازمند ساخت D1، تنظیم Bindingها و Secrets در حساب مالک

## معماری
- رابط کاربری: `/private/admin/` و `/private/assessment/` در سایت
- API: دامنه پیشنهادی `private-api.seymari.ir`
- Worker: `seymari-private-assessments`
- D1: دیتابیس مستقل
- لینک مراجع: توکن ۲۵۶ بیتی در fragment آدرس؛ توکن در URL ارسالی به سرور یا Referer قرار نمی‌گیرد.
- داده‌های هویتی و پاسخ‌ها: رمزنگاری AES-GCM در سطح برنامه؛ کلید فقط در Worker Secret.

## پیش‌نیازهای استقرار
1. ساخت D1 با نام `seymari-private-assessments-db`.
2. اجرای migration موجود در `migrations/0001_initial.sql`.
3. اتصال D1 با Binding به نام `DB`.
4. ساخت Rate Limiting binding با نام `AUTH_LIMITER`.
5. تولید مقادیر امن با `ADMIN_PASSWORD=<رمز-قوی> npm run secrets` و ثبت خروجی به‌عنوان Secrets با نام‌های `ADMIN_PASSWORD_SALT`، `ADMIN_PASSWORD_HASH` و `DATA_ENCRYPTION_KEY`.
6. تنظیم Custom Domain برای Worker روی `private-api.seymari.ir`.
7. میزبانی رابط کاربری روی `https://seymari.ir/private/` یا دامنه خصوصی مورد تأیید.

**مهم:** ماژول‌های نمره‌گذاری سمت سرور برای BDI-II و BAI و آزمون‌های مرزی آن‌ها پیاده‌سازی شده‌اند. بانک سؤال این دو آزمون هنوز وارد نشده است. پیش از تکثیر و انتقال الکترونیکی متن سؤال‌ها باید مجوز کتبی صاحب حق یا مدرک معتبر مجوز استفاده بررسی شود؛ سیاست رسمی Pearson تکثیر الکترونیکی آزمون‌هایش را بدون اجازه کتبی مجاز نمی‌داند. پس از احراز مجوز، مدیر بانک سؤال را از پنل وارد می‌کند تا با AES-GCM رمزنگاری و در D1 ذخیره شود؛ متن سؤال‌ها در مخزن عمومی قرار نمی‌گیرد.

## APIهای پیاده‌سازی‌شده

### مدیریت (نیازمند نشست مدیر)
- `POST /api/admin/login`
- `POST /api/admin/logout`
- `GET /api/admin/me`
- `GET /api/admin/assessments`
- `POST /api/admin/assessments/import`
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

متن سؤال‌ها، گزینه‌ها و تنظیمات نمره‌گذاری در فایل ماژول قرار نمی‌گیرند؛ آن‌ها از طریق پنل مدیر وارد D1 می‌شوند و با AES-GCM رمزنگاری می‌شوند. تا زمان پیاده‌سازی ماژول و بررسی مجوز، آزمون در فهرست پنل نمایش داده نمی‌شود.

## واردکردن بانک سؤال
فایل JSON هر آزمون از پنل مدیر در بخش «افزودن آزمون منتخب» بارگذاری می‌شود. ساختار پایه:
- `assessmentId`: شناسه ثبت‌شده در catalog
- `version`: نسخه ماژول نمره‌گذاری
- `title`, `description`, `instructions`
- `items`: سؤال‌ها و گزینه‌های نمایشی با کلیدهای opaque
- `scoringConfig`: تنظیمات لازم برای نمره‌گذاری سمت سرور

پس از بارگذاری، محتوای سؤال‌ها و تنظیمات با AES-GCM رمزنگاری و در ستون `content_ciphertext` ذخیره می‌شوند. نسخه واردشده immutable است؛ برای اصلاح سؤال‌ها یا کلیدها باید نسخه جدید ساخته شود. فقط سؤال‌ها و برچسب گزینه‌ها از API عمومیِ دارای لینک معتبر به صفحه مراجع ارسال می‌شوند؛ کلید نمره‌گذاری و تنظیمات محرمانه در مرورگر قرار نمی‌گیرند.


## قالب‌های ساختاری BDI-II و BAI
برای آماده‌سازی فایل بانک سؤال، دو قالب JSON در مسیر `private/templates/` قرار دارد. این قالب‌ها فقط شناسه سؤال‌ها و تعداد گزینه‌های مورد انتظار را مشخص می‌کنند و عمداً متن واقعی آزمون را شامل نمی‌شوند. ویژگی `templateOnly: true` باعث می‌شود API از واردکردن تصادفی قالب جلوگیری کند. پس از جایگزینی متن و گزینه‌ها با محتوای مجاز، این ویژگی باید حذف شود. قالب‌ها در پنل مدیر نیز قابل دریافت‌اند.
