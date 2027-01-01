import test from "node:test";
import assert from "node:assert/strict";
import { BDI_II, BAI, getAssessment, listAssessments } from "../assessments/catalog.js";

function definition(prefix, special = []) {
  return Array.from({ length: 21 }, (_, index) => {
    const count = special.includes(index) ? 7 : 4;
    return {
      id: prefix + String(index + 1).padStart(2, "0"),
      prompt: "سؤال آزمایشی " + (index + 1),
      options: Array.from({ length: count }, (_, option) => ({
        key: String(option), label: "گزینه " + (option + 1)
      }))
    };
  });
}
function answers(prefix, value = "0") {
  return Object.fromEntries(Array.from({ length: 21 }, (_, index) => [
    prefix + String(index + 1).padStart(2, "0"), value
  ]));
}

test("private catalog exposes only the two selected instruments", () => {
  assert.equal(getAssessment("bdi-ii-fa", "1.0"), BDI_II);
  assert.equal(getAssessment("bai-21-fa", "1.0"), BAI);
  assert.equal(getAssessment("bdi-ii-fa", "2.0"), null);
  assert.deepEqual(listAssessments().map(item => item.id).sort(), ["bai-21-fa", "bdi-ii-fa"]);
});

test("Beck assessments are assigned to the correct clinical categories", () => {
  assert.equal(BDI_II.category, "depression");
  assert.equal(BAI.category, "anxiety");
  assert.equal(listAssessments().find(item => item.id === "bdi-ii-fa").category, "depression");
  assert.equal(listAssessments().find(item => item.id === "bai-21-fa").category, "anxiety");
});

test("BDI-II definition enforces 21 items and seven response options on items 16 and 18", () => {
  assert.equal(BDI_II.validateDefinition(definition("bdi_", [15, 17])), true);
  assert.equal(BDI_II.validateDefinition(definition("bdi_")), false);
  const invalid = definition("bdi_", [15, 17]);
  invalid[15].options.pop();
  assert.equal(BDI_II.validateDefinition(invalid), false);
});

test("BDI-II scoring preserves special sleep and appetite scoring", () => {
  const response = answers("bdi_");
  response.bdi_16 = "1";
  response.bdi_18 = "2";
  const result = BDI_II.score(response);
  assert.equal(result.total, 2);
  assert.equal(result.itemScores[15].score, 1);
  assert.equal(result.itemScores[17].score, 1);
  assert.equal(result.maxScore, 63);
});

test("BDI-II flags a positive response to item 9 independently of total score", () => {
  const response = answers("bdi_");
  response.bdi_09 = "1";
  const result = BDI_II.score(response);
  assert.equal(result.total, 1);
  assert.equal(result.safetyFlag, true);
  assert.equal(result.safetyItemScore, 1);
  assert.match(result.safetySignal, /آسیب به خود/);
});

test("BDI-II classifies the existing website cut-score boundaries", () => {
  const cases = [[13, "حداقل"], [14, "خفیف"], [19, "خفیف"], [20, "متوسط"], [28, "متوسط"], [29, "شدید"], [63, "شدید"]];
  for (const [target, expected] of cases) {
    const response = answers("bdi_");
    let remaining = target;
    for (let index = 0; index < 21 && remaining > 0; index++) {
      const id = "bdi_" + String(index + 1).padStart(2, "0");
      const value = Math.min(3, remaining);
      response[id] = String(value === 3 && (index === 15 || index === 17) ? 5 : value === 2 && (index === 15 || index === 17) ? 3 : value);
      remaining -= value;
    }
    assert.equal(remaining, 0);
    assert.equal(BDI_II.score(response).band, expected);
  }
});

test("BAI scoring and severity boundaries match the existing website", () => {
  const cases = [[7, "حداقل"], [8, "خفیف"], [15, "خفیف"], [16, "متوسط"], [25, "متوسط"], [26, "شدید"], [63, "شدید"]];
  for (const [target, expected] of cases) {
    const response = answers("bai_");
    let remaining = target;
    for (let index = 0; index < 21 && remaining > 0; index++) {
      const value = Math.min(3, remaining);
      response["bai_" + String(index + 1).padStart(2, "0")] = String(value);
      remaining -= value;
    }
    assert.equal(remaining, 0);
    const result = BAI.score(response);
    assert.equal(result.total, target);
    assert.equal(result.band, expected);
  }
});

test("response validators reject missing, extra, and out-of-range answers", () => {
  const bdiItems = definition("bdi_", [15, 17]);
  assert.equal(BDI_II.validateAnswers(answers("bdi_"), bdiItems), true);
  assert.equal(BDI_II.validateAnswers({ bdi_01: "0" }, bdiItems, { partial: true }), true);
  assert.equal(BDI_II.validateAnswers({ bdi_01: "0" }, bdiItems), false);
  assert.equal(BDI_II.validateAnswers({ ...answers("bdi_"), unknown: "0" }, bdiItems), false);
  assert.equal(BAI.validateAnswers({ ...answers("bai_"), bai_01: "4" }, definition("bai_")), false);
});
