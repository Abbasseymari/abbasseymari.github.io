# سیستم طراحی و زیرساخت رابط کاربری

## هدف
این لایه برای یکپارچه‌سازی تدریجی ظاهر و رفتار رابط در صفحه اصلی، مقالات، آزمون‌ها، ویدئوها و صفحه خطا ساخته شده است. افزایشی است و نباید استایل اختصاصی صفحات یا محتوای سؤال‌ها و گزینه‌های آزمون را بازنویسی کند.

## فایل‌ها
- `assets/css/design-system.css`: توکن‌های طراحی، قواعد پایه دسترس‌پذیری و کلاس‌های مشترک کارت، دکمه، فیلد و اعلان.
- `assets/js/site-ui.js`: ابزارهای مشترک `SeymariUI.announce`، `SeymariUI.setBusy` و `SeymariUI.setStatus`.
- `scripts/check-site.mjs`: کنترل پایه زبان فارسی، جهت RTL، viewport و عنوان صفحات HTML.
- `.github/workflows/site-quality.yml`: اجرای خودکار کنترل‌ها هنگام push و pull request به main.

## قرارداد استفاده
خطا: `SeymariUI.setStatus(element, message, "error")`؛ موفقیت: `SeymariUI.setStatus(element, message, "success")`؛ اعلام دسترس‌پذیر: `SeymariUI.announce(message)`؛ قفل موقت دکمه: `SeymariUI.setBusy(button, true)` و پس از پایان `SeymariUI.setBusy(button, false)`.
پاسخ آزمون‌های روان‌شناختی بدون تصمیم روشن درباره حریم خصوصی در localStorage ذخیره نشود.

## محدودیت
کنترل فعلی جایگزین تست مرورگر، دستگاه واقعی، کنتراست WCAG، شبکه یا کاربردپذیری نیست. ابزارهای مشترک تا زمان اتصال تدریجی صفحات، به معنی یکپارچگی کامل تمام فرم‌ها و اعلان‌ها نیستند.
