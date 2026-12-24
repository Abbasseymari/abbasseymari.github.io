import test from "node:test";
import assert from "node:assert/strict";
import { ASSESSMENTS } from "../src/registry.js";
import { bdiII, scoreAnswers, severityForScore } from "../src/tests/bdi-ii-fa.js";

const fullZeroAnswers = Array(21).fill(0);
const apiZeroAnswers = fullZeroAnswers.filter((_, index) => index !== 8);

test("آزمون BDI-II در Registry ثبت شده است", () => {
  assert.equal(ASSESSMENTS["bdi-ii-fa"], bdiII);
});

test("نمره‌گذاری دو سؤال هفت‌گزینه‌ای با نگاشت اختصاصی انجام می‌شود", () => {
  const answers = fullZeroAnswers.slice();
  answers[15] = 2;
  answers[17] = 4;
  assert.equal(scoreAnswers(answers), 3);
});

test("حداکثر نمره آزمون ۶۳ است", () => {
  const answers = Array(21).fill(3);
  answers[15] = 6;
  answers[17] = 6;
  assert.equal(scoreAnswers(answers), 63);
});

test("سطوح شدت مطابق بازه‌های تعریف‌شده تعیین می‌شوند", () => {
  assert.equal(severityForScore(13), "minimal");
  assert.equal(severityForScore(14), "mild");
  assert.equal(severityForScore(19), "mild");
  assert.equal(severityForScore(20), "moderate");
  assert.equal(severityForScore(28), "moderate");
  assert.equal(severityForScore(29), "severe");
});

test("درخواست معتبر با رضایت و ۲۰ پاسخ غیرحساس پذیرفته می‌شود", () => {
  const result = bdiII.validate({
    consent: true,
    answers: apiZeroAnswers,
    score: 0,
    severity: "minimal"
  });
  assert.equal(result.ok, true);
});

test("قرارداد API آرایه ۲۱تایی شامل جایگاه سؤال ۹ را رد می‌کند", () => {
  const result = bdiII.validate({
    consent: true,
    answers: fullZeroAnswers,
    score: 0,
    severity: "minimal"
  });
  assert.equal(result.ok, false);
});

test("پاسخ سؤال ۹ در داده ارسالی به مدل وجود ندارد", () => {
  const validated = bdiII.validate({
    consent: true,
    answers: apiZeroAnswers,
    score: 0,
    severity: "minimal"
  });
  assert.equal(validated.ok, true);
  const { prompt, system } = bdiII.buildPrompt(validated.data);
  assert.equal(prompt.itemResponses.some(item => item.item === 9), false);
  assert.equal(prompt.itemResponses.length, 20);
  assert.match(system, /داده سؤال ایمنی در اختیار تو قرار نگرفته است/);
});

test("نمره یا سطح شدت دستکاری‌شده پذیرفته نمی‌شود", () => {
  assert.equal(bdiII.validate({
    consent: true, answers: apiZeroAnswers, score: 2, severity: "minimal"
  }).ok, false);

  assert.equal(bdiII.validate({
    consent: true, answers: apiZeroAnswers, score: 0, severity: "mild"
  }).ok, false);
});
