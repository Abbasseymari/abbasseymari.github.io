import { ASSESSMENTS } from "./registry.js";

const ALLOWED_ORIGINS = new Set([
  "https://seymari.ir",
  "https://www.seymari.ir"
]);
const DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

export class AssessmentStats {
  constructor(state) {
    this.state = state;
    this.ready = state.blockConcurrencyWhile(async () => {
      state.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0)"
      );
    });
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/increment") {
      let body;
      try { body = await request.json(); } catch { return new Response("Bad request", { status: 400 }); }
      if (!["assessment_completed", "report_generated"].includes(body?.event)) {
        return new Response("Bad event", { status: 400 });
      }
      this.state.storage.sql.exec(
        "INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1",
        body.event
      );
      return Response.json({ ok: true });
    }
    if (request.method === "GET" && url.pathname === "/read") {
      const rows = this.state.storage.sql.exec("SELECT name, value FROM counters").toArray();
      const stats = { assessment_completed: 0, report_generated: 0 };
      for (const row of rows) {
        if (Object.hasOwn(stats, row.name)) stats[row.name] = Number(row.value) || 0;
      }
      return Response.json(stats);
    }
    return new Response("Not found", { status: 404 });
  }
}

function safeTokenMatch(expected, supplied) {
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return mismatch === 0;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin)) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/admin/stats") {
      const authorization = request.headers.get("Authorization") || "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!safeTokenMatch(env.STATS_ADMIN_TOKEN, supplied)) {
        return errorResponse("دسترسی غیرمجاز است.", 401, origin);
      }
      if (!env.STATS) return errorResponse("ذخیره‌سازی آمار پیکربندی نشده است.", 503, origin);
      const id = env.STATS.idFromName("perfectionism-assessment-global");
      const statsResponse = await env.STATS.get(id).fetch("https://stats/read");
      if (!statsResponse.ok) return errorResponse("خواندن آمار انجام نشد.", 503, origin);
      return json(await statsResponse.json(), 200, origin);
    }

    if (request.method !== "POST") {
      return errorResponse("Method not allowed", 405, origin);
    }

    if (!env.RATE_LIMITER) {
      return errorResponse("محدودکننده درخواست‌ها پیکربندی نشده است.", 503, origin);
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    try {
      const rateKey = url.pathname === "/event" ? `event:${clientIp}` : `ai:${clientIp}`;
      const rate = await env.RATE_LIMITER.limit({ key: rateKey });
      if (!rate.success) {
        return errorResponse("تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.", 429, origin);
      }
    } catch {
      return errorResponse("محافظت در برابر درخواست‌های پرتکرار موقتاً در دسترس نیست.", 503, origin);
    }

    if (url.pathname === "/event") {
      if (!env.STATS) return errorResponse("ذخیره‌سازی آمار پیکربندی نشده است.", 503, origin);
      let eventBody;
      try {
        const raw = await request.text();
        if (new TextEncoder().encode(raw).byteLength > 1000) {
          return errorResponse("درخواست بیش از اندازه بزرگ است.", 413, origin);
        }
        eventBody = JSON.parse(raw);
      } catch {
        return errorResponse("ساختار درخواست معتبر نیست.", 400, origin);
      }
      if (!eventBody || eventBody.testId !== "perfectionism-59-fa" ||
          !["assessment_completed", "report_generated"].includes(eventBody.event)) {
        return errorResponse("رویداد معتبر نیست.", 422, origin);
      }
      const id = env.STATS.idFromName("perfectionism-assessment-global");
      const counted = await env.STATS.get(id).fetch("https://stats/increment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: eventBody.event })
      });
      if (!counted.ok) return errorResponse("ثبت آمار انجام نشد.", 503, origin);
      return json({ ok: true }, 200, origin);
    }

    if (url.pathname !== "/" && url.pathname !== "") {
      return errorResponse("Not found", 404, origin);
    }

    if (!env.AI) {
      return errorResponse("سرویس هوش مصنوعی پیکربندی نشده است.", 503, origin);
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
        chat_template_kwargs: { enable_thinking: false },
        max_completion_tokens: 2600,
        temperature: 0.2
      });

      const report = result?.response || result?.choices?.[0]?.message?.content || "";
      if (typeof report !== "string" || report.trim().length < 80) {
        return errorResponse("پاسخ قابل استفاده‌ای از مدل دریافت نشد. لطفاً دوباره تلاش کنید.", 502, origin);
      }

      return json({ report: report.trim(), model, testId: assessment.id }, 200, origin);
    } catch {
      return errorResponse("در تولید گزارش خطایی رخ داد. نتیجه اولیه آزمون شما محفوظ است.", 502, origin);
    }
  }
};
