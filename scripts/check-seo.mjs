import { readdir, readFile, access } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const SITE_ORIGIN = "https://seymari.ir";
const htmlFiles = [];
const errors = [];
const warnings = [];
const pages = new Map();

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", ".github"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) htmlFiles.push(full);
  }
}

function attributes(source) {
  const result = {};
  for (const match of source.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return result;
}

function allTags(html, name) {
  return [...html.matchAll(new RegExp("<" + name + "\\b([^>]*)>", "gi"))].map(match => attributes(match[1]));
}

function textContent(value) {
  return value
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function pageRoute(file) {
  const relative = path.relative(ROOT, file).split(path.sep).join("/");
  if (relative === "index.html") return "/";
  if (relative.endsWith("/index.html")) return "/" + relative.slice(0, -"index.html".length);
  return "/" + relative;
}

function visibleHeadings(html) {
  const headings = [];
  const stack = [];
  const tokens = /<\/?([a-z][\w:-]*)\b([^>]*)>/gi;
  for (const match of html.matchAll(tokens)) {
    const closing = match[0].startsWith("</");
    const tag = match[1].toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        const item = stack.pop();
        if (item.tag === tag) break;
      }
      continue;
    }
    const attrs = attributes(match[2]);
    const hiddenHere =
      Object.hasOwn(attrs, "hidden") ||
      attrs["aria-hidden"]?.toLowerCase() === "true" ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style || "");
    const hidden = hiddenHere || stack.some(item => item.hidden);
    if (/^h[1-6]$/.test(tag) && !hidden) {
      const end = html.indexOf("</" + tag, match.index + match[0].length);
      if (end >= 0) headings.push({ level: Number(tag[1]), text: textContent(html.slice(match.index + match[0].length, end)) });
    }
    if (!VOID_TAGS.has(tag) && !match[0].endsWith("/>")) stack.push({ tag, hidden });
  }
  return headings;
}

function normalized(value) {
  return textContent(value).normalize("NFKC").toLocaleLowerCase("fa").replace(/\s+/g, " ").trim();
}

function isNoindex(robots) {
  return /(?:^|[\s,])noindex(?:$|[\s,])/i.test(robots || "");
}

function expectedCanonical(route) {
  return new URL(route, SITE_ORIGIN + "/").href;
}

