# راهنمای استقرار سامانه آزمون خصوصی در Cloudflare

این راهنما فقط پس از تکمیل انتخاب و انتقال آزمون‌های نسخه اول اجرا می‌شود. هیچ‌یک از دستورات این فایل Worker فعلی سایت را تغییر نمی‌دهد.

## ۱. ساخت پایگاه داده مستقل

Node.js نسخه ۲۲ و Wrangler نسخه ۴٫۳۶ یا جدیدتر لازم است. پیکربندی Rate Limiting در Wrangler به نسخه ۴٫۳۶ یا جدیدتر نیاز دارد.

در پوشه `cloudflare/private-assessment-worker`:

```bash
npx wrangler d1 create seymari-private-assessments-db
```

شناسه دیتابیس برگشتی را در `wrangler.toml` جایگزین مقدار `REPLACE_AFTER_CREATING_D1` در فیلد `database_id` کن.

سپس migration را روی دیتابیس راه دور اجرا کن:

```bash
npx wrangler d1 migrations apply seymari-private-assessments-db --remote
```

قبل از ادامه، خروجی باید اجرای موفق migration شماره `0001_initial.sql` را نشان دهد.

## ۲. Rate Limiting

Binding با نام `AUTH_LIMITER` و محدودیت ۸ درخواست در ۶۰ ثانیه از قبل در `wrangler.toml` تعریف شده است. شناسه اختصاصی این سامانه `2026123194` است. این شناسه باید در حساب Cloudflare یکتا باشد؛ اگر قبلاً برای Rate Limiting دیگری استفاده شده، آن را به یک عدد مثبت دیگر تغییر بده.

نیازی به ساخت Binding جداگانه در داشبورد نیست؛ Wrangler آن را هنگام انتشار از روی تنظیمات می‌سازد.

## ۳. تولید Secrets

در پوشه Worker، Node.js نسخه ۲۲ یا جدیدتر لازم است.

در PowerShell ویندوز:

```powershell
$env:ADMIN_PASSWORD = Read-Host "رمز قوی مدیر"
npm run secrets
Remove-Item Env:ADMIN_PASSWORD
```

سه مقدار تولید می‌شود. هرکدام را جداگانه با دستور زیر ثبت کن:

```bash
npx wrangler secret put ADMIN_PASSWORD_SALT
npx wrangler secret put ADMIN_PASSWORD_HASH
npx wrangler secret put DATA_ENCRYPTION_KEY
```

مقادیر را در GitHub، فایل پروژه، پیام‌رسان یا چت قرار نده. کلید رمزنگاری را جدا از Cloudflare در محل امن آفلاین پشتیبان‌گیری کن. بدون این کلید، داده‌های رمزنگاری‌شده قابل بازیابی نیستند.

## ۴. انتشار Worker و اتصال دامنه

پس از تنظیم شناسه D1 و Rate Limiting و ثبت Secrets:

```bash
npx wrangler deploy
```

Binding هوش مصنوعی `AI` نیز در `wrangler.toml` تعریف شده است؛ فقط زمانی که مدیر تحلیل را اجرا کند و مراجع رضایت داده باشد استفاده می‌شود. اجرای مدل Workers AI ممکن است مشمول هزینه مصرف Cloudflare باشد.

در داشبورد Cloudflare برای Worker جدید، دامنه سفارشی زیر را اضافه کن:

`private-api.seymari.ir`

این دامنه باید به همین Worker متصل شود. رابط کاربری پنل و صفحه مراجع روی سایت استاتیک در مسیرهای زیر میزبانی می‌شوند:

- `https://seymari.ir/private/admin/`
- `https://seymari.ir/private/assessment/`

## ۵. تست قبل از استفاده واقعی

- ورود مدیر با رمز صحیح و رد رمز اشتباه
- رد درخواست بدون نشست
- ساخت مراجع آزمایشی
- ساخت لینک، انقضا و لغو
- ادامه آزمون پس از refresh
- رد ارسال تکراری
- عدم دسترسی مراجع به نتیجه
- عدم امکان تولید گزارش AI بدون رضایت جداگانه
- بازیابی نسخه پشتیبان D1
- بررسی دسترسی از موبایل و اینترنت ضعیف

تا زمانی که همه آزمون‌های پذیرش پاس نشده‌اند، اطلاعات واقعی مراجعان وارد سامانه نشود.
