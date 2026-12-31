# سامانه آزمون خصوصی سیمری

این Worker مستقل از `seymari-assessment-ai` است و برای مدیریت لینک‌های اختصاصی اجرای آزمون، پرونده مراجعان و نتایج خصوصی ساخته می‌شود.

## وضعیت
- هسته API و طرح پایگاه داده: در حال توسعه
- آزمون‌های قابل اجرا: تا انتخاب و انتقال امن آزمون‌ها غیرفعال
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
5. تنظیم Secrets: `ADMIN_PASSWORD_SALT`، `ADMIN_PASSWORD_HASH`، `DATA_ENCRYPTION_KEY`.
6. تنظیم Custom Domain برای Worker روی `private-api.seymari.ir`.
7. میزبانی رابط کاربری روی `https://seymari.ir/private/` یا دامنه خصوصی مورد تأیید.

**مهم:** تا زمان انتخاب آزمون‌های نسخه اول، فهرست آزمون‌های قابل استفاده خالی می‌ماند. آزمون‌های موجود سایت نباید صرفاً با لینک‌دهی به صفحات عمومی به این سامانه متصل شوند؛ سؤال‌ها و نمره‌گذاری باید در سمت سرور ارائه و اجرا شوند.
