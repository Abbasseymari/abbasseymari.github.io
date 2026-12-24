import test from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, AXES, scoreMBTI } from "../../../tests/mbti/data.js";
import { mbtiFa } from "../src/tests/mbti-87-fa.js";
import { ASSESSMENTS } from "../src/registry.js";

test("پرسشنامه MBTI دقیقاً ۸۷ سؤال دوتایی دارد",()=>{
  assert.equal(QUESTIONS.length,87);
  assert.ok(QUESTIONS.every(q=>q.options.length===2&&q.axis>=0&&q.axis<4));
});

test("متن سؤال ۵۰ با نسخه کامل منتشرشده از همین پرسشنامه تطبیق دارد",()=>{
  assert.equal(QUESTIONS[49].options[0],"مردم خیلی دوست دارند که شما آن را انجام دهید");
  assert.equal(QUESTIONS[49].options[1],"این منطقی‌ترین کاری است که انجام می‌دهید");
  assert.equal(QUESTIONS[49].axis,2);
});

test("همه نمره‌های جدول منبع در بازه صفر تا دو و با ساختار دوگزینه‌ای هستند",()=>{
  assert.equal(QUESTIONS.length,87);
  for(const q of QUESTIONS){
    assert.equal(q.a.length,2);assert.equal(q.b.length,2);
    for(const score of [...q.a,...q.b]) assert.ok(Number.isInteger(score)&&score>=0&&score<=2);
  }
});

test("هر چهار بُعد در داده‌ها حضور دارند",()=>{
  assert.deepEqual([...new Set(QUESTIONS.map(q=>q.axis))],[0,1,2,3]);
  assert.equal(AXES.length,4);
});

test("آزمون MBTI در Registry فعال است",()=>{
  assert.equal(ASSESSMENTS["mbti-87-fa"],mbtiFa);
});

test("پاسخ‌های ۸۷تایی نمره و کد چهارحرفی می‌سازند",()=>{
  const result=scoreMBTI(Array(87).fill(0));
  assert.equal(result.profile.length,4);
  assert.equal(result.type.length,4);
  assert.ok(result.profile.every(x=>x.preferred.length===1&&Number.isFinite(x.gap)));
});

test("درخواست معتبر MBTI پذیرفته و در سرور دوباره نمره‌گذاری می‌شود",()=>{
  const answers=Array(87).fill(0);
  const scored=scoreMBTI(answers);
  const result=mbtiFa.validate({consent:true,testId:"mbti-87-fa",answers,type:scored.type});
  assert.equal(result.ok,true);
  assert.equal(result.data.type,scored.type);
  assert.equal(result.data.profile.length,4);
});

test("پاسخ ناقص، مقدار خارج از دامنه و کد تیپ دستکاری‌شده رد می‌شوند",()=>{
  const answers=Array(87).fill(0),scored=scoreMBTI(answers);
  assert.equal(mbtiFa.validate({consent:true,answers:answers.slice(0,86),type:scored.type}).ok,false);
  const invalid=answers.slice();invalid[12]=2;
  assert.equal(mbtiFa.validate({consent:true,answers:invalid,type:scored.type}).ok,false);
  assert.equal(mbtiFa.validate({consent:true,answers,type:"XXXX"}).ok,false);
});

test("گزارش هوش مصنوعی شامل چهار بُعد و همه پاسخ‌های انتخاب‌شده است",()=>{
  const answers=Array(87).fill(1),scored=scoreMBTI(answers);
  const validated=mbtiFa.validate({consent:true,answers,type:scored.type});
  const {prompt,system}=mbtiFa.buildPrompt(validated.data);
  assert.equal(prompt.itemResponses.length,87);
  assert.equal(prompt.dimensions.length,4);
  assert.ok(prompt.careerContext.work.length>20);
  assert.ok(prompt.careerContext.fields.length>5);
  assert.equal(prompt.itemResponses[86].selected,"ب");
  assert.match(system,/نسخه رسمی MBTI Form M نیست/);
  assert.match(system,/پیشنهادهای رشد/);
});
