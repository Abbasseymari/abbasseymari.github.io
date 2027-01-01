# بازرس Cloudflare سیمری

پنل تحت وب فقط‌خواندنی برای مشاهده وضعیت منابع Cloudflare و آزمایش اتصال سرویس‌های سایت.

## نشانی پنل پس از ادغام
https://seymari.ir/tools/cloudflare-inspector/

## معماری
- رابط کاربری استاتیک در GitHub Pages
- Worker واسط برای تماس با Cloudflare API
- API Token و رمز پنل فقط در Secrets محیط Worker
- مرورگر هرگز Cloudflare API Token را دریافت نمی‌کند.

## تنظیم یک‌باره GitHub
در مخزن GitHub، از Settings → Secrets and variables → Actions این موارد را اضافه کنید.

Repository variables:
- CLOUDFLARE_ACCOUNT_ID
- CF_ZONE_ID

Repository secrets:
- CLOUDFLARE_API_TOKEN: توکن جداگانه برای Deploy کردن Worker؛ حداقل مجوز لازم برای ویرایش Worker Scripts و خواندن اطلاعات حساب
- CF_API_TOKEN: توکن فقط‌خواندنی برای گزارش‌گیری؛ مجوزهای Account Workers Scripts Read، Account D1 Read، Zone Read، DNS Read و Workers Routes Read
- DASHBOARD_PASSWORD: رمز قوی و اختصاصی ورود به پنل
- SESSION_SECRET: رشته تصادفی طولانی و غیرقابل حدس برای امضای نشست‌ها

پس از افزودن این مقادیر، فایل workflow مربوط به Deploy را از تب Actions اجرا کنید. در انتشارهای بعدی، تغییرات Worker روی شاخه main به‌صورت خودکار Deploy می‌شوند.

## امنیت
- هرگز Tokenها را در فایل‌های مخزن، کد مرورگر، Issue یا گزارش‌ها قرار ندهید.
- توکن گزارش‌گیری فقط دسترسی Read داشته باشد.
- توکن Deploy از توکن گزارش‌گیری جداست.
- پنل با رمز عبور و نشست امضاشده محافظت می‌شود.
- این نسخه فقط درخواست‌های خواندنی به Cloudflare API می‌فرستد و هیچ منبعی را ایجاد، حذف، ویرایش یا Deploy نمی‌کند.
- برای اطلاعاتی که API آن‌ها خطا می‌دهد، شمارش null نمایش داده می‌شود؛ خطای مجوز به معنی نبود منبع نیست.

## نکات انتشار
- مخزن اصلی عمومی است؛ کد پروژه نباید شامل هیچ Secret یا داده حساس باشد.
- بعد از ادغام PR، GitHub Pages پنل را از مسیر بالا منتشر می‌کند.
- Worker روی نشانی seymari-cloudflare-inspector.seymari1994.workers.dev در نظر گرفته شده است.
- مسیر /api/admin/login فقط به‌عنوان تست OPTIONS بررسی می‌شود؛ اطلاعات ورود یا پاسخ حساس آن ذخیره نمی‌شود.