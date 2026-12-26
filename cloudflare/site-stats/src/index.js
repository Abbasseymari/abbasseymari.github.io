const ORIGIN = "https://seymari.ir";
const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function iranDateKey(timestamp = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "access-control-allow-origin": ORIGIN,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "vary": "Origin",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return json({ ok: true });
    if (url.pathname !== "/api/stats") return json({ error: "Not found" }, 404);
    const origin = request.headers.get("origin");
    if (origin && origin !== ORIGIN) return json({ error: "Origin not allowed" }, 403);

    const id = env.STATS.idFromName("seymari-global-counter");
    return env.STATS.get(id).fetch(new Request(`https://stats.internal${url.pathname}`, request));
  },
};

export class StatsCounter {
  constructor(state) {
    this.state = state;
    this.state.blockConcurrencyWhile(async () => {
      const total = await this.state.storage.get("totalViews");
      if (typeof total !== "number") await this.state.storage.put("totalViews", 0);
    });
  }

  async fetch(request) {
    const now = Date.now();
    const today = iranDateKey(now);
    const dailyKey = `views:${today}`;

    if (request.method === "POST") {
      let payload;
      try { payload = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const visitorId = typeof payload.visitorId === "string" ? payload.visitorId : "";
      if (!/^[a-f0-9-]{20,64}$/i.test(visitorId)) return json({ error: "Invalid visitor ID" }, 400);

      const sessionKey = `active:${visitorId}`;
      const previous = await this.state.storage.get(sessionKey);
      await this.state.storage.put(sessionKey, now);

      if (payload.event === "view") {
        await this.state.storage.transaction(async (txn) => {
          const total = (await txn.get("totalViews")) || 0;
          const daily = (await txn.get(dailyKey)) || 0;
          await txn.put("totalViews", total + 1);
          await txn.put(dailyKey, daily + 1);
        });
      } else if (payload.event !== "heartbeat") {
        return json({ error: "Invalid event" }, 400);
      }

      await this.pruneSessions(now);
      return json({ ok: true, returningSession: Boolean(previous) });
    }

    if (request.method === "GET") {
      await this.pruneSessions(now);
      const sessions = await this.state.storage.list({ prefix: "active:" });
      let online = 0;
      for (const lastSeen of sessions.values()) {
        if (now - lastSeen < ONLINE_WINDOW_MS) online++;
      }
      return json({
        today: (await this.state.storage.get(dailyKey)) || 0,
        total: (await this.state.storage.get("totalViews")) || 0,
        online,
        date: today,
        updatedAt: now,
      });
    }
    return json({ error: "Method not allowed" }, 405);
  }

  async pruneSessions(now) {
    const sessions = await this.state.storage.list({ prefix: "active:" });
    const expired = [];
    for (const [key, lastSeen] of sessions) {
      if (now - lastSeen >= ONLINE_WINDOW_MS) expired.push(key);
    }
    if (expired.length) await this.state.storage.delete(expired);
  }
}