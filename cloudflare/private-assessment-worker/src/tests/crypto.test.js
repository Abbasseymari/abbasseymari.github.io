import test from "node:test";
import assert from "node:assert/strict";
import { randomToken, sha256, encryptJson, decryptJson } from "../crypto.js";

const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const env = { DATA_ENCRYPTION_KEY: key };

test("random tokens have sufficient encoded length and are unique", () => {
  const a = randomToken(32), b = randomToken(32);
  assert.ok(a.length >= 42);
  assert.notEqual(a, b);
});
test("SHA-256 produces stable token hashes", async () => {
  assert.equal(await sha256("sample"), await sha256("sample"));
  assert.notEqual(await sha256("sample"), await sha256("other"));
});
test("AES-GCM encryption round-trips JSON", async () => {
  const value = { name: "مراجع آزمایشی", answers: [1, 2, 3] };
  const encrypted = await encryptJson(value, env);
  assert.notEqual(encrypted, JSON.stringify(value));
  assert.deepEqual(await decryptJson(encrypted, env), value);
});
