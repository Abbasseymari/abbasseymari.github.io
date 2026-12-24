import test from "node:test";
import assert from "node:assert/strict";
import { ASSESSMENTS } from "../src/registry.js";
import { bdiII, scoreAnswers, severityForScore } from "../src/tests/bdi-ii-fa.js";

const zeroAnswers = Array(21).fill(0);

test("آزمون BDI-II در Registry ثبت شده است", () => {
  assert.equal(ASSESSMENTS["bdi-ii-fa"], bdiII);
});

test("نمره‌گذاری دو سؤال هفت‌گزینه‌ای با نگاشت اختصاصی انجام می‌شود", () => {
  const answers = zeroAnswers.slice();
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

test("درخواست معتبر با رضایت و هر ۲۱ پاسخ پذیرفته می‌شود", () => {
  const result = bdiII.validate({
    consent: true,
    answers: zeroAnswers,
    score: 0,
    severity: "minimal"
  });
  assert.equal(result.ok, true);
});

test("قرارداد API آرایه ناقص ۲۰تایی را رد می‌کند", () => {
  const result = bdiII.validate({
    consent: true,
    answers: zeroAnswers.slice(0, 8).concat(zeroAnswers.slice(9)),
    score: 0,
    severity: "minimal"
  });
  assert.equal(result.ok, false);
});

test("پاسخ سؤال ۹ همراه با متن گزینه انتخاب‌شده وارد پرامپت مدل می‌شود", () => {
  const answers = zeroAnswers.slice();
  answers[8] = 2;
  const validated = bdiII.validate({
    consent: true,
    answers,
    score: 2,
    severity: "minimal"
  });
  assert.equal(validated.ok, true);
  const { prompt, system } = bdiII.buildPrompt(validated.data);
  const item9 = prompt.itemResponses.find(item => item.item === 9);
  assert.equal(prompt.itemResponses.length, 21);
  assert.equal(item9.selectedSeverity, 2);
  assert.equal(item9.selectedResponse, "دلم می‌خواهد خودم را بکشم.");
  assert.match(system, /پاسخ سؤال ۹ را در نظر بگیر/);
  assert.match(system, /ایمن بودن فرد نتیجه‌گیری نکن/);
});

test("نمره یا سطح شدت دستکاری‌شده پذیرفته نمی‌شود", () => {
  assert.equal(bdiII.validate({
    consent: true, answers: zeroAnswers, score: 2, severity: "minimal"
  }).ok, false);

  assert.equal(bdiII.validate({
    consent: true, answers: zeroAnswers, score: 0, severity: "mild"
  }).ok, false);
});
