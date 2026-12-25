import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS, GROUPS, COMPOSITES } from "../src/tests/perfectionism-59-fa-data.js";
import { perfectionism59Fa } from "../src/tests/perfectionism-59-fa.js";

test("پرسشنامه دقیقاً ۵۹ گویه و هشت خرده‌مقیاس دارد",()=>{
 assert.equal(ITEMS.length,59);
 assert.equal(GROUPS.length,8);
 assert.equal(GROUPS.reduce((n,g)=>n+g.items.length,0),59);
 assert.equal(GROUPS.flatMap(g=>g.items).sort((a,b)=>a-b).join(","),Array.from({length:59},(_,i)=>i+1).join(","));
 assert.equal(ITEMS[0],"برای اینکه از کارم رضایت داشته باشم، لازم است آن کار بی‌نقص باشد.");
 assert.equal(ITEMS[58],"زمان زیادی را صرف نگرانی درباره نظر دیگران نسبت به خودم می‌کنم.");
});
test("اعتبارسنجی پاسخ‌ها فقط ۵۹ عدد صحیح از ۱ تا ۵ را می‌پذیرد",()=>{
 assert.equal(perfectionism59Fa.validate({consent:true,answers:Array(59).fill(3)}).ok,true);
 assert.equal(perfectionism59Fa.validate({consent:false,answers:Array(59).fill(3)}).ok,false);
 assert.equal(perfectionism59Fa.validate({consent:true,answers:Array(58).fill(3)}).ok,false);
 assert.equal(perfectionism59Fa.validate({consent:true,answers:[...Array(58).fill(3),6]}).ok,false);
});
test("پرامپت تحلیل شامل هشت خرده‌مقیاس، سه نمره ترکیبی و داده‌های هنجاری است",()=>{
 const answers=Array(59).fill(3);
 const valid=perfectionism59Fa.validate({consent:true,answers});
 const {system,prompt}=perfectionism59Fa.buildPrompt(valid.data);
 assert.equal(prompt.subscaleScores.length,8);
 assert.equal(prompt.compositeScores.length,3);
 assert.equal(prompt.itemResponses.length,59);
 assert.match(system,/در متن گزارش هیچ عدد/);\n assert.match(system,/وضعیت شما چیست؟/);\n assert.doesNotMatch(system,/از عبارت‌های قدیمی یا تخصصی/);
 assert.equal(prompt.compositeScores[0].score,12);
 assert.equal(prompt.compositeScores[1].score,12);
 assert.equal(prompt.compositeScores[2].score,24);
});
