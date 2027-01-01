import test from "node:test";
import assert from "node:assert/strict";
import { validOrigin } from "../index.js";

test("private assessment API accepts both canonical website origins", () => {
  assert.equal(validOrigin("https://seymari.ir"), true);
  assert.equal(validOrigin("https://www.seymari.ir"), true);
});

test("private assessment API rejects untrusted origins", () => {
  assert.equal(validOrigin("http://seymari.ir"), false);
  assert.equal(validOrigin("https://seymari.ir.evil.example"), false);
  assert.equal(validOrigin("https://example.com"), false);
  assert.equal(validOrigin(""), false);
});
