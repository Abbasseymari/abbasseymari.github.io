import test from "node:test";
import assert from "node:assert/strict";
import { randomToken, sha256, encryptJson, decryptJson, classifyAdminCryptoError } from "../crypto.js";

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

test("admin password verification accepts only the configured password", async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode("a-long-test-password"), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, material, 256);
  const encode = bytes => btoa(String.fromCharCode(...bytes));
  const configured = { ADMIN_PASSWORD_SALT: encode(salt), ADMIN_PASSWORD_HASH: encode(new Uint8Array(bits)) };
  const { verifyAdminPassword } = await import("../crypto.js");
  assert.equal(await verifyAdminPassword("a-long-test-password", configured), true);
  assert.equal(await verifyAdminPassword("a-different-password", configured), false);
});

test("AES-GCM rejects modified ciphertext", async () => {
  const encrypted = await encryptJson({ value: "private" }, env);
  const envelope = JSON.parse(encrypted);
  const bytes = Uint8Array.from(atob(envelope.data), char => char.charCodeAt(0));
  bytes[0] ^= 1;
  envelope.data = btoa(String.fromCharCode(...bytes));
  await assert.rejects(() => decryptJson(JSON.stringify(envelope), env));
});

test("admin password verification reports missing secrets without exposing values", async () => {
  const { verifyAdminPassword } = await import("../crypto.js");
  await assert.rejects(() => verifyAdminPassword("sample-password", {}), { message: "ADMIN_AUTH_SALT_MISSING" });
  await assert.rejects(() => verifyAdminPassword("sample-password", { ADMIN_PASSWORD_SALT: btoa(String.fromCharCode(...new Uint8Array(16))) }), { message: "ADMIN_AUTH_HASH_MISSING" });
});

test("admin password verification identifies malformed salt and hash configuration", async () => {
  const { verifyAdminPassword } = await import("../crypto.js");
  const validHash = btoa(String.fromCharCode(...new Uint8Array(32)));
  await assert.rejects(
    () => verifyAdminPassword("sample-password", { ADMIN_PASSWORD_SALT: "not-base64!", ADMIN_PASSWORD_HASH: validHash }),
    { message: "ADMIN_AUTH_SALT_INVALID_BASE64" }
  );
  await assert.rejects(
    () => verifyAdminPassword("sample-password", { ADMIN_PASSWORD_SALT: btoa(String.fromCharCode(...new Uint8Array(16))), ADMIN_PASSWORD_HASH: btoa("short") }),
    { message: "ADMIN_AUTH_HASH_INVALID_LENGTH_OR_ENCODING" }
  );
});


test("admin crypto diagnostics expose only a safe WebCrypto error class", () => {
  assert.equal(classifyAdminCryptoError({ name: "NotSupportedError", message: "contains sensitive detail" }), "ADMIN_AUTH_CRYPTO_FAILED_NOT_SUPPORTED");
  assert.equal(classifyAdminCryptoError({ name: "OperationError" }), "ADMIN_AUTH_CRYPTO_FAILED_OPERATION");
  assert.equal(classifyAdminCryptoError({ name: "UnexpectedSecretBearingName", message: "must not escape" }), "ADMIN_AUTH_CRYPTO_FAILED_UNCLASSIFIED");
});
