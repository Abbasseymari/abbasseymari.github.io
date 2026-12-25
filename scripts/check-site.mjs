import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
const root=process.cwd(),htmlFiles=[];
async function walk(dir){for(const entry of await readdir(dir,{withFileTypes:true})){if([".git","node_modules",".github"].includes(entry.name))continue;const full=path.join(dir,entry.name);if(entry.isDirectory())await walk(full);else if(entry.isFile()&&entry.name.endsWith(".html"))htmlFiles.push(full);}}
await walk(root);
const errors=[],warnings=[];
for(const file of htmlFiles){const html=await readFile(file,"utf8"),rel=path.relative(root,file);
if(!/<html\b[^>]*\blang=["']fa["'][^>]*\bdir=["']rtl["']|<html\b[^>]*\bdir=["']rtl["'][^>]*\blang=["']fa["']/i.test(html))errors.push(`${rel}: زبان فارسی یا جهت RTL تعریف نشده است.`);
if(!/<meta\b[^>]*name=["']viewport["']/i.test(html))errors.push(`${rel}: متاتگ viewport وجود ندارد.`);
if(!/<title>\s*[^<]+\s*<\/title>/i.test(html))errors.push(`${rel}: عنوان صفحه وجود ندارد.`);
const ids=[...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m=>m[1]),seen=new Set();for(const id of ids){if(seen.has(id))warnings.push(`${rel}: شناسه تکراری #${id}`);seen.add(id);}
if(!html.includes("/assets/css/design-system.css"))errors.push(`${rel}: فایل سیستم طراحی مشترک بارگذاری نشده است.`);
if(!html.includes("/assets/js/site-ui.js"))errors.push(`${rel}: ابزارهای مشترک رابط کاربری بارگذاری نشده‌اند.`);
}
console.log(`HTML pages checked: ${htmlFiles.length}`);if(warnings.length){console.log(`Warnings: ${warnings.length}`);for(const w of warnings)console.log(`WARN ${w}`);}
if(errors.length){console.error(`Errors: ${errors.length}`);for(const e of errors)console.error(`ERROR ${e}`);process.exitCode=1;}else console.log("Required document checks passed.");
