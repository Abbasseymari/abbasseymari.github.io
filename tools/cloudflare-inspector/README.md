# بازرس Cloudflare سیمری

پنل تحت وب فقط‌خواندنی برای مشاهده وضعیت منابع Cloudflare و آزمایش اتصال سرویس‌های سایت.

## معماری
- رابط کاربری استاتیک در GitHub Pages
- Worker واسط برای تماس با Cloudflare API
- API Token و رمز پنل فقط در Secrets محیط Worker
- مرورگر هرگز Cloudflare API Token را دریافت نمی‌کند.

## پیش‌نیازهای راه‌اندازی
1. Worker این پروژه را در Cloudflare ایجاد و Deploy کنید.
2. در تنظیمات Worker متغیرهای CF_ACCOUNT_ID و CF_ZONE_ID را تنظیم کنید.
3. این موارد را به‌صورت Secret تعریف کنید: CF_API_TOKEN، DASHBOARD_PASSWORD و SESSION_SECRET (یک رشته تصادفی بلند).
4. مقدار ALLOWED_ORIGIN را فقط به آدرس نهایی پنل محدود کنید.
5. در app.js مقدار API_BASE را به نشانی Worker مستقرشده تغییر دهید.

## مجوز API Token
فقط دسترسی‌های Read موردنیاز:
- Account / Workers Scripts: Read
- Account / D1: Read
- Zone / Zone: Read
- Zone / DNS: Read
- Zone / Workers Routes: Read

Token را در GitHub، کد سمت کاربر، Issue یا گزارش‌ها قرار ندهید.

## نکات
- این نسخه فقط GET به Cloudflare API می‌زند و هیچ منبعی را ایجاد، حذف، ویرایش یا Deploy نمی‌کند.
- شمارش منابعی که API آن‌ها خطا می‌دهد به‌صورت null گزارش می‌شود؛ خطای مجوز با نبود منبع یکی نیست.
- مسیر /api/admin/login در این نسخه فقط به‌عنوان تست اتصال بررسی می‌شود؛ هیچ اطلاعات ورود یا پاسخ حساس آن ذخیره نمی‌شود.
- برای انتشار، Worker و Secrets باید یک‌بار در Cloudflare پیکربندی شوند. صرف قرار دادن فایل‌ها در GitHub، Worker را در Cloudflare مستقر نمی‌کند.