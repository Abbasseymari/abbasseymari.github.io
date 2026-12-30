(() => {
  const API = "https://seymari-visitor-counter.seymari1994.workers.dev";
  const root = document.querySelector("[data-site-stats]");

  const number = (value) => new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
  const dateText = (isoDate) => {
    if (!isoDate) return "";
    const [year, month, day] = isoDate.split("-").map(Number);
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran"
    }).format(new Date(Date.UTC(year, month - 1, day, 12)));
  };
  const show = (key, value) => {
    if (!root) return;
    const node = root.querySelector(`[data-stat="${key}"]`);
    if (node) node.textContent = number(value);
  };

  const update = async () => {
    if (!root) return;
    try {
      const response = await fetch(`${API}/public-stats`, { cache: "no-store" });
      if (!response.ok) throw new Error("Stats unavailable");
      const data = await response.json();
      show("today", data.today);
      show("total", data.total);
      show("online", data.unique_visitors);
      const uniqueNode = root.querySelector('[data-stat="online"]');
      const label = uniqueNode?.closest(".site-stats__item")?.querySelector(".site-stats__label");
      if (label) label.textContent = "بازدیدکننده یکتای امروز";
      const date = root.querySelector('[data-stat="date"]');
      if (date) date.textContent = `آمار تا ${dateText(data.date)}`;
      root.classList.remove("site-stats__error");
    } catch {
      root.classList.add("site-stats__error");
      ["today", "total", "online"].forEach((key) => show(key, "—"));
      const date = root.querySelector('[data-stat="date"]');
      if (date) date.textContent = "آمار موقتاً در دسترس نیست";
    }
  };

  const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/-/g, "");
  let sessionId = sessionStorage.getItem("seymari_analytics_session");
  if (!sessionId) {
    sessionId = makeId();
    sessionStorage.setItem("seymari_analytics_session", sessionId);
  }
  const eventId = makeId();
  let activeMs = 0;
  let lastTick = document.visibilityState === "visible" ? Date.now() : 0;
  const sendEvent = (type) => {
    let referrer = "";
    let entrySource = "ورود مستقیم یا لینک بدون معرف";
    let attribution = {};
    let isCampaignEntry = false;
    if (type === "view") {
      try {
        const current = new URL(window.location.href);
        const params = current.searchParams;
        const source = params.get("utm_source") || "";
        const medium = params.get("utm_medium") || "";
        const campaign = params.get("utm_campaign") || "";
        const campaignId = params.get("utm_id") || "";
        isCampaignEntry = Boolean(source && campaignId);
        if (isCampaignEntry) {
          attribution = { source, medium, campaign, campaignId };
          sessionStorage.setItem("seymari_campaign_attribution", JSON.stringify(attribution));
        } else {
          try { attribution = JSON.parse(sessionStorage.getItem("seymari_campaign_attribution") || "{}"); } catch {}
        }
        const ref = document.referrer ? new URL(document.referrer) : null;
        if (attribution.source) entrySource = "لینک کمپین: " + attribution.source;
        else if (ref && ref.hostname.toLowerCase().replace(/^www\\./, "") !== "seymari.ir") {
          referrer = ref.href;
          entrySource = ref.hostname.toLowerCase().replace(/^www\\./, "");
        } else if (ref) entrySource = "از داخل سایت";
      } catch {}
    }
    const payload = {
      type, path: window.location.pathname, session_id: sessionId, event_id: eventId,
      referrer, entry_source: entrySource,
      utm_source: attribution.source || "", utm_medium: attribution.medium || "",
      utm_campaign: attribution.campaign || "", campaign_id: attribution.campaignId || "",
      is_campaign_entry: isCampaignEntry,
      duration_ms: Math.round(activeMs)
    };
    return fetch(`${API}/track`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true
    });
  };
  const track = () => sendEvent("view").then(() => {
    if (root) update();
  }).catch(() => {
    if (root) update();
  });
  const tick = () => {
    const now = Date.now();
    if (document.visibilityState === "visible" && lastTick) activeMs += Math.min(now - lastTick, 30000);
    lastTick = document.visibilityState === "visible" ? now : 0;
  };
  window.setInterval(() => {
    tick();
    if (document.visibilityState === "visible") sendEvent("pulse").catch(() => {});
  }, 15000);
  document.addEventListener("visibilitychange", () => {
    tick();
    if (document.visibilityState === "visible") lastTick = Date.now();
    else sendEvent("pulse").catch(() => {});
  });
  window.addEventListener("pagehide", () => {
    tick();
    sendEvent("leave").catch(() => {});
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", track, { once: true });
  } else {
    track();
  }
  if (root) window.setInterval(update, 30000);
})();
