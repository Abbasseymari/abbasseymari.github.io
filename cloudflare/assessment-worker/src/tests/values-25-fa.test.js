import test from "node:test";
import assert from "node:assert/strict";
import { values25Fa } from "./values-25-fa.js";

const ids=["love","forgiveness","family","career","friends","financial","self-worth","growth","appearance","health","approval","kindness","recreation","learning","religion","culture","freedom","independence","security","dignity","justice","impact","creativity","meaning","belonging"];

test("values assessment accepts a complete unique ranking and preserves its order",()=>{
 const result=values25Fa.validate({consent:true,rankedIds:ids});
 assert.equal(result.ok,true);
 assert.equal(result.data.ranked.length,25);
 assert.equal(result.data.ranked[0].id,"love");
 assert.equal(result.data.ranked[0].rank,1);
 assert.equal(result.data.ranked[24].rank,25);
});
test("values assessment rejects missing consent, missing values, duplicates and unknown ids",()=>{
 assert.equal(values25Fa.validate({rankedIds:ids}).ok,false);
 assert.equal(values25Fa.validate({consent:true,rankedIds:ids.slice(1)}).ok,false);
 assert.equal(values25Fa.validate({consent:true,rankedIds:[ids[0],...ids.slice(1,24),ids[0]]}).ok,false);
 assert.equal(values25Fa.validate({consent:true,rankedIds:[...ids.slice(1),"not-a-value"]}).ok,false);
});
test("prompt receives the ranking internally but instructs the model not to list it",()=>{
 const data=values25Fa.validate({consent:true,rankedIds:ids}).data;
 const {system,prompt}=values25Fa.buildPrompt(data);
 assert.equal(prompt.rankedValues.length,25);
 assert.match(system,/فهرست رتبه‌ها را بازگو نکن/);
 assert.match(system,/احساس ارزشمندی/);
 assert.match(system,/برنامه عملی برای هفت روز آینده/);
});
