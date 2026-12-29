const { test, expect } = require("@playwright/test");

const pages = [
  "/", "/404.html",
  "/articles/", "/articles/cbt/", "/articles/depression/", "/articles/gad/",
  "/articles/ocd/", "/articles/panic/", "/articles/ptsd/", "/articles/social-anxiety/",
  "/videos/", "/videos/aparat/", "/videos/youtube/",
  "/tests/bai/", "/tests/depression/", "/tests/mbti/",
  "/tests/perfectionism/", "/tests/attachment/", "/tests/perfectionism/private-stats.html", "/tests/scl90/", "/tests/values/"
];
const viewports = [
  { width: 320, height: 740, label: "small phone" },
  { width: 375, height: 812, label: "phone" },
  { width: 430, height: 932, label: "large phone" },
  { width: 768, height: 1024, label: "tablet" },
  { width: 1024, height: 768, label: "small laptop" },
  { width: 1440, height: 900, label: "desktop" }
];

for (const viewport of viewports) {
  test.describe(`Responsive smoke: ${viewport.label} (${viewport.width}px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    for (const route of pages) {
      test(`${route} loads in RTL without horizontal overflow or uncaught JS errors`, async ({ page }) => {
        const pageErrors = [];
        page.on("pageerror", error => pageErrors.push(error.message));
        const response = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(response && response.status(), `HTTP status for ${route}`).toBe(200);
        await expect(page.locator("html")).toHaveAttribute("lang", "fa");
        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        await expect(page).toHaveTitle(/.+/);
        if (route === "/tests/depression/") {
          await page.locator("#accessPassword").fill("0000");
          await page.locator("#accessForm button[type=submit]").click();
        }
        await expect(page.locator("main").first()).toBeVisible();
        const overflow = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          content: document.documentElement.scrollWidth
        }));
        expect(overflow.content, `horizontal overflow: ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(overflow.viewport + 1);
        expect(pageErrors, `uncaught JavaScript errors on ${route}`).toEqual([]);
        await expect(page.locator("body")).not.toBeEmpty();
      });
    }
  });
}

const quizzes = [
  { route: "/tests/bai/", start: null },
  { route: "/tests/depression/", start: "password" },
  { route: "/tests/mbti/", start: null },
  { route: "/tests/perfectionism/", start: "button" },
  { route: "/tests/attachment/", start: "button" },
  { route: "/tests/scl90/", start: null }
];

for (const quiz of quizzes) {
  test(`quiz interaction works: ${quiz.route}`, async ({ page }) => {
    await page.goto(quiz.route, { waitUntil: "domcontentloaded" });
    if (quiz.start === "password") {
      await page.locator("#accessPassword").fill("bad-code");
      await page.locator("#accessForm button[type=submit]").click();
      await expect(page.locator("#accessError")).toContainText("صحیح نیست");
      await page.locator("#accessPassword").fill("0000");
      await page.locator("#accessForm button[type=submit]").click();
      await expect(page.locator("#main-content")).toBeVisible();
    }
    if (quiz.start === "button") {
      await page.locator("#startBtn").click();
      await expect(page.locator("#questionView")).toBeVisible();
    }
    const step = page.locator("#stepLabel");
    const before = await step.textContent();
    const options = page.locator("#options input[type=radio]");
    await expect(options.first()).toBeVisible();
    expect(await options.count()).toBeGreaterThan(1);
    await page.locator("#options .option").first().click();
    await expect(step).not.toHaveText(before, { timeout: 5000 });
    await expect(page.locator("#prevBtn")).toBeEnabled();
    await expect(page.locator("#prevBtn")).toBeVisible();
    await page.locator("#prevBtn").click();
    await expect(step).toHaveText(before);
  });
}

test("depression assessment access gate hides the test until the correct code is entered", async ({ page }) => {
  await page.goto("/tests/depression/");
  await expect(page.locator("#accessGate")).toBeVisible();
  await expect(page.locator("#main-content")).toBeHidden();
  await page.locator("#accessPassword").fill("0000");
  await page.locator("#accessForm button[type=submit]").click();
  await expect(page.locator("#accessGate")).toBeHidden();
  await expect(page.locator("#main-content")).toBeVisible();
});

test("shared accessibility helpers are available without breaking the homepage", async ({ page }) => {
  await page.goto("/");
  const api = await page.evaluate(() => ({
    loaded: !!window.SeymariUI,
    methods: window.SeymariUI ? Object.keys(window.SeymariUI).sort() : []
  }));
  expect(api.loaded).toBe(true);
  expect(api.methods).toEqual(["announce", "setBusy", "setStatus"]);
});


