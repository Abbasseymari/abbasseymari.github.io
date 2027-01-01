import { verifyAdminPassword, randomToken, sha256, encryptJson, decryptJson } from "./crypto.js";
import { json, fail, nowSeconds, id, corsHeaders, readJson, setCookie, clearCookie, setClientCookie, clearClientCookie, getCookie, createSession, requireAdmin, checkRateLimit } from "./http.js";
import { getAssessment, listAssessments } from "./assessments/catalog.js";

const ALLOWED_ORIGINS = new Set([
  "https://seymari.ir",
  "https://www.seymari.ir"
]);
const COOKIE = "__Host-seymari_admin";
const LINK_BASE = "https://seymari.ir/private/assessment/#";
const BANK_CACHE = new Map();
const BANK_FILES = Object.freeze({
  "bdi-ii-fa": { "1.0": "banks/bdi-ii-fa/1.0.json" },
  "bai-21-fa": { "1.0": "banks/bai-21-fa/1.0.json" }
});
const BANK_CACHE_TTL_MS = 5 * 60 * 1000;

function decodeBase64Utf8(value) {
  const binary = atob(String(value || "").replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function classifyGitHubFailure(status, headers, responseBody = "") {
  const text = String(responseBody || "").toLowerCase();
  const remaining = headers?.get?.("X-RateLimit-Remaining");
  const retryAfter = headers?.get?.("Retry-After");
  if (status === 401) return "ASSESSMENT_BANK_GITHUB_TOKEN_INVALID";
  if (status === 403 && (remaining === "0" || retryAfter || /rate limit|secondary rate limit|abuse detection/.test(text))) {
    return "ASSESSMENT_BANK_GITHUB_RATE_LIMITED";
  }
  if (status === 403 && /saml|single sign-on|sso authorization/.test(text)) {
    return "ASSESSMENT_BANK_GITHUB_SSO_REQUIRED";
  }
  if (status === 403) return "ASSESSMENT_BANK_GITHUB_PERMISSION_DENIED";
  if (status === 404) return "ASSESSMENT_BANK_GITHUB_RESOURCE_NOT_FOUND";
  return "ASSESSMENT_BANK_UPSTREAM_UNAVAILABLE";
}

async function loadAssessmentBank(env, assessmentId, version, expectedSha = null) {
  const module = getAssessment(assessmentId, version);
  const path = BANK_FILES[assessmentId]?.[version];
  if (!module || !path) return null;
  const token = env.ASSESSMENT_BANK_GITHUB_TOKEN;
  if (!token) throw new Error("ASSESSMENT_BANK_TOKEN_NOT_CONFIGURED");
  const repo = env.ASSESSMENT_BANK_REPO || "Abbasseymari/seymari-assessment-bank";
  const cacheKey = expectedSha || (assessmentId + ":" + version);
  const cached = BANK_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const endpoint = expectedSha
    ? `https://api.github.com/repos/${repo}/git/blobs/${encodeURIComponent(expectedSha)}`
    : `https://api.github.com/repos/${repo}/contents/${path}?ref=main`;
  let response;
  try {
    response = await fetch(endpoint, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      signal: AbortSignal.timeout(12000)
    });
  } catch (error) {
    console.error("ASSESSMENT_BANK_NETWORK_ERROR", error?.name || "UNKNOWN");
    throw new Error("ASSESSMENT_BANK_UPSTREAM_UNAVAILABLE");
  }
  if (!response.ok) {
    let diagnosticBody = "";
    try { diagnosticBody = await response.text(); } catch {}
    const code = classifyGitHubFailure(response.status, response.headers, diagnosticBody);
    // Log only bounded, non-secret diagnostics. Never log token, full response body or client data.
    console.error("ASSESSMENT_BANK_GITHUB_FAILURE", {
      status: response.status,
      code,
      requestId: response.headers.get("X-GitHub-Request-Id") || "unavailable",
      rateLimitRemaining: response.headers.get("X-RateLimit-Remaining") || "unavailable",
      rateLimitReset: response.headers.get("X-RateLimit-Reset") || "unavailable",
      retryAfter: response.headers.get("Retry-After") || "unavailable"
    });
    throw new Error(code);
  }
  const payload = await response.json();
  if (payload.encoding !== "base64" || typeof payload.content !== "string") {
    throw new Error("ASSESSMENT_BANK_FORMAT_INVALID");
  }
  const bank = JSON.parse(decodeBase64Utf8(payload.content));
  const sha = payload.sha;
  if (expectedSha && sha !== expectedSha) throw new Error("ASSESSMENT_BANK_VERSION_MISMATCH");
  if (bank.assessmentId !== assessmentId || bank.version !== version ||
      !Array.isArray(bank.items) || bank.itemCount !== bank.items.length ||
      module.validateDefinition(bank.items, {}) !== true) {
    throw new Error("ASSESSMENT_BANK_VALIDATION_FAILED");
  }
  const value = { bank, sha, path };
  BANK_CACHE.set(cacheKey, { value, expiresAt: Date.now() + BANK_CACHE_TTL_MS });
  return value;
}


export function validOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin);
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
async function githubProbe(env, path) {
  const token = env.ASSESSMENT_BANK_GITHUB_TOKEN;
  if (!token) return { ok: false, status: 0, code: "ASSESSMENT_BANK_TOKEN_NOT_CONFIGURED" };
  let response;
  try {
    response = await fetch("https://api.github.com" + path, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      signal: AbortSignal.timeout(10000)
    });
  } catch (error) {
    return { ok: false, status: 0, code: "ASSESSMENT_BANK_UPSTREAM_UNAVAILABLE", networkError: error?.name || "UNKNOWN" };
  }
  if (response.ok) {
    // Drain the body without retaining or logging repository content.
    try { await response.arrayBuffer(); } catch {}
    return {
      ok: true, status: response.status,
      requestId: response.headers.get("X-GitHub-Request-Id") || null,
      rateLimitRemaining: response.headers.get("X-RateLimit-Remaining") || null
    };
  }
  let message = "";
  try {
    const payload = await response.json();
    message = typeof payload.message === "string" ? payload.message : "";
  } catch {}
  return {
    ok: false, status: response.status,
    code: classifyGitHubFailure(response.status, response.headers, message),
    requestId: response.headers.get("X-GitHub-Request-Id") || null,
    rateLimitRemaining: response.headers.get("X-RateLimit-Remaining") || null,
    rateLimitReset: response.headers.get("X-RateLimit-Reset") || null,
    retryAfter: response.headers.get("Retry-After") || null,
    githubMessage: message.slice(0, 180)
  };
}

