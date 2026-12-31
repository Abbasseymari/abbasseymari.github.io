#!/usr/bin/env node
import { webcrypto } from "node:crypto";

const password = process.env.ADMIN_PASSWORD || "";
if (password.length < 14 || password.length > 256) {
  console.error("ابتدا متغیر محیطی ADMIN_PASSWORD را با یک رمز قوی حداقل ۱۴ نویسه‌ای تنظیم کنید.");
  process.exit(1);
}
const encode = bytes => Buffer.from(bytes).toString("base64");
const salt = webcrypto.getRandomValues(new Uint8Array(16));
const key = webcrypto.getRandomValues(new Uint8Array(32));
const material = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" }, material, 256);
console.log("\nمقادیر زیر را فقط به‌عنوان Cloudflare Worker Secrets ثبت کنید؛ آن‌ها را در GitHub یا فایل پروژه قرار ندهید.\n");
console.log("ADMIN_PASSWORD_SALT=" + encode(salt));
console.log("ADMIN_PASSWORD_HASH=" + encode(new Uint8Array(bits)));
console.log("DATA_ENCRYPTION_KEY=" + encode(key));
console.log("\nپس از ثبت موفق، متغیر محیطی ADMIN_PASSWORD را از ترمینال پاک کنید. کلید رمزنگاری را در محل امن و آفلاین پشتیبان‌گیری کنید؛ گم‌شدن آن به معنی غیرقابل‌خواندن‌شدن داده‌های رمزنگاری‌شده است.\n");
