(() => {
  const API = "https://stats.seymari.ir/api/stats";
  const root = document.querySelector("[data-site-stats]");
  if (!root) return;

  const number = (value) => new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
  const dateText = (isoDate) => {
    if (!isoDate) return "";
    const [year, month, day] = isoDate.split("-").map(Number);
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran"
    }).format(new Date(Date.UTC(year, month - 1, day, 12)));
  };

  let visitorId;
  try {
    visitorId = localStorage.getItem("seymari_stats_visitor");
    if (!visitorId) {
      visitorId = crypto.randomUUID();
      localStorage.setItem("seymari_stats_visitor", visitorId);
    }
  } catch {
    visitorId = crypto.randomUUID();
  }

  const sendPresence = (event) => fetch(API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visitorId, event })
  }).catch(() => {});

  const update = async () => {
    try {
      const response = await fetch(API, { method: "GET", cache: "no-store" });
      if (!response.ok) throw new Error("Stats unavailable");
      const data = await response.json();
      root.querySelector('[data-stat="today"]').textContent = number(data.today);
      root.querySelector('[data-stat="total"]').textContent = number(data.total);
      root.querySelector('[data-stat="online"]').textContent = number(data.online);
      root.querySelector('[data-stat="date"]').textContent = `آمار تا ${dateText(data.date)}`;
      root.classList.remove("site-stats__error");
    } catch {
      root.classList.add("site-stats__error");
      ["today", "total", "online"].forEach((key) => {
        const node = root.querySelector(`[data-stat="${key}"]`);
        if (node) node.textContent = "—";
      });
      root.querySelector('[data-stat="date"]').textContent = "آمار موقتاً در دسترس نیست";
    }
  };

  sendPresence("view").finally(update);
  window.setInterval(update, 30000);
  window.setInterval(() => sendPresence("heartbeat"), 60000);
  window.addEventListener("pageshow", () => {
    sendPresence("heartbeat");
    update();
  });
})();