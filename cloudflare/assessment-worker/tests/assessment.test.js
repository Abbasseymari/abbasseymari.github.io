import test from "node:test";
import assert from "node:assert/strict";
import { ASSESSMENTS } from "../src/registry.js";
import { bdiII, scoreAnswers, severityForScore } from "../src/tests/bdi-ii-fa.js";

const zeroAnswers = Array(21).fill(0);
const validBody = (answers) => ({
  consent:true,
  answers,
  score:scoreAnswers(answers),
  severity:severityForScore(scoreAnswers(answers))
});

test("آزمون BDI-II در Registry ثبت شده است",()=>assert.equal(ASSESSMENTS["bdi-ii-fa"],bdiII));

test("نمره‌گذاری دو سؤال هفت‌گزینه‌ای با نگاشت اختصاصی انجام می‌شود",()=>{
  const answers=zeroAnswers.slice();answers[15]=2;answers[17]=4;
  assert.equal(scoreAnswers(answers),3);
});

test("حداکثر نمره آزمون ۶۳ است",()=>{
  const answers=Array(21).fill(3);answers[15]=6;answers[17]=6;
  assert.equal(scoreAnswers(answers),63);
});

test("سطوح شدت مطابق بازه‌های تعریف‌شده تعیین می‌شوند",()=>{
  assert.equal(severityForScore(13),"minimal");
  assert.equal(severityForScore(14),"mild");
  assert.equal(severityForScore(19),"mild");
  assert.equal(severityForScore(20),"moderate");
  assert.equal(severityForScore(28),"moderate");
  assert.equal(severityForScore(29),"severe");
});

test("درخواست معتبر با رضایت و هر ۲۱ پاسخ پذیرفته می‌شود",()=>{
  assert.equal(bdiII.validate(validBody(zeroAnswers)).ok,true);
});

test("آرایه ناقص ۲۰تایی رد می‌شود",()=>{
  const result=bdiII.validate({...validBody(zeroAnswers),answers:zeroAnswers.slice(0,8).concat(zeroAnswers.slice(9))});
  assert.equal(result.ok,false);
});

test("متن دقیق پاسخ‌ها و سؤال ۹ به پرامپت منتقل می‌شود",()=>{
  const answers=zeroAnswers.slice();answers[8]=2;answers[15]=4;
  const validated=bdiII.validate(validBody(answers));
  assert.equal(validated.ok,true);
  const {prompt,system}=bdiII.buildPrompt(validated.data);
  assert.equal(prompt.itemResponses.length,21);
  assert.equal(prompt.itemResponses[8].selectedResponse,"دلم می‌خواهد خودم را بکشم.");
  assert.equal(prompt.itemResponses[15].selectedResponse,"خیلی کمتر از معمول می‌خوابم.");
  assert.equal(prompt.itemResponses[15].selectedScore,2);
  assert.match(system,/پنج سؤال واقعی فرد/);
  assert.match(system,/زیرمقیاس رسمی/);
  assert.match(system,/علت، سابقه، رویداد یا نشانه‌ای را که در داده‌ها نیست نساز/);
  assert.deepEqual(prompt.domainProfile.map(x=>x.label),["هیجانی","شناختی","جسمی و رفتاری"]);
});

test("نمره یا سطح شدت دستکاری‌شده پذیرفته نمی‌شود",()=>{
  assert.equal(bdiII.validate({...validBody(zeroAnswers),score:2}).ok,false);
  assert.equal(bdiII.validate({...validBody(zeroAnswers),severity:"mild"}).ok,false);
});

test("پاسخ خارج از گزینه‌های واقعی سؤال رد می‌شود",()=>{
  const answers=zeroAnswers.slice();answers[15]=7;
  assert.equal(bdiII.validate(validBody(answers)).ok,false);
});

import { characterFa } from "../src/tests/character-psyche-fa.js";

test("آزمون Character در Registry ثبت شده است",()=>assert.equal(ASSESSMENTS["character-psyche-fa"],characterFa));

test("درخواست Character با ۱۲ پاسخ و رضایت معتبر پذیرفته می‌شود",()=>{
 const body={consent:true,answers:Array(12).fill(0),responses:Array.from({length:12},(_,i)=>({question:"سؤال "+i,answer:"گزینه"})),scores:{lead:0,crea:0,disc:0,comm:0,adapt:0,anal:0,intro:0,extro:0},type:"TheOracle"};
 assert.equal(characterFa.validate(body).ok,true);
});

test("درخواست Character بدون رضایت یا با پاسخ ناقص رد می‌شود",()=>{
 const base={consent:true,answers:Array(12).fill(0),responses:Array.from({length:12},(_,i)=>({question:"سؤال "+i,answer:"گزینه"})),scores:{lead:0,crea:0,disc:0,comm:0,adapt:0,anal:0,intro:0,extro:0},type:"TheOracle"};
 assert.equal(characterFa.validate({...base,consent:false}).ok,false);
 assert.equal(characterFa.validate({...base,answers:Array(11).fill(0)}).ok,false);
 assert.equal(characterFa.validate({...base,answers:[...Array(11).fill(0),5]}).ok,false);
});

test("پرامپت Character گزارش غیرتشخیصی و ساختار فارسی را الزام می‌کند",()=>{
 const body={consent:true,answers:Array(12).fill(0),responses:Array.from({length:12},(_,i)=>({question:"سؤال "+i,answer:"گزینه"})),scores:{lead:0,crea:0,disc:0,comm:0,adapt:0,anal:0,intro:0,extro:0},type:"TheOracle"};
 const {system,prompt}=characterFa.buildPrompt(characterFa.validate(body).data);
 assert.equal(prompt.answers.length,12);
 assert.equal(prompt.responses.length,12);
 assert.equal(prompt.profile.type,"خردمندِ تحلیل‌گر");
 assert.match(system,/این آزمون علمی یا استانداردشده نیست/);
 assert.match(system,/از کجا شروع کنید/);
});
