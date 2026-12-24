import { ASSESSMENTS } from "./registry.js";

const ALLOWED_ORIGINS = new Set([
  "https://seymari.ir",
  "https://www.seymari.ir"
]);
const DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";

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
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(origin)
    }
  });
}

function errorResponse(message, status, origin) {
  return json({ error: message }, status, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin)) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin)
      });
    }

    if (request.method !== "POST") {
      return errorResponse("Method not allowed", 405, origin);
    }

    if (!env.AI) {
      return errorResponse("سرویس هوش مصنوعی پیکربندی نشده است.", 503, origin);
    }
    if (!env.RATE_LIMITER) {
      return errorResponse("محدودکننده درخواست‌ها پیکربندی نشده است.", 503, origin);
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    try {
      const rate = await env.RATE_LIMITER.limit({ key: clientIp });
      if (!rate.success) {
        return errorResponse("تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.", 429, origin);
      }
    } catch {
      return errorResponse("محافظت در برابر درخواست‌های پرتکرار موقتاً در دسترس نیست.", 503, origin);
    }

    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > 12000) {
      return errorResponse("درخواست بیش از اندازه بزرگ است.", 413, origin);
    }

    let body;
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > 12000) {
        return errorResponse("درخواست بیش از اندازه بزرگ است.", 413, origin);
      }
      body = JSON.parse(raw);
    } catch {
      return errorResponse("ساختار درخواست معتبر نیست.", 400, origin);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("ساختار درخواست معتبر نیست.", 400, origin);
    }
    if (body.consent !== true) {
      return errorResponse("رضایت معتبر برای تحلیل ثبت نشده است.", 422, origin);
    }
    if (typeof body.testId !== "string" || !body.testId) {
      return errorResponse("شناسه آزمون ارسال نشده است.", 422, origin);
    }

    const assessment = ASSESSMENTS[body.testId];
    if (!assessment) {
      return errorResponse("این آزمون در حال حاضر برای تحلیل هوشمند فعال نیست.", 404, origin);
    }

    const validation = assessment.validate(body);
    if (!validation.ok) {
      return errorResponse(validation.error, 422, origin);
    }

    const { system, prompt } = assessment.buildPrompt(validation.data);
    const model = env.MODEL || DEFAULT_MODEL;

    try {
      const result = await env.AI.run(model, {
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(prompt) }
        ],
        // Gemma 4 may spend its generation budget on internal reasoning unless thinking is disabled.
        chat_template_kwargs: { enable_thinking: false },
        max_completion_tokens: 2600,
        temperature: 0.2
      });

      const report = result?.response || result?.choices?.[0]?.message?.content || "";
      if (typeof report !== "string" || report.trim().length < 80) {
        return errorResponse("پاسخ قابل استفاده‌ای از مدل دریافت نشد. لطفاً دوباره تلاش کنید.", 502, origin);
      }

      return json({
        report: report.trim(),
        model,
        testId: assessment.id
      }, 200, origin);
    } catch {
      return errorResponse("در تولید گزارش خطایی رخ داد. نتیجه اولیه آزمون شما محفوظ است.", 502, origin);
    }
  }
};
