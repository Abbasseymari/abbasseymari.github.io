const { test, expect } = require("@playwright/test");

const pages = [
  "/", "/404.html",
  "/articles/", "/articles/cbt/", "/articles/depression/", "/articles/gad/",
  "/articles/ocd/", "/articles/panic/", "/articles/ptsd/", "/articles/social-anxiety/",
  "/videos/", "/videos/aparat/", "/videos/youtube/",
  "/tests/bai/", "/tests/depression/", "/tests/mbti/",
  "/tests/perfectionism/", "/tests/perfectionism/private-stats.html", "/tests/scl90/"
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
        if (route === "/tests/depression/") {\n          await page.locator("#accessPassword").fill("0000");\n          await page.locator("#accessForm button[type=submit]").click();\n        }\n        await expect(page.locator("main").first()).toBeVisible();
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
    await options.first().check({ force: true });
    await expect(step).not.toHaveText(before, { timeout: 5000 });
    await expect(page.locator("#prevBtn")).toBeEnabled();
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
