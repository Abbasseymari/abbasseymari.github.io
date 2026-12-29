const ALLOWED_ORIGINS = new Set([
  "https://seymari.ir",
  "https://www.seymari.ir"
]);

function corsHeaders(origin = "") {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin)
    }
  });
}

function iranDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (name) => parts.find((item) => item.type === name)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function visitorHash(ip, userAgent, date) {
  const input = new TextEncoder().encode(`${date}|${ip}|${userAgent}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function safePath(value) {
  if (typeof value !== "string") return "/";
  try {
    return new URL(value, "https://seymari.ir").pathname.slice(0, 500) || "/";
  } catch {
    return "/";
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return json({ error: "Origin not allowed" }, 403, origin);
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return json({ error: "Origin not allowed" }, 403, origin);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        database: Boolean(env.DB),
        service: "seymari-visitor-counter"
      }, 200, origin);
    }

    if (url.pathname === "/track" && request.method === "POST") {
      try {
        const userAgent = request.headers.get("User-Agent") || "";
        if (/bot|crawler|spider|slurp|headless/i.test(userAgent)) {
          return json({ success: true, ignored: true }, 200, origin);
        }

        const body = await request.json();
        const pagePath = safePath(body.path);
        const date = iranDate();
        const ip = request.headers.get("CF-Connecting-IP") || "";
        if (!ip) return json({ error: "Visitor identification unavailable" }, 400, origin);

        const hash = await visitorHash(ip, userAgent, date);
        const inserted = await env.DB.prepare(
          `INSERT OR IGNORE INTO daily_visitors (visit_date, visitor_hash)
           VALUES (?, ?)`
        ).bind(date, hash).run();
        const isNewVisitor = inserted.meta.changes === 1;

        await env.DB.prepare(
          `INSERT INTO daily_stats (visit_date, page_views, unique_visitors)
           VALUES (?, 1, ?)
           ON CONFLICT(visit_date) DO UPDATE SET
             page_views = page_views + 1,
             unique_visitors = unique_visitors + excluded.unique_visitors`
        ).bind(date, isNewVisitor ? 1 : 0).run();

        await env.DB.prepare(
          `INSERT INTO page_stats (visit_date, page_path, page_views)
           VALUES (?, ?, 1)
           ON CONFLICT(visit_date, page_path) DO UPDATE SET
             page_views = page_views + 1`
        ).bind(date, pagePath).run();

        return json({ success: true, recorded: true }, 200, origin);
      } catch (error) {
        console.error("Tracking error:", error);
        return json({ error: "Could not record visit" }, 500, origin);
      }
    }

    if (url.pathname === "/public-stats" && request.method === "GET") {
      try {
        const date = iranDate();
        const [today, total] = await Promise.all([
          env.DB.prepare(
            `SELECT page_views AS today, unique_visitors
             FROM daily_stats WHERE visit_date = ?`
          ).bind(date).first(),
          env.DB.prepare(
            `SELECT COALESCE(SUM(page_views), 0) AS total
             FROM daily_stats`
          ).first()
        ]);

        return json({
          success: true,
          date,
          today: today?.today || 0,
          unique_visitors: today?.unique_visitors || 0,
          total: total?.total || 0
        }, 200, origin);
      } catch (error) {
        console.error("Public stats error:", error);
        return json({ error: "Could not retrieve statistics" }, 500, origin);
      }
    }

    if (url.pathname === "/stats" && request.method === "GET") {
      const authorization = request.headers.get("Authorization") || "";
      if (!env.ADMIN_TOKEN || authorization !== `Bearer ${env.ADMIN_TOKEN}`) {
        return json({ error: "Unauthorized" }, 401, origin);
      }

      try {
        const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
        const fromDate = new Date();
        fromDate.setUTCDate(fromDate.getUTCDate() - days + 1);
        const from = fromDate.toISOString().slice(0, 10);

        const [daily, pages, totals] = await Promise.all([
          env.DB.prepare(
            `SELECT visit_date, page_views, unique_visitors
             FROM daily_stats WHERE visit_date >= ?
             ORDER BY visit_date ASC`
          ).bind(from).all(),
          env.DB.prepare(
            `SELECT page_path, SUM(page_views) AS page_views
             FROM page_stats WHERE visit_date >= ?
             GROUP BY page_path ORDER BY page_views DESC LIMIT 30`
          ).bind(from).all(),
          env.DB.prepare(
            `SELECT COALESCE(SUM(page_views), 0) AS page_views,
                    COALESCE(SUM(unique_visitors), 0) AS unique_visitors
             FROM daily_stats WHERE visit_date >= ?`
          ).bind(from).first()
        ]);

        return json({
          success: true,
          period_days: days,
          totals,
          daily: daily.results,
          top_pages: pages.results
        }, 200, origin);
      } catch (error) {
        console.error("Admin stats error:", error);
        return json({ error: "Could not retrieve statistics" }, 500, origin);
      }
    }

    return json({
      service: "Seymari Visitor Counter",
      status: "running",
      endpoints: ["/health", "/track", "/public-stats", "/stats"]
    }, 200, origin);
  }
};