function resolvePageLink(raw, sourceRoute) {
  if (!raw || /^(?:#|mailto:|tel:|javascript:|data:|blob:|sms:)/i.test(raw) || raw.startsWith("//")) return null;
  let url;
  try { url = new URL(raw, SITE_ORIGIN + sourceRoute); } catch { return null; }
  if (url.origin !== SITE_ORIGIN || url.search && !url.pathname) return null;
  const pathname = decodeURIComponent(url.pathname);
  if (path.extname(pathname) && !pathname.toLowerCase().endsWith(".html")) return null;
  let route = pathname;
  if (!route.startsWith("/")) route = "/" + route;
  if (route.endsWith("/index.html")) route = route.slice(0, -"index.html".length);
  else if (route.endsWith(".html")) route = route;
  else if (!route.endsWith("/")) route += "/";
  return route;
}

function schemaObjects(value, result = []) {
  if (Array.isArray(value)) {
    for (const item of value) schemaObjects(item, result);
  } else if (value && typeof value === "object") {
    if (value["@type"]) result.push(value);
    for (const [key, child] of Object.entries(value)) {
      if (key !== "@context") schemaObjects(child, result);
    }
  }
  return result;
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

await walk(ROOT);
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const relative = path.relative(ROOT, file).split(path.sep).join("/");
  const route = pageRoute(file);
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? textContent(titleMatch[1]) : "";
  const metas = allTags(html, "meta");
  const links = allTags(html, "link");
  const description = metas.find(item => item.name?.toLowerCase() === "description")?.content?.trim() || "";
  const robots = metas.find(item => item.name?.toLowerCase() === "robots")?.content || "";
  const canonical = links.find(item => (item.rel || "").toLowerCase().split(/\s+/).includes("canonical"))?.href || "";
  const headings = visibleHeadings(html);
  const indexable = !isNoindex(robots) && route !== "/404.html";

  pages.set(route, { file, relative, html, title, description, robots, canonical, headings, indexable });

  if (!title) errors.push(relative + ": عنوان صفحه وجود ندارد.");
  if (indexable) {
    if (!description) errors.push(relative + ": صفحه قابل ایندکس توضیحات متا ندارد.");
    else if (description.length < 50 || description.length > 170) warnings.push(relative + ": طول توضیحات متا خارج از بازه پیشنهادی ۵۰ تا ۱۷۰ نویسه است (" + description.length + ").");
    if (!canonical) errors.push(relative + ": صفحه قابل ایندکس canonical ندارد.");
    else {
      let canonicalUrl;
      try { canonicalUrl = new URL(canonical); } catch {}
      if (!canonicalUrl || canonicalUrl.href !== expectedCanonical(route)) {
        errors.push(relative + ": canonical باید دقیقاً " + expectedCanonical(route) + " باشد؛ مقدار فعلی: " + canonical);
      }
    }
    const h1Count = headings.filter(item => item.level === 1).length;
    if (h1Count !== 1) errors.push(relative + ": باید دقیقاً یک H1 قابل‌مشاهده داشته باشد؛ تعداد فعلی: " + h1Count);
    let previous = 0;
    for (const heading of headings) {
      if (previous && heading.level > previous + 1) {
        warnings.push(relative + ": ترتیب تیترها از H" + previous + " به H" + heading.level + " می‌پرد.");
      }
      previous = heading.level;
    }
  }

  const jsonLdBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => attributes(match[1]).type?.toLowerCase() === "application/ld+json");
  for (let i = 0; i < jsonLdBlocks.length; i++) {
    let parsed;
    try {
      parsed = JSON.parse(jsonLdBlocks[i][2].trim());
    } catch (error) {
      errors.push(relative + ": بلوک JSON-LD شماره " + (i + 1) + " JSON معتبر نیست (" + error.message + ").");
      continue;
    }
    const attrs = schemaObjects(parsed);
    if (!attrs.length) errors.push(relative + ": JSON-LD فاقد @type معتبر است.");
    for (const item of attrs) {
      const context = parsed["@context"] || item["@context"];
      if (typeof context === "string" && !context.includes("schema.org")) {
        errors.push(relative + ": نشانی @context در JSON-LD به schema.org اشاره نمی‌کند.");
      }
      if ((item["@type"] === "Article" || item["@type"] === "BlogPosting") && item.headline && headings.find(h => h.level === 1)?.text) {
        if (normalized(item.headline) !== normalized(headings.find(h => h.level === 1).text)) {
          errors.push(relative + ": headline در داده ساختاریافته با H1 صفحه مطابقت ندارد.");
        }
      }
      if (item.url && item["@type"] === "WebPage" && canonical && item.url !== canonical) {
        errors.push(relative + ": نشانی url در WebPage با canonical صفحه یکسان نیست.");
      }
      if (item.mainEntityOfPage?.["@id"] && canonical && item.mainEntityOfPage["@id"] !== canonical) {
        errors.push(relative + ": mainEntityOfPage در JSON-LD با canonical صفحه یکسان نیست.");
      }
    }
  }
  if (indexable && !jsonLdBlocks.length) warnings.push(relative + ": صفحه قابل ایندکس فاقد JSON-LD است؛ در صورت نیاز به داده ساختاریافته، نوع مناسب آن را اضافه کنید.");
}

const titleOwners = new Map();
for (const page of pages.values()) {
  if (!page.indexable || !page.title) continue;
  const key = normalized(page.title);
  if (titleOwners.has(key)) errors.push("عنوان تکراری بین " + titleOwners.get(key) + " و " + page.relative + ": " + page.title);
  else titleOwners.set(key, page.relative);
}

const sitemapFile = path.join(ROOT, "sitemap.xml");
const sitemapRoutes = new Set();
if (!await exists(sitemapFile)) {
  errors.push("فایل sitemap.xml وجود ندارد.");
} else {
  const sitemap = await readFile(sitemapFile, "utf8");
  for (const match of sitemap.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)) {
    let url;
    try { url = new URL(match[1].trim()); } catch {
      errors.push("نشانی نامعتبر در Sitemap: " + match[1]);
      continue;
    }
    if (url.origin !== SITE_ORIGIN) {
      errors.push("دامنه غیرمنتظره در Sitemap: " + url.href);
      continue;
    }
    const route = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
    if (sitemapRoutes.has(route)) errors.push("نشانی تکراری در Sitemap: " + route);
    sitemapRoutes.add(route);
    const page = pages.get(route);
    if (!page) errors.push("Sitemap به صفحه HTML موجود اشاره نمی‌کند: " + route);
    else if (!page.indexable) errors.push("صفحه noindex در Sitemap قرار گرفته است: " + route);
    else if (page.canonical !== url.href) errors.push("نشانی Sitemap با canonical صفحه هماهنگ نیست: " + route);
  }
  for (const [route, page] of pages) {
    if (page.indexable && !sitemapRoutes.has(route)) errors.push("صفحه قابل ایندکس در Sitemap نیست: " + route);
  }
}

const incoming = new Map([...pages].filter(([, page]) => page.indexable).map(([route]) => [route, 0]));
for (const [sourceRoute, page] of pages) {
  if (!page.indexable) continue;
  for (const match of page.html.matchAll(/<a\b([^>]*)>/gi)) {
    const href = attributes(match[1]).href;
    const targetRoute = resolvePageLink(href, sourceRoute);
    if (!targetRoute) continue;
    if (!pages.has(targetRoute)) {
      errors.push(page.relative + ": لینک داخلی به صفحه HTML ناموجود: " + href);
      continue;
    }
    const target = pages.get(targetRoute);
    if (target.indexable) incoming.set(targetRoute, (incoming.get(targetRoute) || 0) + 1);
  }
}
for (const [route, count] of incoming) {
  if (route !== "/" && count === 0) warnings.push(pages.get(route).relative + ": صفحه قابل ایندکس هیچ لینک داخلی ورودی از صفحات قابل ایندکس ندارد (صفحه یتیم).");
}

console.log("HTML pages scanned: " + htmlFiles.length);
console.log("Indexable pages: " + [...pages.values()].filter(page => page.indexable).length);
console.log("Sitemap URLs: " + sitemapRoutes.size);
console.log("Warnings: " + warnings.length);
for (const warning of warnings) console.log("WARN " + warning);
if (errors.length) {
  console.error("SEO errors: " + errors.length);
  for (const error of errors) console.error("ERROR " + error);
  process.exitCode = 1;
} else {
  console.log("SEO metadata, canonical, headings, sitemap, internal links, and JSON-LD checks passed.");
}
