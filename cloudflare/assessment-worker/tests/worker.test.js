import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const origin = "https://seymari.ir";
const endpoint = "https://worker.example/";
const answers = Array(21).fill(0);
answers[8] = 2;
const validPayload = {
  consent: true,
  testId: "bdi-ii-fa",
  score: 2,
  severity: "minimal",
  answers
};

function makeEnv(overrides = {}) {
  const calls = { ai: 0, rate: 0, model: null, input: null };
  const env = {
    RATE_LIMITER: {
      async limit() {
        calls.rate++;
        return { success: true };
      }
    },
    AI: {
      async run(model, input) {
        calls.ai++;
        calls.model = model;
        calls.input = input;
        return { response: "این یک گزارش نمونه فارسی با طول کافی است تا اعتبارسنجی حداقل طول پاسخ در مسیر HTTP سرویس نیز با موفقیت انجام شود." };
      }
    },
    ...overrides
  };
  return { env, calls };
}

function request({ method = "POST", body, requestOrigin = origin, headers = {} } = {}) {
  const init = { method, headers: { Origin: requestOrigin, ...headers } };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  return new Request(endpoint, init);
}

test("درخواست معتبر شامل پاسخ غیرصفر سؤال ۹ از دامنه اصلی گزارش تولید می‌کند", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({ body: validPayload }), env);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.testId, "bdi-ii-fa");
  assert.match(data.report, /گزارش نمونه/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(calls.rate, 1);
  assert.equal(calls.ai, 1);
  assert.equal(calls.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.deepEqual(calls.input.chat_template_kwargs, { enable_thinking: false });
  assert.equal(calls.input.max_completion_tokens, 2600);
  const modelPrompt = JSON.parse(calls.input.messages[1].content);
  assert.equal(modelPrompt.itemResponses.length, 21);
  assert.equal(modelPrompt.itemResponses[8].item, 9);
  assert.equal(modelPrompt.itemResponses[8].selectedScore, 2);
  assert.equal(modelPrompt.itemResponses[8].selectedResponse, "دلم می‌خواهد خودم را بکشم.");
});

test("درخواست preflight مجاز بدون فراخوانی مدل پاسخ می‌گیرد", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({ method: "OPTIONS", headers: { "Access-Control-Request-Headers": "authorization,content-type" } }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
  assert.match(response.headers.get("Access-Control-Allow-Headers") || "", /authorization/i);
  assert.equal(calls.ai, 0);
  assert.equal(calls.rate, 0);
});

test("مبدأ خارج از فهرست مجاز رد می‌شود", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({
    body: validPayload,
    requestOrigin: "https://malicious.example"
  }), env);
  assert.equal(response.status, 403);
  assert.equal(calls.ai, 0);
  assert.equal(calls.rate, 0);
});

test("روش غیر از POST و OPTIONS رد می‌شود", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(request({ method: "GET" }), env);
  assert.equal(response.status, 405);
});

test("بدون اتصال Workers AI سرویس در دسترس نیست", async () => {
  const { env } = makeEnv({ AI: undefined });
  const response = await worker.fetch(request({ body: validPayload }), env);
  assert.equal(response.status, 503);
});

test("محدودیت نرخ درخواست از فراخوانی مدل جلوگیری می‌کند", async () => {
  const { env, calls } = makeEnv({
    RATE_LIMITER: {
      async limit() {
        calls.rate++;
        return { success: false };
      }
    }
  });
  const response = await worker.fetch(request({ body: validPayload }), env);
  assert.equal(response.status, 429);
  assert.equal(calls.ai, 0);
});

test("JSON نامعتبر با خطای ۴۰۰ رد می‌شود", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({ body: "{" }), env);
  assert.equal(response.status, 400);
  assert.equal(calls.ai, 0);
});

test("درخواست بدون رضایت صریح به مدل ارسال نمی‌شود", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({
    body: { ...validPayload, consent: false }
  }), env);
  assert.equal(response.status, 422);
  assert.equal(calls.ai, 0);
});

test("شناسه آزمون ثبت‌نشده فعال نیست", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(request({
    body: { ...validPayload, testId: "not-enabled" }
  }), env);
  assert.equal(response.status, 404);
  assert.equal(calls.ai, 0);
});

test("خطای Rate Limiter به‌صورت fail-closed مدیریت می‌شود", async () => {
  const { env, calls } = makeEnv({
    RATE_LIMITER: {
      async limit() {
        calls.rate++;
        throw new Error("binding unavailable");
      }
    }
  });
  const response = await worker.fetch(request({ body: validPayload }), env);
  assert.equal(response.status, 503);
  assert.equal(calls.ai, 0);
});
