const ALLOWED_ORIGINS = new Set(["https://seymari.ir", "https://www.seymari.ir"]);
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const ITEM_LABELS = [
  "غمگینی","بدبینی نسبت به آینده","احساس شکست","کاهش لذت","احساس گناه",
  "احساس مجازات","ارزیابی منفی خود","خودانتقادی","سؤال ایمنی (هرگز به مدل ارسال نمی‌شود)",
  "گریه","بی‌قراری","کاهش علاقه","دشواری تصمیم‌گیری","احساس بی‌ارزشی",
  "کاهش انرژی","تغییر خواب","تحریک‌پذیری","تغییر اشتها","دشواری تمرکز","خستگی","کاهش علاقه جنسی"
];
const SEVEN_OPTION_SCORES = new Set([15, 17]);
const scoreAnswers = answers => answers.reduce((sum, choice, index) =>
  sum + (SEVEN_OPTION_SCORES.has(index) ? [0,1,1,2,2,3,3][choice] : choice), 0);

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(origin) }
  });
}
function validate(body) {
  if (!body || body.consent !== true || body.testId !== "bdi-ii-fa") return "رضایت یا شناسه آزمون معتبر نیست.";
  if (!Array.isArray(body.answers) || body.answers.length !== 21) return "پاسخ‌های آزمون کامل نیستند.";
  if (!body.answers.every((v, i) => Number.isInteger(v) && v >= 0 && v <= (SEVEN_OPTION_SCORES.has(i) ? 6 : 3))) return "ساختار پاسخ‌ها معتبر نیست.";
  // Item 9 is highly sensitive. It is never sent to the model; any non-zero response
  // is handled locally by the page with human-support guidance.
  if (body.answers[8] !== 0) return "برای پاسخ مثبت به سؤال ایمنی، تحلیل خودکار در دسترس نیست؛ راهنمای ایمنی صفحه را دنبال کنید.";
  const score = scoreAnswers(body.answers);
  if (!Number.isInteger(body.score) || body.score !== score) return "نمره ارسالی با پاسخ‌ها مطابقت ندارد.";
  const expectedBand = score <= 13 ? "minimal" : score <= 19 ? "mild" : score <= 28 ? "moderate" : "severe";
  if (body.severity !== expectedBand) return "سطح شدت با نمره محاسبه‌شده مطابقت ندارد.";
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin)) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
    if (!env.AI) return json({ error: "سرویس هوش مصنوعی هنوز پیکربندی نشده است." }, 503, origin);
    if (!env.RATE_LIMITER) return json({ error: "محافظت در برابر درخواست‌های پرتکرار هنوز پیکربندی نشده است." }, 503, origin);
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const rate = await env.RATE_LIMITER.limit({ key: clientIp });
    if (!rate.success) return json({ error: "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید." }, 429, origin);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 12000) return json({ error: "درخواست بیش از اندازه بزرگ است." }, 413, origin);
      body = JSON.parse(raw);
    } catch {
      return json({ error: "ساختار درخواست معتبر نیست." }, 400, origin);
    }
    const invalid = validate(body);
    if (invalid) return json({ error: invalid }, 422, origin);

    const safeAnswers = body.answers.map((choice, index) => ({
      item: index + 1,
      domain: ITEM_LABELS[index],
      selectedSeverity: choice
    })).filter(item => item.item !== 9);

    const system = [
      "شما دستیار تولید گزارش آموزشی و محتاطانه برای یک پرسشنامه خودسنجی افسردگی هستید.",
      "این پرسشنامه BDI-II فارسی است. نتیجه ابزار خودگزارشی است، تشخیص بالینی نیست و به تنهایی اختلال، علت، خطر یا درمان را تعیین نمی‌کند.",
      "فقط از داده‌های ارسالی استفاده کن. درباره سابقه، مدت، علت، اختلال عملکرد، بیماری همراه یا شرایطی که داده نشده‌اند چیزی فرض نکن.",
      "زیرمقیاس رسمی یا تشخیص نساز. نمره را دوباره محاسبه یا تغییر نده. از ادعای دقت تشخیصی و قطعیت پرهیز کن.",
      "پاسخ سؤال ۹ هرگز در اختیار تو قرار نمی‌گیرد؛ درباره آن سؤال، ایمنی یا خطر خودکشی هیچ استنباطی نکن.",
      "از زبان فارسی روشن، محترمانه و غیرانگ‌زننده استفاده کن. متن را به شکل گزارش با عنوان‌های کوتاه بنویس.",
      "بخش‌ها: خلاصه نتیجه؛ الگوهای برجسته پاسخ‌ها؛ مواردی که در گفت‌وگوی بالینی ارزش بررسی دارند؛ پیشنهادهای عمومی و کم‌خطر؛ محدودیت‌های تفسیر.",
      "بین مشاهده مستقیم پاسخ و فرضیه احتمالی تمایز بگذار. برای هر فرضیه از عبارت‌هایی مانند «ممکن است» و «نیازمند بررسی بیشتر» استفاده کن.",
      "توصیه دارویی، تشخیص قطعی، برچسب‌زنی، یا دستور درمان شخصی نده. اگر نمره بالا است، ارزیابی توسط متخصص را پیشنهاد کن.",
      "حداکثر 650 کلمه. هیچ اطلاعات هویتی درخواست نکن."
    ].join("\n");

    const prompt = {
      test: "BDI-II فارسی، بازه زمانی دو هفته اخیر",
      totalScore: body.score,
      severityBand: body.severity,
      itemResponses: safeAnswers,
      task: "یک گزارش تفسیری تکمیلی با رعایت کامل دستورالعمل‌ها تهیه کن."
    };

    try {
      const result = await env.AI.run(env.MODEL || MODEL, {
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(prompt) }
        ],
        max_tokens: 1100,
        temperature: 0.2
      });
      const report = result?.response || result?.choices?.[0]?.message?.content || "";
      if (typeof report !== "string" || report.trim().length < 80) {
        return json({ error: "پاسخ قابل استفاده‌ای از مدل دریافت نشد. لطفاً دوباره تلاش کنید." }, 502, origin);
      }
      return json({ report: report.trim(), model: env.MODEL || MODEL, testId: "bdi-ii-fa" }, 200, origin);
    } catch {
      return json({ error: "در تولید گزارش خطایی رخ داد. نتیجه اولیه آزمون شما محفوظ است." }, 502, origin);
    }
  }
};
