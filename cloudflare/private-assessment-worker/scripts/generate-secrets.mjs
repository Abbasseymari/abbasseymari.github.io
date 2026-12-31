#!/usr/bin/env node
import { webcrypto } from "node:crypto";

// Cloudflare Workers currently rejects PBKDF2 iteration counts above 100,000.
const ADMIN_PASSWORD_ITERATIONS = 100000;
const password = process.env.ADMIN_PASSWORD || "";
if (password.length < 14 || password.length > 256) {
  console.error("ابتدا متغیر محیطی ADMIN_PASSWORD را با یک رمز قوی حداقل ۱۴ نویسه‌ای تنظیم کنید.");
  process.exit(1);
}
const encode = bytes => Buffer.from(bytes).toString("base64");
const salt = webcrypto.getRandomValues(new Uint8Array(16));
const material = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: ADMIN_PASSWORD_ITERATIONS, hash: "SHA-256" }, material, 256);
console.log("\nمقادیر زیر را فقط به‌عنوان Cloudflare Worker Secrets ثبت کنید؛ آن‌ها را در GitHub یا فایل پروژه قرار ندهید.\n");
console.log("ADMIN_PASSWORD_SALT=" + encode(salt));
console.log("ADMIN_PASSWORD_HASH=" + encode(new Uint8Array(bits)));
console.log("\nفقط همین دو Secret مربوط به رمز مدیر را جایگزین کنید. مقدار DATA_ENCRYPTION_KEY فعلی را تغییر ندهید؛ تغییر آن می‌تواند داده‌های رمزنگاری‌شده قبلی را غیرقابل‌بازیابی کند.\n");
