import { readdir, readFile, access } from "node:fs/promises";
import path from "node:path";
const root = process.cwd(), htmlFiles = [], errors = [], warnings = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", ".github"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile() && entry.name.endsWith(".html")) htmlFiles.push(full);
  }
}
async function exists(file) { try { await access(file); return true; } catch { return false; } }
function localPath(fromFile, raw) {
  if (!raw || raw.startsWith("#") || /^(?:[a-z]+:|\/\/|data:|blob:|javascript:)/i.test(raw)) return null;
  const clean = decodeURIComponent(raw.split(/[?#]/, 1)[0]);
  if (!clean) return fromFile;
  const target = clean.startsWith("/") ? path.join(root, clean.slice(1)) : path.resolve(path.dirname(fromFile), clean);
  return target.endsWith(path.sep) || !path.extname(target) ? path.join(target, "index.html") : target;
}
await walk(root);
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8"), rel = path.relative(root, file);
  if (!/<html\b[^>]*\blang=["']fa["'][^>]*\bdir=["']rtl["']|<html\b[^>]*\bdir=["']rtl["'][^>]*\blang=["']fa["']/i.test(html)) errors.push(rel + ": زبان فارسی یا جهت RTL تعریف نشده است.");
  if (!/<meta\b[^>]*name=["']viewport["']/i.test(html)) errors.push(rel + ": متاتگ viewport وجود ندارد.");
  if (!/<title>\s*[^<]+\s*<\/title>/i.test(html)) errors.push(rel + ": عنوان صفحه وجود ندارد.");
  if (!/<main\b/i.test(html)) warnings.push(rel + ": landmark اصلی main پیدا نشد.");
  if (!html.includes("/assets/css/design-system.css")) errors.push(rel + ": فایل سیستم طراحی مشترک بارگذاری نشده است.");
  if (!html.includes("/assets/js/site-ui.js")) errors.push(rel + ": ابزارهای مشترک رابط کاربری بارگذاری نشده‌اند.");
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]), seen = new Set();
  for (const id of ids) { if (seen.has(id)) warnings.push(rel + ": شناسه تکراری #" + id); seen.add(id); }
  for (const match of html.matchAll(/\b(?:href|src|poster)=["']([^"']+)["']/gi)) {
    const target = localPath(file, match[1]);
    if (target && !await exists(target)) errors.push(rel + ": مسیر محلی پیدا نشد: " + match[1]);
  }
  for (const match of html.matchAll(/<img\b([^>]*?)>/gi)) {
    if (!/\balt=["'][^"']*["']/i.test(match[1])) warnings.push(rel + ": یک تصویر بدون ویژگی alt وجود دارد.");
  }
  for (const match of html.matchAll(/<a\b([^>]*target=["']_blank["'][^>]*)>/gi)) {
    if (!/\brel=["'][^"']*\bnoopener\b/i.test(match[1])) warnings.push(rel + ": پیوند target=_blank فاقد rel=noopener است.");
  }
}
console.log("HTML pages checked: " + htmlFiles.length);
console.log("Warnings: " + warnings.length);
for (const warning of warnings) console.log("WARN " + warning);
if (errors.length) {
  console.error("Errors: " + errors.length);
  for (const error of errors) console.error("ERROR " + error);
  process.exitCode = 1;
} else console.log("Required document, shared asset, and local path checks passed.");
