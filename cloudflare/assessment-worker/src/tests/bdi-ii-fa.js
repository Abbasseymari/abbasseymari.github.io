const ITEM_LABELS = [
  "غمگینی",
  "بدبینی نسبت به آینده",
  "احساس شکست",
  "فقدان لذت",
  "احساس گناه",
  "احساس مجازات",
  "نارضایتی از خود",
  "خودانتقادی",
  null, // سؤال ۹: داده این سؤال هرگز به مدل ارسال نمی‌شود.
  "گریه",
  "بی‌قراری",
  "کاهش علاقه",
  "دشواری تصمیم‌گیری",
  "احساس بی‌ارزشی",
  "کاهش انرژی",
  "تغییر در الگوی خواب",
  "تحریک‌پذیری",
  "تغییر در اشتها",
  "دشواری تمرکز",
  "خستگی",
  "کاهش علاقه جنسی"
];

const SPECIAL_ITEM_SCORES = new Map([
  [15, [0, 1, 1, 2, 2, 3, 3]],
  [17, [0, 1, 1, 2, 2, 3, 3]]
]);

const MAX_CHOICES = Array.from({ length: 21 }, (_, index) =>
  SPECIAL_ITEM_SCORES.has(index) ? 6 : 3
);

export function scoreAnswers(answers) {
  return answers.reduce((total, choice, index) => {
    const scoreMap = SPECIAL_ITEM_SCORES.get(index);
    return total + (scoreMap ? scoreMap[choice] : choice);
  }, 0);
}

export function severityForScore(score) {
  if (score <= 13) return "minimal";
  if (score <= 19) return "mild";
  if (score <= 28) return "moderate";
  return "severe";
}

function validate(body) {
  if (!body || body.consent !== true) {
    return { ok: false, error: "رضایت معتبر برای تحلیل ثبت نشده است." };
  }

  if (!Array.isArray(body.answers) || body.answers.length !== 21) {
    return { ok: false, error: "پاسخ‌های آزمون کامل نیستند." };
  }

  const validAnswers = body.answers.every((value, index) =>
    Number.isInteger(value) && value >= 0 && value <= MAX_CHOICES[index]
  );
  if (!validAnswers) {
    return { ok: false, error: "ساختار پاسخ‌های آزمون معتبر نیست." };
  }

  // پاسخ سؤال ۹ فقط در مرورگر برای مسیر ایمنی استفاده می‌شود.
  // هر پاسخ غیرصفر، تحلیل خودکار را متوقف می‌کند.
  if (body.answers[8] !== 0) {
    return {
      ok: false,
      error: "برای پاسخ غیرصفر به سؤال ایمنی، تحلیل خودکار اجرا نمی‌شود؛ راهنمای ایمنی صفحه را دنبال کنید."
    };
  }

  const score = scoreAnswers(body.answers);
  if (!Number.isInteger(body.score) || body.score !== score) {
    return { ok: false, error: "نمره ارسالی با پاسخ‌های آزمون مطابقت ندارد." };
  }

  const severity = severityForScore(score);
  if (body.severity !== severity) {
    return { ok: false, error: "سطح شدت ارسالی با نمره محاسبه‌شده مطابقت ندارد." };
  }

  return { ok: true, data: { answers: body.answers.slice(), score, severity } };
}

function buildPrompt({ answers, score, severity }) {
  const itemResponses = answers
    .map((selectedSeverity, index) => ({
      item: index + 1,
      domain: ITEM_LABELS[index],
      selectedSeverity
    }))
    .filter(item => item.item !== 9);

  const system = [
    "شما دستیار تولید گزارش آموزشی و محتاطانه برای پرسشنامه خودسنجی افسردگی BDI-II فارسی هستید.",
    "نتیجه ابزار خودگزارشی است و به‌تنهایی تشخیص بالینی، علت نشانه‌ها، خطر یا درمان را تعیین نمی‌کند.",
    "فقط از داده‌های ارسالی استفاده کن. درباره سابقه، مدت، علت، اختلال عملکرد، بیماری همراه یا شرایطی که داده نشده‌اند چیزی فرض نکن.",
    "زیرمقیاس رسمی یا تشخیص نساز. نمره را دوباره محاسبه یا تغییر نده و از ادعای قطعیت پرهیز کن.",
    "از زبان فارسی روشن، محترمانه و غیرانگ‌زننده استفاده کن.",
    "بخش‌های گزارش: خلاصه نتیجه؛ الگوهای برجسته پاسخ‌ها؛ موارد ارزشمند برای بررسی در گفت‌وگوی بالینی؛ پیشنهادهای عمومی و کم‌خطر؛ محدودیت‌های تفسیر.",
    "بین مشاهده مستقیم پاسخ‌ها و فرضیه احتمالی تمایز بگذار. برای فرضیه‌ها از عبارت‌هایی مانند «ممکن است» و «نیازمند بررسی بیشتر» استفاده کن.",
    "توصیه دارویی، تشخیص قطعی، برچسب‌زنی یا دستور درمان شخصی نده. در نمره‌های بالا، ارزیابی توسط متخصص را پیشنهاد کن.",
    "حداکثر 650 کلمه. هیچ اطلاعات هویتی درخواست نکن.",
    "داده سؤال ایمنی در اختیار تو قرار نگرفته است؛ درباره آن یا خطر خودکشی هیچ استنباطی نکن."
  ].join("\n");

  const prompt = {
    test: "BDI-II فارسی، بازه زمانی دو هفته اخیر",
    totalScore: score,
    severityBand: severity,
    itemResponses,
    task: "یک گزارش تفسیری تکمیلی با رعایت کامل دستورالعمل‌ها تهیه کن."
  };

  return { system, prompt };
}

export const bdiII = Object.freeze({
  id: "bdi-ii-fa",
  validate,
  buildPrompt
});
