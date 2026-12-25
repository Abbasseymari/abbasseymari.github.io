import test from "node:test";
import assert from "node:assert/strict";
import { scl90Fa } from "../src/tests/scl-90-r-fa.js";
import { ASSESSMENTS } from "../src/registry.js";

const answers = Array(90).fill(0);

test("کلید ۹ خرده‌مقیاس ۸۳ ماده غیرتکراری دارد و ۷ ماده اضافی جدا هستند",()=>{
  const result=scl90Fa.validate({consent:true,answers});
  assert.equal(result.ok,true);
  const {prompt}=scl90Fa.buildPrompt(result.data);
  const scaleItems=prompt.results.scales.flatMap(scale=>{
    assert.equal(scale.itemCount,scale.key==="SOM"?12:scale.key==="O-C"||scale.key==="ANX"||scale.key==="PSY"?10:scale.key==="INT"?9:scale.key==="DEP"?13:scale.key==="PHOB"?7:6);
    return scale.key;
  });
  assert.equal(scaleItems.length,9);
  assert.equal(prompt.results.additionalItems.length,7);
});

test("نمره‌گذاری شاخص‌های GSI، PST و PSDI با پاسخ‌های نمونه درست است",()=>{
  const sample=Array(90).fill(0);
  sample[0]=4;sample[1]=2;sample[18]=3;
  const result=scl90Fa.validate({consent:true,answers:sample});
  assert.equal(result.ok,true);
  assert.equal(result.data.results.GSI,Number((9/90).toFixed(3)));
  assert.equal(result.data.results.PST,3);
  assert.equal(result.data.results.PSDI,3);
  assert.equal(result.data.results.scales[0].rawScore,4);
  assert.equal(result.data.results.scales[0].meanScore,Number((4/12).toFixed(3)));
});

test("درخواست ناقص، پاسخ غیرصحیح یا خارج از دامنه رد می‌شود",()=>{
  assert.equal(scl90Fa.validate({consent:true,answers:answers.slice(1)}).ok,false);
  const invalid=answers.slice();invalid[4]=5;
  assert.equal(scl90Fa.validate({consent:true,answers:invalid}).ok,false);
  const decimal=answers.slice();decimal[4]=1.5;
  assert.equal(scl90Fa.validate({consent:true,answers:decimal}).ok,false);
  assert.equal(scl90Fa.validate({consent:false,answers}).ok,false);
});

test("آزمون SCL-90-R در Registry ثبت شده و پرامپت آن محدودیت تشخیصی را رعایت می‌کند",()=>{
  assert.equal(ASSESSMENTS["scl-90-r-fa"],scl90Fa);
  const result=scl90Fa.validate({consent:true,answers});
  const {system,prompt}=scl90Fa.buildPrompt(result.data);
  assert.equal(prompt.itemResponses.length,90);
  assert.match(system,/تشخیص بیماری یا اختلال نمی‌دهد/);
  assert.match(system,/فوریت خطر یا ایمنی فعلی را از آزمون حدس نزن/);
  assert.match(system,/هیچ عدد، درصد، کد انگلیسی/);
});
