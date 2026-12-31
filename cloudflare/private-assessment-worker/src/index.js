import { verifyAdminPassword, randomToken, sha256, encryptJson, decryptJson } from "./crypto.js";
import { json, fail, nowSeconds, id, corsHeaders, readJson, setCookie, clearCookie, createSession, requireAdmin, checkRateLimit } from "./http.js";
import { getAssessment, listAssessments } from "./assessments/catalog.js";

const ADMIN_ORIGIN = "https://seymari.ir";
const CLIENT_ORIGIN = "https://seymari.ir";
const COOKIE = "__Host-seymari_admin";
const LINK_BASE = "https://seymari.ir/private/assessment/#";

function validOrigin(origin) {
  return origin === ADMIN_ORIGIN || origin === CLIENT_ORIGIN;
}
function withCors(response, origin) {
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders(origin)).forEach(([key, value]) => headers.set(key, value));
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  return new Response(response.body, { status: response.status, headers });
}
async function audit(env, action, subjectType = null, subjectId = null, metadata = {}) {
  await env.DB.prepare("INSERT INTO audit_logs (id, action, subject_type, subject_id, created_at, metadata_json) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id(), action, subjectType, subjectId, nowSeconds(), JSON.stringify(metadata)).run();
}
async function body(request, max = 20000) {
  try { return await readJson(request, max); } catch { throw new Error("درخواست معتبر نیست یا حجم آن بیش از حد مجاز است."); }
}
async function adminRoute(request, env, url) {
  const path = url.pathname, method = request.method;
  if (path === "/api/admin/login" && method === "POST") {
    if (!await checkRateLimit(request, env, "login")) return fail("تعداد تلاش‌ها بیش از حد مجاز است. بعداً دوباره تلاش کنید.", 429);
    const data = await body(request, 3000);
    if (typeof data.password !== "string" || data.password.length < 1 || data.password.length > 256) return fail("اطلاعات ورود معتبر نیست.", 400);
    let ok = false;
    try { ok = await verifyAdminPassword(data.password, env); } catch { return fail("احراز هویت هنوز در Cloudflare پیکربندی نشده است.", 503); }
    if (!ok) return fail("رمز عبور صحیح نیست.", 401);
    const session = await createSession(env);
    await audit(env, "admin.login");
    return json({ ok: true }, 200, { "Set-Cookie": setCookie(session.token, session.ttl) });
  }
  if (path === "/api/admin/logout" && method === "POST") {
    const session = await requireAdmin(request, env);
    if (session) await env.DB.prepare("UPDATE admin_sessions SET revoked_at = ? WHERE id = ?").bind(nowSeconds(), session.sessionId).run();
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  }
  const session = await requireAdmin(request, env);
  if (!session) return fail("برای ادامه وارد پنل شوید.", 401);

  if (path === "/api/admin/me" && method === "GET") return json({ authenticated: true });
  if (path === "/api/admin/assessments" && method === "GET") return json({ assessments: listAssessments() });

  if (path === "/api/admin/clients" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id, name_ciphertext, created_at FROM clients WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 300").all();
    const clients = await Promise.all(rows.results.map(async row => ({ id: row.id, name: (await decryptJson(row.name_ciphertext, env)).name, createdAt: row.created_at })));
    return json({ clients });
  }
  if (path === "/api/admin/clients" && method === "POST") {
    const data = await body(request, 5000);
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (name.length < 3 || name.length > 120) return fail("نام و نام خانوادگی باید بین ۳ تا ۱۲۰ نویسه باشد.");
    const clientId = id(), now = nowSeconds(), encrypted = await encryptJson({ name }, env);
    await env.DB.prepare("INSERT INTO clients (id, name_ciphertext, created_at, updated_at) VALUES (?, ?, ?, ?)")
      .bind(clientId, encrypted, now, now).run();
    await audit(env, "client.created", "client", clientId);
    return json({ client: { id: clientId, name, createdAt: now } }, 201);
  }
  if (path === "/api/admin/links" && method === "GET") {
    const rows = await env.DB.prepare(`SELECT l.id,l.client_id,l.status,l.created_at,l.expires_at,l.started_at,l.completed_at,
      c.name_ciphertext,a.assessment_id,a.version,a.title
      FROM assessment_links l JOIN clients c ON c.id=l.client_id
      JOIN assessment_versions a ON a.id=l.assessment_version_id
      ORDER BY l.created_at DESC LIMIT 500`).all();
    const links = await Promise.all(rows.results.map(async row => ({
      id: row.id, clientId: row.client_id, clientName: (await decryptJson(row.name_ciphertext, env)).name,
      status: row.status, createdAt: row.created_at, expiresAt: row.expires_at,
      startedAt: row.started_at, completedAt: row.completed_at,
      assessmentId: row.assessment_id, assessmentTitle: row.title, version: row.version
    })));
    return json({ links });
  }
  if (path === "/api/admin/links" && method === "POST") {
    const data = await body(request, 5000);
    const clientId = String(data.clientId || ""), assessmentId = String(data.assessmentId || "");
    const client = await env.DB.prepare("SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL").bind(clientId).first();
    if (!client) return fail("پرونده مراجع پیدا نشد.", 404);
    const assessment = getAssessment(assessmentId);
    if (!assessment) return fail("این آزمون هنوز برای اجرای خصوصی فعال نشده است.", 422);
    const ttl = Math.min(Math.max(Number(data.linkTtlSeconds || env.CLIENT_LINK_DEFAULT_TTL_SECONDS || 259200), 3600), 2592000);
    const attemptTtl = Math.min(Math.max(Number(data.attemptTtlSeconds || env.CLIENT_ATTEMPT_TTL_SECONDS || 3600), 900), 86400);
    const token = randomToken(32), tokenHash = await sha256(token), linkId = id(), now = nowSeconds();
    const versionId = assessment.id + ":" + assessment.version;
    await env.DB.prepare("INSERT OR IGNORE INTO assessment_versions (id, assessment_id, version, title, enabled, config_json, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)")
      .bind(versionId, assessment.id, assessment.version, assessment.title, JSON.stringify({ itemCount: assessment.items.length }), now).run();
    await env.DB.prepare("INSERT INTO assessment_links (id,client_id,assessment_version_id,token_hash,status,created_at,expires_at,attempt_ttl_seconds) VALUES (?,?,?,?,?,?,?,?)")
      .bind(linkId, clientId, versionId, tokenHash, "active", now, now + ttl, attemptTtl).run();
    await audit(env, "link.created", "link", linkId, { assessmentId });
    return json({ link: LINK_BASE + token, id: linkId, expiresAt: now + ttl }, 201);
  }
  const revokeMatch = path.match(/^\/api\/admin\/links\/([0-9a-f-]+)\/revoke$/);
  if (revokeMatch && method === "POST") {
    const result = await env.DB.prepare("UPDATE assessment_links SET status='revoked', revoked_at=? WHERE id=? AND status IN ('active','started')")
      .bind(nowSeconds(), revokeMatch[1]).run();
    if (!result.meta.changes) return fail("لینک فعال پیدا نشد.", 404);
    await audit(env, "link.revoked", "link", revokeMatch[1]);
    return json({ ok: true });
  }
  const resultMatch = path.match(/^\/api\/admin\/results\/([0-9a-f-]+)$/);
  if (resultMatch && method === "GET") {
    const row = await env.DB.prepare(`SELECT r.id,r.scoring_version,r.result_ciphertext,r.created_at,
      a.id AS attempt_id, a.link_id, c.name_ciphertext, av.title, av.assessment_id
      FROM results r JOIN attempts a ON a.id=r.attempt_id
      JOIN assessment_links l ON l.id=a.link_id JOIN clients c ON c.id=l.client_id
      JOIN assessment_versions av ON av.id=l.assessment_version_id WHERE r.id=?`).bind(resultMatch[1]).first();
    if (!row) return fail("نتیجه پیدا نشد.", 404);
    const result = await decryptJson(row.result_ciphertext, env);
    return json({ result: { id: row.id, clientName: (await decryptJson(row.name_ciphertext, env)).name, assessmentTitle: row.title, assessmentId: row.assessment_id, scoringVersion: row.scoring_version, createdAt: row.created_at, ...result } });
  }
  return fail("مسیر موردنظر پیدا نشد.", 404);
}
async function publicRoute(request, env, url) {
  if (url.pathname !== "/api/public/resolve" || request.method !== "POST") return fail("مسیر موردنظر پیدا نشد.", 404);
  const data = await body(request, 5000);
  const token = typeof data.token === "string" ? data.token : "";
  if (token.length < 40 || token.length > 100) return fail("پیوند معتبر نیست.", 404);
  const tokenHash = await sha256(token), now = nowSeconds();
  const row = await env.DB.prepare(`SELECT l.id,l.status,l.expires_at,l.attempt_ttl_seconds,l.started_at,l.completed_at,
    a.id AS assessment_version_id,a.assessment_id,a.version,a.title,a.config_json
    FROM assessment_links l JOIN assessment_versions a ON a.id=l.assessment_version_id WHERE l.token_hash=?`).bind(tokenHash).first();
  if (!row || row.status === "revoked" || row.status === "completed" || row.status === "expired" || row.expires_at <= now) return fail("این پیوند منقضی شده یا دیگر قابل استفاده نیست.", 410);
  const assessment = getAssessment(row.assessment_id, row.version);
  if (!assessment) return fail("این آزمون موقتاً در دسترس نیست.", 503);
  return json({ assessment: { id: assessment.id, title: assessment.title, description: assessment.description, itemCount: assessment.items.length, instructions: assessment.instructions }, state: row.status });
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!validOrigin(origin)) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (!env.DB) return withCors(fail("پایگاه داده پیکربندی نشده است.", 503), origin);
    const url = new URL(request.url);
    try {
      const response = url.pathname.startsWith("/api/admin/")
        ? await adminRoute(request, env, url)
        : url.pathname.startsWith("/api/public/")
          ? await publicRoute(request, env, url)
          : fail("مسیر موردنظر پیدا نشد.", 404);
      return withCors(response, origin);
    } catch (error) {
      const message = error?.message === "ADMIN_AUTH_NOT_CONFIGURED" || error?.message === "DATA_ENCRYPTION_KEY_NOT_CONFIGURED"
        ? "تنظیمات امنیتی Worker کامل نیست."
        : "در پردازش درخواست خطایی رخ داد.";
      return withCors(fail(message, 500), origin);
    }
  }
};
