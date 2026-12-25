import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const origin="https://seymari.ir";
const endpoint="https://worker.example/";

test("BAI request is accepted and validated before the model receives it",async()=>{
  const answers=Array(21).fill(0);answers[6]=2;answers[13]=1;
  const payload={consent:true,testId:"bai-21-fa",score:3,severity:"minimal",answers};
  let captured=null;
  const env={
    RATE_LIMITER:{async limit(){return {success:true};}},
    AI:{async run(_model,input){captured=input;return {response:"گزارش نمونه فارسی برای بررسی نشانه‌های اضطراب و پیشنهاد پیگیری مناسب، بر پایه پاسخ‌های ثبت‌شده در پرسشنامه."};}}
  };
  const response=await worker.fetch(new Request(endpoint,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(payload)}),env);
  const data=await response.json();
  assert.equal(response.status,200);
  assert.equal(data.testId,"bai-21-fa");
  const prompt=JSON.parse(captured.messages[1].content);
  assert.equal(prompt.itemResponses.length,21);
  assert.equal(prompt.itemResponses[6].score,2);
  assert.equal(prompt.totalScore,3);
});

test("BAI score tampering is rejected before calling the model",async()=>{
  const answers=Array(21).fill(0);
  const env={RATE_LIMITER:{async limit(){return {success:true};}},AI:{async run(){throw new Error("must not run");}}};
  const response=await worker.fetch(new Request(endpoint,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({consent:true,testId:"bai-21-fa",score:5,severity:"minimal",answers})}),env);
  assert.equal(response.status,422);
});
