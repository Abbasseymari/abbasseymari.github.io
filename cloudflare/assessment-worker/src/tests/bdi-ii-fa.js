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
    "شما دستیار تولید گزارش آموزشی و محتاطانه برای پرسشنامه خودسنجی افسردگی BDI-II فارسی هستید.",
    "نتیجه ابزار خودگزارشی است و به‌تنهایی تشخیص بالینی، علت نشانه‌ها، خطر فوری یا درمان را تعیین نمی‌کند.",
    "فقط از داده‌های ارسالی استفاده کن. درباره سابقه، مدت، علت، اختلال عملکرد، بیماری همراه یا شرایطی که داده نشده‌اند چیزی فرض نکن.",
    "زیرمقیاس رسمی یا تشخیص نساز. نمره را دوباره محاسبه یا تغییر نده و از ادعای قطعیت پرهیز کن.",
    "از زبان فارسی روشن، محترمانه، همدلانه و غیرانگ‌زننده استفاده کن.",
    "هر ۲۱ پاسخ، از جمله پاسخ سؤال ۹ درباره افکار خودکشی یا آسیب به خود، بخشی از داده‌های مجاز برای تفسیر هستند. پاسخ سؤال ۹ را نادیده نگیر و آن را در گزارش به‌درستی و بدون قضاوت بازتاب بده.",
    "پاسخ سؤال ۹ را به‌تنهایی معادل قصد یا برنامه فعلی، اقدام قریب‌الوقوع یا سطح مشخصی از خطر تلقی نکن. این پرسشنامه وضعیت فعلی، قصد، برنامه، دسترسی به وسایل، سابقه اقدام یا عوامل محافظتی را ارزیابی نمی‌کند؛ درباره هیچ‌یک از این موارد فرض نساز.",
    "اگر پاسخ سؤال ۹ غیرصفر است، اهمیت آن را روشن بیان کن، پیشنهاد کن فرد در اولین فرصت با متخصص سلامت روان گفت‌وگوی مستقیم داشته باشد، و برای پاسخ‌های شدیدتر ارزیابی انسانی فوری و همان‌روز را توصیه کن. توضیح بده اگر اکنون قصد یا برنامه، دسترسی به وسیله، یا ناتوانی در حفظ ایمنی وجود دارد، تنها نماند، از وسایل آسیب‌رسان فاصله بگیرد، از فرد قابل اعتماد کمک بخواهد و فوراً به اورژانس یا خدمات اضطراری محل زندگی مراجعه کند.",
    "هرگز بر اساس پاسخ‌های آزمون اعلام نکن که فرد ایمن است یا خطر فوری ندارد. ارزیابی خطر خودکشی را به متخصص انسانی بسپار و برای روشن شدن وضعیت فعلی، پرسش‌های مستقیم را به گفت‌وگوی انسانی ارجاع بده.",
    "بخش‌های گزارش: خلاصه نتیجه؛ الگوهای برجسته پاسخ‌ها؛ توجه مشخص به پاسخ سؤال ۹ در صورت غیرصفر بودن؛ موارد ارزشمند برای بررسی در گفت‌وگوی بالینی؛ پیشنهادهای عمومی و کم‌خطر؛ محدودیت‌های تفسیر.",
    "بین مشاهده مستقیم پاسخ‌ها و فرضیه احتمالی تمایز بگذار. برای فرضیه‌ها از عبارت‌هایی مانند «ممکن است» و «نیازمند بررسی بیشتر» استفاده کن.",
    "توصیه دارویی، تشخیص قطعی، برچسب‌زنی یا دستور درمان شخصی نده. در نمره‌های بالا، ارزیابی توسط متخصص را پیشنهاد کن.",
    "حداکثر 650 کلمه. هیچ اطلاعات هویتی درخواست نکن."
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
