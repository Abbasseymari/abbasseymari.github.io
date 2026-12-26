import test from "node:test";
import assert from "node:assert/strict";
import { raas18Fa } from "../src/tests/raas-18-fa.js";
import { ASSESSMENTS } from "../src/registry.js";

const answers=Array(18).fill(3);
function scoresFor(values){
 const reverse=new Set([6,8,16,17,18]);
 const keyed=values.map((v,i)=>reverse.has(i+1)?5-v:v-1);
 const groups=[
  {key:"closeness",items:[1,6,8,12,13,17]},
  {key:"dependence",items:[2,5,7,14,16,18]},
  {key:"anxiety",items:[3,4,9,10,11,15]}
 ];
 return groups.map(g=>({key:g.key,score:g.items.reduce((s,n)=>s+keyed[n-1],0)}));
}

test("RAAS is registered with its stable identifier",()=>{
 assert.equal(ASSESSMENTS["raas-18-fa"],raas18Fa);
});

test("18 complete answers and correctly calculated subscales are accepted",()=>{
 const result=raas18Fa.validate({consent:true,answers,scores:scoresFor(answers)});
 assert.equal(result.ok,true);
 assert.deepEqual(result.data.scales.map(s=>s.score),[12,12,12]);
});

test("reverse-keyed items are scored in the opposite direction",()=>{
 const values=Array(18).fill(1);
 const scores=scoresFor(values);
 assert.equal(scores[0].score,8); // Items 6, 8 and 17 reverse.
 assert.equal(scores[1].score,12); // Items 16 and 18 reverse.
 assert.equal(scores[2].score,0); // Anxiety items are not reversed.
});

test("incorrect, incomplete, out-of-range and non-consented submissions are rejected",()=>{
 assert.equal(raas18Fa.validate({consent:false,answers,scores:scoresFor(answers)}).ok,false);
 assert.equal(raas18Fa.validate({consent:true,answers:answers.slice(1),scores:scoresFor(answers)}).ok,false);
 const invalid=answers.slice();invalid[0]=6;
 assert.equal(raas18Fa.validate({consent:true,answers:invalid,scores:scoresFor(invalid)}).ok,false);
 const altered=scoresFor(answers);altered[0].score++;
 assert.equal(raas18Fa.validate({consent:true,answers,scores:altered}).ok,false);
});

test("prompt preserves the three dimensions and warns against unsupported cutoffs or diagnoses",()=>{
 const valid=raas18Fa.validate({consent:true,answers,scores:scoresFor(answers)});
 const {system,prompt}=raas18Fa.buildPrompt(valid.data);
 assert.equal(prompt.itemResponses.length,18);
 assert.equal(prompt.scales.length,3);
 assert.match(system,/هیچ جدول هنجاری یا نقطه برش/);
 assert.match(system,/برچسب قطعی/);
 assert.match(system,/نزدیکی و صمیمیت/);
});