async function diagnoseAssessmentBank(env) {
  const repo = env.ASSESSMENT_BANK_REPO || "Abbasseymari/seymari-assessment-bank";
  const repository = await githubProbe(env, "/repos/" + repo);
  if (!repository.ok) return { ok: false, stage: "repository_access", repository, files: [] };
  const files = [];
  for (const [assessmentId, path] of Object.entries({
    "bdi-ii-fa": "banks/bdi-ii-fa/1.0.json",
    "bai-21-fa": "banks/bai-21-fa/1.0.json"
  })) {
    const result = await githubProbe(env, "/repos/" + repo + "/contents/" + path + "?ref=main");
    files.push({ assessmentId, path, ...result });
  }
  return { ok: files.every(file => file.ok), stage: "bank_files", repository, files };
}

async function adminRoute(request, env, url) {
  const path = url.pathname, method = request.method;
  if (path === "/api/admin/login" && method === "POST") {
    if (!await checkRateLimit(request, env, "login")) return fail("تعداد تلاش‌ها بیش از حد مجاز است. بعداً دوباره تلاش کنید.", 429);
    const data = await body(request, 3000);
    if (typeof data.password !== "string" || data.password.length < 1 || data.password.length > 256) return fail("اطلاعات ورود معتبر نیست.", 400);
    let ok = false;
    try {
      ok = await verifyAdminPassword(data.password, env);
    } catch (error) {
      // فقط کد خطای داخلی ثبت می‌شود؛ هیچ Secret یا مقدار محرمانه‌ای وارد Log نمی‌شود.
      const code = typeof error?.message === "string" && /^ADMIN_AUTH_[A-Z0-9_]+$/.test(error.message)
        ? error.message
        : "ADMIN_AUTH_UNEXPECTED_ERROR";
      console.error("ADMIN_AUTH_DIAGNOSTIC", code);
      return fail("تنظیمات احراز هویت در Cloudflare معتبر نیست. مدیر سامانه باید گزارش Worker را بررسی کند.", 503);
    }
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
  if (path === "/api/admin/bank-diagnostics" && method === "GET") {
    const diagnostic = await diagnoseAssessmentBank(env);
    await audit(env, "assessment_bank.diagnostic", "repository", env.ASSESSMENT_BANK_REPO || "Abbasseymari/seymari-assessment-bank", {
      ok: diagnostic.ok, stage: diagnostic.stage,
      repositoryStatus: diagnostic.repository?.status ?? null,
      fileStatuses: diagnostic.files.map(file => ({ assessmentId: file.assessmentId, status: file.status, code: file.code || null }))
    });
    return json({ diagnostic, checkedAt: nowSeconds() }, diagnostic.ok ? 200 : 503);
  }
  if (path === "/api/admin/assessments/import" && method === "POST") {
    return fail("بانک سؤال از مخزن خصوصی GitHub خوانده می‌شود و در D1 وارد نمی‌شود.", 410);
  }
  if (path === "/api/admin/assessments" && method === "GET") {
    // فهرست آزمون‌ها از کاتالوگ محلی خوانده می‌شود؛ نمایش پنل نباید به GitHub وابسته باشد.
    // سلامت بانک خصوصی فقط هنگام ساخت لینک بررسی می‌شود.
    const assessments = listAssessments().map(item => ({
      ...item,
      category: item.id === "bdi-ii-fa" ? "depression" : "anxiety"
    }));
    return json({ assessments, bankCheck: "deferred_until_link_creation" });
  }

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
  const clientDelete = path.match(/^\/api\/admin\/clients\/([0-9a-f-]+)\/delete$/);
  if (clientDelete && method === "POST") {
    const clientId = clientDelete[1], now = nowSeconds();
    const client = await env.DB.prepare("SELECT id FROM clients WHERE id=? AND deleted_at IS NULL").bind(clientId).first();
    if (!client) return fail("پرونده مراجع پیدا نشد.", 404);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM ai_reports WHERE result_id IN (SELECT id FROM results WHERE attempt_id IN (SELECT id FROM attempts WHERE link_id IN (SELECT id FROM assessment_links WHERE client_id=?)))").bind(clientId),
      env.DB.prepare("DELETE FROM results WHERE attempt_id IN (SELECT id FROM attempts WHERE link_id IN (SELECT id FROM assessment_links WHERE client_id=?))").bind(clientId),
      env.DB.prepare("DELETE FROM responses WHERE attempt_id IN (SELECT id FROM attempts WHERE link_id IN (SELECT id FROM assessment_links WHERE client_id=?))").bind(clientId),
      env.DB.prepare("DELETE FROM attempts WHERE link_id IN (SELECT id FROM assessment_links WHERE client_id=?)").bind(clientId),
      env.DB.prepare("DELETE FROM assessment_links WHERE client_id=?").bind(clientId),
      env.DB.prepare("DELETE FROM clients WHERE id=?").bind(clientId)
    ]);
    await audit(env, "client.deleted", "client", clientId, { deletedAt: now });
    return json({ ok: true });
  }
  if (path === "/api/admin/links" && method === "GET") {
    const now = nowSeconds();
    await env.DB.prepare("UPDATE attempts SET state='expired' WHERE state='in_progress' AND expires_at <= ?").bind(now).run();
    await env.DB.prepare("UPDATE assessment_links SET status='expired' WHERE status IN ('active','started') AND (expires_at <= ? OR id IN (SELECT link_id FROM attempts WHERE state='expired'))").bind(now).run();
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
    if (!assessment) return fail("ماژول نمره‌گذاری این آزمون فعال نیست.", 422);
    const loadedBank = await loadAssessmentBank(env, assessmentId, assessment.version);
    if (!loadedBank) return fail("بانک سؤال این آزمون در مخزن خصوصی پیدا نشد.", 503);
    const versionId = assessmentId + ":" + assessment.version;
    const versionRow = await env.DB.prepare("SELECT id,bank_sha FROM assessment_versions WHERE id=?").bind(versionId).first();
    const nowForVersion = nowSeconds();
    if (versionRow) {
      if (versionRow.bank_sha && versionRow.bank_sha !== loadedBank.sha) {
        return fail("محتوای نسخه ثبت‌شده تغییر کرده است. برای حفظ اعتبار لینک‌های قبلی، نسخه جدیدی از آزمون تعریف کنید.", 409);
      }
      await env.DB.batch([
        env.DB.prepare("UPDATE assessment_versions SET enabled=0 WHERE assessment_id=?").bind(assessmentId),
        env.DB.prepare("UPDATE assessment_versions SET title=?,enabled=1,config_json=?,content_ciphertext='',bank_path=?,bank_sha=? WHERE id=?")
          .bind(loadedBank.bank.title || assessment.title, JSON.stringify({ itemCount: loadedBank.bank.items.length }), loadedBank.path, loadedBank.sha, versionId)
      ]);
    } else {
      await env.DB.batch([
        env.DB.prepare("UPDATE assessment_versions SET enabled=0 WHERE assessment_id=?").bind(assessmentId),
        env.DB.prepare("INSERT INTO assessment_versions (id,assessment_id,version,title,enabled,config_json,content_ciphertext,created_at,bank_path,bank_sha) VALUES (?,?,?,?,1,?,'',?,?,?)")
          .bind(versionId, assessmentId, assessment.version, loadedBank.bank.title || assessment.title, JSON.stringify({ itemCount: loadedBank.bank.items.length }), nowForVersion, loadedBank.path, loadedBank.sha)
      ]);
    }
    const requestedLinkTtl = Number(data.linkTtlSeconds ?? env.CLIENT_LINK_DEFAULT_TTL_SECONDS ?? 259200);
    const requestedAttemptTtl = Number(data.attemptTtlSeconds ?? env.CLIENT_ATTEMPT_TTL_SECONDS ?? 3600);
    if (!Number.isFinite(requestedLinkTtl) || !Number.isFinite(requestedAttemptTtl)) return fail("مدت اعتبار لینک یا مهلت آزمون معتبر نیست.", 422);
    const ttl = Math.min(Math.max(Math.floor(requestedLinkTtl), 3600), 2592000);
    const attemptTtl = Math.min(Math.max(Math.floor(requestedAttemptTtl), 900), 86400);
    const token = randomToken(32), tokenHash = await sha256(token), linkId = id(), now = nowSeconds();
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
  if (path === "/api/admin/results" && method === "GET") {
    const rows = await env.DB.prepare(`SELECT r.id,r.created_at,av.title,av.assessment_id,c.name_ciphertext,a.ai_consent
      FROM results r JOIN attempts a ON a.id=r.attempt_id
      JOIN assessment_links l ON l.id=a.link_id JOIN clients c ON c.id=l.client_id
      JOIN assessment_versions av ON av.id=l.assessment_version_id
      ORDER BY r.created_at DESC LIMIT 300`).all();
    const results = await Promise.all(rows.results.map(async row => ({
      id: row.id, createdAt: row.created_at, assessmentTitle: row.title,
      assessmentId: row.assessment_id, aiConsent: row.ai_consent === 1, clientName: (await decryptJson(row.name_ciphertext, env)).name
    })));
    return json({ results });
  }
  const aiMatch = path.match(/^\/api\/admin\/results\/([0-9a-f-]+)\/ai$/);
  if (aiMatch && method === "POST") {
    if (!await checkRateLimit(request, env, "ai")) return fail("تعداد درخواست‌های تحلیل بیش از حد مجاز است.", 429);
    if (!env.AI) return fail("سرویس هوش مصنوعی در Cloudflare متصل نشده است.", 503);
    const row = await env.DB.prepare("SELECT r.id,r.result_ciphertext,a.ai_consent,a.ai_consent_at,av.assessment_id,av.version FROM results r JOIN attempts a ON a.id=r.attempt_id JOIN assessment_links l ON l.id=a.link_id JOIN assessment_versions av ON av.id=l.assessment_version_id WHERE r.id=?").bind(aiMatch[1]).first();
    if (!row) return fail("نتیجه پیدا نشد.", 404);
    if (row.ai_consent !== 1 || !row.ai_consent_at) return fail("مراجع برای پردازش هوش مصنوعی رضایت نداده است.", 403);
    const assessment = getAssessment(row.assessment_id, row.version);
    if (!assessment?.buildAiPrompt) return fail("تحلیل هوشمند برای این آزمون آماده نشده است.", 422);
    const result = await decryptJson(row.result_ciphertext, env);
    const { system, prompt } = assessment.buildAiPrompt(result, {});
    const model = env.MODEL || "@cf/google/gemma-4-26b-a4b-it";
    const generated = await env.AI.run(model, { messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(prompt) }], chat_template_kwargs: { enable_thinking: false }, max_completion_tokens: 2200, temperature: 0.2 });
    const report = generated?.response || generated?.choices?.[0]?.message?.content || "";
    if (typeof report !== "string" || report.trim().length < 80) return fail("گزارش قابل استفاده‌ای دریافت نشد.", 502);
    const reportId = id(), now = nowSeconds();
    await env.DB.prepare("INSERT INTO ai_reports (id,result_id,model,report_ciphertext,consent_recorded_at,created_at) VALUES (?,?,?,?,?,?)").bind(reportId, row.id, model, await encryptJson({ report: report.trim() }, env), row.ai_consent_at, now).run();
    await audit(env, "ai_report.created", "result", row.id, { model });
    return json({ report: report.trim(), model, createdAt: now });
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
    const reportRows = await env.DB.prepare("SELECT id,model,report_ciphertext,created_at FROM ai_reports WHERE result_id=? ORDER BY created_at DESC").bind(row.id).all();
    const reports = await Promise.all(reportRows.results.map(async item => ({ id: item.id, model: item.model, createdAt: item.created_at, ...(await decryptJson(item.report_ciphertext, env)) })));
    return json({ result: { id: row.id, clientName: (await decryptJson(row.name_ciphertext, env)).name, assessmentTitle: row.title, assessmentId: row.assessment_id, scoringVersion: row.scoring_version, createdAt: row.created_at, ...result, aiReports: reports } });
  }
  return fail("مسیر موردنظر پیدا نشد.", 404);
}
async function getPublicLink(token, env) {
  if (typeof token !== "string" || token.length < 40 || token.length > 100) return null;
  const tokenHash = await sha256(token), now = nowSeconds();
  return env.DB.prepare(`SELECT l.id,l.client_id,l.status,l.expires_at,l.attempt_ttl_seconds,
    a.id AS assessment_version_id,a.assessment_id,a.version,a.title,a.bank_path,a.bank_sha
    FROM assessment_links l JOIN assessment_versions a ON a.id=l.assessment_version_id
    WHERE l.token_hash=?`).bind(tokenHash).first();
}
function publicAssessment(assessment, content, title) {
  return {
    id: assessment.id, title, description: content.description,
    instructions: content.instructions,
    questions: content.items.map(item => ({ id: item.id, prompt: item.prompt, options: item.options.map(option => ({ value: option.key, label: option.label })) }))
  };
}
async function publicRoute(request, env, url) {
  if (request.method !== "POST") return fail("روش درخواست مجاز نیست.", 405);
  const data = await body(request, 30000);
  const link = await getPublicLink(data.token, env), now = nowSeconds();
  if (!link || link.status === "revoked" || link.status === "completed" || link.status === "expired" || link.expires_at <= now) {
    return fail("این پیوند منقضی شده یا دیگر قابل استفاده نیست.", 410);
  }
  const assessment = getAssessment(link.assessment_id, link.version);
  if (!assessment) return fail("این آزمون موقتاً در دسترس نیست.", 503);
  const loadedBank = await loadAssessmentBank(env, link.assessment_id, link.version, link.bank_sha);
  if (!loadedBank) return fail("نسخه بانک سؤال این آزمون در مخزن خصوصی در دسترس نیست.", 503);
  const content = loadedBank.bank;

  if (url.pathname === "/api/public/resolve") {
    const attempt = await env.DB.prepare("SELECT id,state,expires_at,ai_consent,ai_consent_at,client_session_hash,client_session_expires_at FROM attempts WHERE link_id=?").bind(link.id).first();
    return json({
      assessment: { id: assessment.id, title: link.title, description: content.description, itemCount: content.items.length, instructions: content.instructions },
      state: link.status,
      attempt: attempt && attempt.state === "in_progress" && attempt.expires_at > now ? { id: attempt.id, expiresAt: attempt.expires_at } : null
    });
  }

  if (url.pathname === "/api/public/start") {
    let attempt = await env.DB.prepare("SELECT id,state,expires_at,ai_consent,ai_consent_at,client_session_hash,client_session_expires_at FROM attempts WHERE link_id=?").bind(link.id).first();
    let newClientToken = "";
    if (attempt?.state === "submitted") return fail("این آزمون قبلاً تکمیل شده است.", 409);
    if (attempt && attempt.expires_at <= now) {
      await env.DB.prepare("UPDATE attempts SET state='expired' WHERE id=?").bind(attempt.id).run();
      await env.DB.prepare("UPDATE assessment_links SET status='expired' WHERE id=?").bind(link.id).run();
      return fail("مهلت تکمیل آزمون به پایان رسیده است.", 410);
    }
    if (!attempt) {
      if (data.consent !== true) return fail("برای شروع آزمون باید رضایت و توضیحات محرمانگی را تأیید کنید.", 422);
      const attemptId = id(), expiresAt = Math.min(now + link.attempt_ttl_seconds, link.expires_at);
      newClientToken = randomToken(32);
      const clientSessionHash = await sha256(newClientToken);
      await env.DB.prepare("INSERT OR IGNORE INTO attempts (id,link_id,state,started_at,expires_at,ai_consent,ai_consent_at,client_session_hash,client_session_expires_at) VALUES (?,?,'in_progress',?,?,?,?,?,?)")
        .bind(attemptId, link.id, now, expiresAt, data.aiConsent === true ? 1 : 0, data.aiConsent === true ? now : null, clientSessionHash, expiresAt).run();
      await env.DB.prepare("UPDATE assessment_links SET status='started',started_at=? WHERE id=? AND status='active'")
        .bind(now, link.id).run();
      attempt = await env.DB.prepare("SELECT id,state,expires_at,ai_consent,ai_consent_at,client_session_hash,client_session_expires_at FROM attempts WHERE link_id=?").bind(link.id).first();
      if (!attempt) return fail("شروع آزمون انجام نشد. لطفاً دوباره تلاش کنید.", 503);
      if (attempt.client_session_hash !== clientSessionHash) return fail("این پیوند هم‌زمان در مرورگر دیگری شروع شده است. برای دریافت لینک تازه با درمانگر تماس بگیرید.", 409);
      await audit(env, "assessment.started", "link", link.id);
    } else {
      const clientToken = getCookie(request, "__Host-seymari_client");
      if (!clientToken || attempt.client_session_expires_at <= now || await sha256(clientToken) !== attempt.client_session_hash) return fail("این آزمون قبلاً در مرورگر دیگری شروع شده است یا نشست آن در دسترس نیست. برای دریافت لینک تازه با درمانگر تماس بگیرید.", 403);
    }
    const saved = await env.DB.prepare("SELECT answers_ciphertext FROM responses WHERE attempt_id=?").bind(attempt.id).first();
    const answers = saved ? await decryptJson(saved.answers_ciphertext, env) : {};
    return json({ attemptId: attempt.id, expiresAt: attempt.expires_at, aiConsent: attempt.ai_consent === 1, assessment: publicAssessment(assessment, content, link.title), answers }, 200, newClientToken ? { "Set-Cookie": setClientCookie(newClientToken, Math.max(0, attempt.client_session_expires_at - now)) } : {});
  }

  if (url.pathname === "/api/public/save") {
    const attemptId = String(data.attemptId || "");
    const attempt = await env.DB.prepare("SELECT id,state,expires_at,client_session_hash,client_session_expires_at FROM attempts WHERE id=? AND link_id=?")
      .bind(attemptId, link.id).first();
    if (!attempt || attempt.state !== "in_progress" || attempt.expires_at <= now) return fail("فرصت پاسخ‌گویی به پایان رسیده است.", 410);
    const clientToken = getCookie(request, "__Host-seymari_client");
    if (!clientToken || attempt.client_session_expires_at <= now || await sha256(clientToken) !== attempt.client_session_hash) return fail("نشست اجرای آزمون معتبر نیست. از همان مرورگری که آزمون را شروع کرده‌اید ادامه دهید.", 403);
    if (!assessment.validateAnswers(data.answers, content.items, { partial: true })) return fail("ساختار پاسخ‌ها معتبر نیست.", 422);
    const encrypted = await encryptJson(data.answers, env);
    await env.DB.prepare(`INSERT INTO responses (attempt_id,answers_ciphertext,updated_at) VALUES (?,?,?)
      ON CONFLICT(attempt_id) DO UPDATE SET answers_ciphertext=excluded.answers_ciphertext,updated_at=excluded.updated_at`)
      .bind(attemptId, encrypted, now).run();
    await env.DB.prepare("UPDATE attempts SET last_saved_at=? WHERE id=?").bind(now, attemptId).run();
    return json({ saved: true, savedAt: now });
  }

  if (url.pathname === "/api/public/submit") {
    const attemptId = String(data.attemptId || "");
    const attempt = await env.DB.prepare("SELECT id,state,expires_at,client_session_hash,client_session_expires_at FROM attempts WHERE id=? AND link_id=?")
      .bind(attemptId, link.id).first();
    if (!attempt || attempt.state !== "in_progress" || attempt.expires_at <= now) return fail("فرصت پاسخ‌گویی به پایان رسیده است.", 410);
    const clientToken = getCookie(request, "__Host-seymari_client");
    if (!clientToken || attempt.client_session_expires_at <= now || await sha256(clientToken) !== attempt.client_session_hash) return fail("نشست اجرای آزمون معتبر نیست. از همان مرورگری که آزمون را شروع کرده‌اید ادامه دهید.", 403);
    const saved = await env.DB.prepare("SELECT answers_ciphertext FROM responses WHERE attempt_id=?").bind(attemptId).first();
    if (!saved) return fail("پاسخی برای ثبت نهایی وجود ندارد.", 422);
    const answers = await decryptJson(saved.answers_ciphertext, env);
    if (!assessment.validateAnswers(answers, content.items, { partial: false })) return fail("همه سؤال‌های الزامی باید پاسخ داده شوند.", 422);
    const scored = assessment.score(answers, content.scoringConfig);
    const resultId = id(), encryptedResult = await encryptJson(scored, env);
    await env.DB.prepare("INSERT INTO results (id,attempt_id,scoring_version,result_ciphertext,created_at) VALUES (?,?,?,?,?)")
      .bind(resultId, attemptId, assessment.scoringVersion, encryptedResult, now).run();
    await env.DB.prepare("UPDATE attempts SET state='submitted',submitted_at=? WHERE id=? AND state='in_progress'")
      .bind(now, attemptId).run();
    await env.DB.prepare("UPDATE assessment_links SET status='completed',completed_at=? WHERE id=?")
      .bind(now, link.id).run();
    await audit(env, "assessment.submitted", "link", link.id, { assessmentId: assessment.id });
    return json({ submitted: true, message: "پاسخ‌های شما با موفقیت ثبت شد." }, 200, { "Set-Cookie": clearClientCookie() });
  }
  return fail("مسیر موردنظر پیدا نشد.", 404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Same-origin calls to https://seymari.ir/api/* do not always include an Origin header.
    // Fall back only to this request's exact HTTPS host when it is explicitly allowlisted.
    const requestHostOrigin = `${url.protocol}//${url.host}`;
    const origin = request.headers.get("Origin") || (ALLOWED_ORIGINS.has(requestHostOrigin) ? requestHostOrigin : "");
    if (!validOrigin(origin)) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (url.pathname === "/api/health" && request.method === "GET") {
      return withCors(json({
        ok: true,
        service: "seymari-private-assessments",
        build: "2027-01-01-bank-diagnostics-v1",
        route: url.pathname,
        databaseConfigured: Boolean(env.DB),
        bankTokenConfigured: Boolean(env.ASSESSMENT_BANK_GITHUB_TOKEN)
      }), origin);
    }
    if (!env.DB) return withCors(fail("پایگاه داده پیکربندی نشده است.", 503), origin);
    try {
      const response = url.pathname.startsWith("/api/admin/")
        ? await adminRoute(request, env, url)
        : url.pathname.startsWith("/api/public/")
          ? await publicRoute(request, env, url)
          : fail("مسیر موردنظر پیدا نشد.", 404);
      return withCors(response, origin);
    } catch (error) {
      const code = typeof error?.message === "string" && /^[A-Z0-9_]{3,80}$/.test(error.message)
        ? error.message
        : "UNEXPECTED_ERROR";
      console.error("PRIVATE_API_REQUEST_FAILED", {
        path: url.pathname,
        method: request.method,
        code
      });
      const bankMessages = {
        ASSESSMENT_BANK_TOKEN_NOT_CONFIGURED: "اتصال مخزن خصوصی بانک آزمون در تنظیمات Worker کامل نشده است.",
        ASSESSMENT_BANK_GITHUB_ACCESS_DENIED: "دسترسی GitHub رد شد؛ علت دقیق در گزارش Worker ثبت شده است.",
        ASSESSMENT_BANK_GITHUB_TOKEN_INVALID: "توکن GitHub نامعتبر یا منقضی شده است؛ Secret مربوط به بانک آزمون باید جایگزین شود.",
        ASSESSMENT_BANK_GITHUB_RATE_LIMITED: "GitHub درخواست‌ها را به‌دلیل محدودیت نرخ رد کرده است؛ پس از زمان اعلام‌شده دوباره تلاش کنید.",
        ASSESSMENT_BANK_GITHUB_PERMISSION_DENIED: "توکن معتبر است اما مجوز خواندن مخزن خصوصی یا Contents را ندارد.",
        ASSESSMENT_BANK_GITHUB_SSO_REQUIRED: "برای این توکن، مجوز SSO سازمان/حساب GitHub لازم است.",

        ASSESSMENT_BANK_GITHUB_RESOURCE_NOT_FOUND: "فایل نسخه آزمون در مخزن خصوصی پیدا نشد یا دسترسی مخزن محدود است.",
        ASSESSMENT_BANK_UPSTREAM_UNAVAILABLE: "ارتباط Worker با GitHub برقرار نشد. چند دقیقه دیگر دوباره تلاش کنید."
      };
      const bankFailure = Object.hasOwn(bankMessages, code);
      const message = bankFailure
        ? bankMessages[code]
        : code.startsWith("ADMIN_AUTH_") || code === "DATA_ENCRYPTION_KEY_NOT_CONFIGURED"
          ? "تنظیمات امنیتی Worker کامل نیست."
          : "در پردازش درخواست خطایی رخ داد.";
      const status = bankFailure || code.startsWith("ADMIN_AUTH_") || code === "DATA_ENCRYPTION_KEY_NOT_CONFIGURED"
        ? 503
        : 500;
      return withCors(fail(bankFailure ? bankMessages[code] : message, status), origin);
    }
  }
};
