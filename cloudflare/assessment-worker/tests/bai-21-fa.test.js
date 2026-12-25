import test from "node:test";
import assert from "node:assert/strict";
import { baiFa } from "../src/tests/bai-21-fa.js";
import { ASSESSMENTS } from "../src/registry.js";

test("BAI is registered with the expected identifier",()=>{
  assert.equal(ASSESSMENTS["bai-21-fa"],baiFa);
});

test("21 answers are validated and summed on the standard 0–3 scale",()=>{
  const answers=Array(21).fill(0);
  answers[0]=1;answers[6]=2;answers[20]=3;
  const result=baiFa.validate({consent:true,testId:"bai-21-fa",answers,score:6,severity:"minimal"});
  assert.equal(result.ok,true);
  assert.equal(result.data.score,6);
  assert.equal(result.data.severity,"minimal");
});

test("severity bands match the BAI scoring guide",()=>{
  const cases=[[0,"minimal"],[7,"minimal"],[8,"mild"],[15,"mild"],[16,"moderate"],[25,"moderate"],[26,"severe"],[63,"severe"]];
  for(const [score,severity] of cases){
    const answers=Array(21).fill(0);
    let remaining=score;
    for(let i=0;i<answers.length;i++){const n=Math.min(3,remaining);answers[i]=n;remaining-=n;}
    const result=baiFa.validate({consent:true,answers,score,severity});
    assert.equal(result.ok,true,"score "+score);
  }
});

test("incomplete, out-of-range, altered-score and non-consented requests are rejected",()=>{
  const answers=Array(21).fill(0);
  assert.equal(baiFa.validate({consent:true,answers:answers.slice(1),score:0,severity:"minimal"}).ok,false);
  const invalid=answers.slice();invalid[2]=4;
  assert.equal(baiFa.validate({consent:true,answers:invalid,score:4,severity:"minimal"}).ok,false);
  assert.equal(baiFa.validate({consent:true,answers,score:1,severity:"minimal"}).ok,false);
  assert.equal(baiFa.validate({consent:false,answers,score:0,severity:"minimal"}).ok,false);
});

test("prompt contains all 21 symptoms and avoids diagnostic conclusions",()=>{
  const answers=Array(21).fill(0);answers[6]=3;
  const valid=baiFa.validate({consent:true,answers,score:3,severity:"minimal"});
  const {system,prompt}=baiFa.buildPrompt(valid.data);
  assert.equal(prompt.itemResponses.length,21);
  assert.equal(prompt.itemResponses[6].symptom,"تپش شدید یا تند شدن ضربان قلب");
  assert.match(system,/تشخیص اختلال اضطرابی/);
  assert.match(system,/علت پزشکی یا روان‌شناختی آن‌ها را حدس نزن/);
});