test("perfectionism assessment submits 59 complete answers from a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let aiPayload = null;
  await page.route("https://seymari-assessment-ai.seymari1994.workers.dev/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/event")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }
    aiPayload = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ report: "این گزارش آزمایشی برای بررسی مسیر ارسال پاسخ‌های کامل آزمون است و نتیجه بالینی محسوب نمی‌شود." })
    });
  });
  await page.goto("/tests/perfectionism/");
  await expect(page.locator("#startView")).toBeVisible();
  await expect(page.locator("#questionView")).toBeHidden();
  await page.locator("#startBtn").click();
  for (let question = 0; question < 59; question++) {
    await page.locator("#options .option").first().click();
  }
  await expect(page.locator("#stepLabel")).toContainText("پایان پرسشنامه");
  await expect(page.locator("#result")).toHaveClass(/show/);
  await expect(page.locator("#aiConsent")).not.toBeChecked();
  await expect(page.locator("#aiButton")).toBeDisabled();
  await page.locator("#aiConsent").check();
  await expect(page.locator("#aiButton")).toBeEnabled();
  await page.locator("#aiButton").click();
  await expect(page.locator("#aiStatus")).toContainText("آماده");
  expect(aiPayload).not.toBeNull();
  expect(aiPayload.testId).toBe("perfectionism-59-fa");
  expect(aiPayload.consent).toBe(true);
  expect(aiPayload.answers).toHaveLength(59);
  expect(aiPayload.answers.every(value => Number.isInteger(value) && value >= 1 && value <= 5)).toBe(true);
});


test("all AI-enabled assessments require explicit opt-in before report submission", async ({ page }) => {
  for (const route of ["/tests/bai/", "/tests/depression/", "/tests/mbti/", "/tests/perfectionism/", "/tests/attachment/", "/tests/scl90/"]) {
    await page.goto(route);
    await expect(page.locator("#aiConsent"), route).toHaveCount(1);
    await expect(page.locator("#aiButton"), route).toBeDisabled();
  }
});


test("RAAS assessment scores reverse-keyed items, displays a three-scale graphical profile and sends consented answers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let aiPayload = null;
  await page.route("https://seymari-assessment-ai.seymari1994.workers.dev/**", async route => {
    aiPayload = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ report: "تصویر کلی\\nاین گزارش آزمایشی برای بررسی مسیر تحلیل پرسشنامه دلبستگی است.\\nنزدیکی و صمیمیت\\nاین بخش گزارش آزمایشی است و تشخیص بالینی محسوب نمی‌شود." })
    });
  });
  await page.goto("/tests/attachment/");
  await expect(page.locator("#startView")).toBeVisible();
  await page.locator("#startBtn").click();
  await expect(page.locator("#stepLabel")).toContainText("سؤال ۱ از ۱۸");
  await expect(page.locator("#options .option")).toHaveCount(5);
  for (let question = 0; question < 18; question++) {
    await page.locator("#options .option").first().click();
  }
  await expect(page.locator("#stepLabel")).toContainText("پایان پرسشنامه");
  await expect(page.locator("#result")).toHaveClass(/show/);
  const scores = await page.locator("#scaleGrid .scale-score").allTextContents();
  expect(scores).toEqual(["۱۲ از ۲۴", "۸ از ۲۴", "۰ از ۲۴"]);
  await expect(page.locator("#aiButton")).toBeDisabled();
  await page.locator("#aiConsent").check();
  await page.locator("#aiButton").click();
  await expect(page.locator("#aiStatus")).toContainText("آماده");
  expect(aiPayload.testId).toBe("raas-18-fa");
  expect(aiPayload.consent).toBe(true);
  expect(aiPayload.answers).toHaveLength(18);
  expect(aiPayload.scores.map(item => item.score)).toEqual([12, 8, 0]);
});


test("values exercise completes with unique pairwise comparisons and a full ordered result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tests/values/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#quiz")).toBeVisible();
  const seen = new Set();
  let clicks = 0;
  while (await page.locator("#result").evaluate(el => !el.classList.contains("show"))) {
    const choices = page.locator("#choices .choice");
    await expect(choices).toHaveCount(2);
    const names = await choices.locator(".choice-name").allTextContents();
    const pair = names.slice().sort().join(" | ");
    expect(seen.has(pair), "a pair of values must never be shown twice").toBe(false);
    seen.add(pair);
    await choices.first().click();
    clicks++;
    expect(clicks).toBeLessThanOrEqual(100);
  }
  await expect(page.locator("#fullList li")).toHaveCount(25);
  await expect(page.locator("#valueChartList .value-chart-row")).toHaveCount(25);
  await expect(page.locator("#valueChartList .value-chart-bar").first()).toBeVisible();
  await expect(page.locator("#topFive .rank-row")).toHaveCount(5);
  expect(clicks).toBeGreaterThanOrEqual(78);
  expect(clicks).toBeLessThanOrEqual(94);
  expect(seen.size).toBe(clicks);
});
