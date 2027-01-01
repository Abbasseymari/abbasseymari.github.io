# راه‌اندازی دسترسی Worker به بانک آزمون خصوصی

## GitHub token

یک Fine-grained Personal Access Token بسازید:

- Resource owner: `Abbasseymari`
- Repository access: فقط `seymari-assessment-bank`
- Repository permissions: `Contents: Read-only`
- دسترسی نوشتن یا دسترسی به مخازن دیگر لازم نیست.

در Cloudflare Dashboard به مسیر زیر بروید:

Workers & Pages → `seymari-private-assessments` → Settings → Variables and Secrets

یک Secret بسازید:

- Name: `ASSESSMENT_BANK_GITHUB_TOKEN`
- Value: مقدار Token

مقدار Token را در GitHub، فایل‌های پروژه یا مرورگر قرار ندهید و برای هیچ‌کس ارسال نکنید.

## استقرار

پس از ثبت Secret، تغییرات مخزن عمومی را Merge کنید. اگر Worker به GitHub Builds متصل باشد، Deploy خودکار اجرا می‌شود. اسکریپت Deploy ابتدا migration شماره ۲ را اجرا می‌کند؛ این migration ستون‌های مرجع فایل خصوصی را اضافه می‌کند و محتوای بانک‌های قبلی را از ستون `content_ciphertext` پاک می‌کند، بدون آن‌که پرونده‌ها، پاسخ‌ها، نتایج و گزارش‌ها را حذف کند.

## آزمون سلامت

پس از Deploy:

1. وارد پنل خصوصی شوید.
2. در بخش «بانک آزمون‌های خصوصی»، وجود BDI-II و BAI را بررسی کنید.
3. برای یک پرونده آزمایشی لینک بسازید.
4. لینک را در مرورگر ناشناس باز کنید و بارگذاری سؤال‌ها را بررسی کنید.
5. یک پاسخ آزمایشی ثبت و نتیجه را در پنل مدیر کنترل کنید.

اگر بانک‌ها نمایش داده نشوند، ابتدا Secret با نام دقیق `ASSESSMENT_BANK_GITHUB_TOKEN` و دسترسی Read-only به مخزن خصوصی را بررسی کنید.
