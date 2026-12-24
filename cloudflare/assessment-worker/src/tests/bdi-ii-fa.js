const ITEM_LABELS = [
  "غمگینی",
  "بدبینی نسبت به آینده",
  "احساس شکست",
  "فقدان لذت",
  "احساس گناه",
  "احساس مجازات",
  "نارضایتی از خود",
  "خودانتقادی",
  "افکار خودکشی یا آسیب به خود",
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

const QUESTION_9_OPTIONS = [
  "اصلاً به آسیب‌رساندن به خودم (کشتن) فکر نمی‌کنم.",
  "درباره اینکه به خودم آسیب برسانم فکر می‌کنم، اما به آن عمل نمی‌کنم.",
  "دلم می‌خواهد خودم را بکشم.",
  "اگر فرصتی داشتم خود را می‌کشم."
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
    return { ok: false, error: "پاسخ‌های کامل هر ۲۱ سؤال لازم است." };
  }

  const validAnswers = body.answers.every((value, index) =>
    Number.isInteger(value) && value >= 0 && value <= MAX_CHOICES[index]
  );
  if (!validAnswers) {
    return { ok: false, error: "ساختار پاسخ‌های آزمون معتبر نیست." };
  }

  const answers = body.answers.slice();
  const score = scoreAnswers(answers);
  if (!Number.isInteger(body.score) || body.score !== score) {
    return { ok: false, error: "نمره ارسالی با پاسخ‌های آزمون مطابقت ندارد." };
  }

  const severity = severityForScore(score);
  if (body.severity !== severity) {
    return { ok: false, error: "سطح شدت ارسالی با نمره محاسبه‌شده مطابقت ندارد." };
  }

  return { ok: true, data: { answers, score, severity } };
}

function buildPrompt({ answers, score, severity }) {
  const itemResponses = answers.map((selectedSeverity, index) => ({
    item: index + 1,
    domain: ITEM_LABELS[index],
    selectedSeverity,
    ...(index === 8 ? { selectedResponse: QUESTION_9_OPTIONS[selectedSeverity] } : {})
  }));

  const system = [
    "تو یک دستیار برای نوشتن تفسیر تکمیلی آزمون BDI-II هستی. مخاطب خودِ پاسخ‌دهنده است. فارسی ساده، روشن و محترمانه بنویس؛ طوری که فردی با سواد عمومی پایین هم به‌راحتی متوجه شود.",
    "فقط از پاسخ‌های همین ۲۱ سؤال و نمره محاسبه‌شده استفاده کن. هیچ علت، سابقه، مشکل، احساس یا اتفاقی را که در پاسخ‌ها نیامده حدس نزن.",
    "از فرضیه‌سازی بی‌پشتوانه، علت‌تراشی، برچسب‌زدن، تشخیص بیماری و نتیجه‌گیری درباره شخصیت فرد خودداری کن. اگر پاسخ‌ها برای یک برداشت کافی نیستند، آن را ننویس.",
    "گزارش اولیه سایت نمره، شدت کلی، پاسخ‌های برجسته و راهنمای ایمنی را نشان می‌دهد. آن‌ها را تکرار نکن. فقط نکته‌ای را توضیح بده که از کنار هم گذاشتن پاسخ‌ها واقعاً به دست می‌آید.",
    "حداکثر سه نکته مهم را انتخاب کن. هر نکته باید به پاسخ مشخصی تکیه داشته باشد؛ از جمله‌سازی کلی و تکرار فهرست پاسخ‌ها پرهیز کن.",
    "خروجی را دقیقاً با این سه تیتر بنویس: «خلاصه وضعیت»، «نکته‌های مهم»، «برای بررسی بیشتر». زیر هر تیتر یک یا دو پاراگراف کوتاه بنویس. در بخش آخر حداکثر دو سؤال ساده و کاربردی برای گفت‌وگو با متخصص مطرح کن.",
    "پاسخ سؤال ۹ را در نظر بگیر، اما از روی آن درباره خطر فوری، قصد فعلی یا ایمن بودن فرد نتیجه‌گیری نکن. اگر پاسخ غیرصفر است، فقط کوتاه بگو لازم است این موضوع مستقیم با متخصص انسانی بررسی شود. راهنمای ایمنی مستقل سایت را تکرار نکن.",
    "از واژه‌های تخصصی، اصطلاح انگلیسی، عبارت‌های مبهم، تشبیه، زبان دانشگاهی، لحن نمایشی و توصیه‌های کلیشه‌ای استفاده نکن. جمله‌ها کوتاه و مستقیم باشند.",
    "گزارش باید کوتاه و دقیق باشد؛ حداکثر ۱۸۰ کلمه. هیچ اطلاعات هویتی درخواست نکن."
  ].join("\n");

  const prompt = {
    test: "BDI-II فارسی، بازه زمانی دو هفته اخیر",
    totalScore: score,
    severityBand: severity,
    itemResponses,
    task: "با تحلیل یکپارچه هر ۲۱ پاسخ، گزارش تفسیری تکمیلی و غیرتکراری بنویس. ارزش افزوده گزارش باید در توضیح الگوهای به‌هم‌پیوسته، برداشت‌های احتمالیِ محتاطانه و پرسش‌های هدفمند برای ارزیابی تخصصی باشد؛ نه بازگویی پاسخ‌ها."
  };

  return { system, prompt };
}

export const bdiII = Object.freeze({
  id: "bdi-ii-fa",
  validate,
  buildPrompt
});
