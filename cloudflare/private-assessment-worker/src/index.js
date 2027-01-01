import { verifyAdminPassword, randomToken, sha256, encryptJson, decryptJson } from "./crypto.js";
import { json, fail, nowSeconds, id, corsHeaders, readJson, setCookie, clearCookie, setClientCookie, clearClientCookie, getCookie, createSession, requireAdmin, checkRateLimit } from "./http.js";
import { getAssessment } from "./assessments/catalog.js";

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
  if (path === "/api/admin/assessments/import" && method === "POST") {
    const data = await body(request, 180000);
    const assessmentId = String(data.assessmentId || "");
    if (data.templateOnly === true) return fail("این فایل فقط قالب ساختاری است و قابل واردکردن نیست. متن و گزینه‌های مجاز را جایگزین کنید و پرچم templateOnly را حذف کنید.", 422);
    const version = String(data.version || "");
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const scoringConfig = data.scoringConfig === undefined ? {} : data.scoringConfig;
    const module = getAssessment(assessmentId, version);
    if (!module) return fail("ماژول نمره‌گذاری این آزمون یا نسخه آن ثبت نشده است.", 422);
    if (title.length < 3 || title.length > 160 || !scoringConfig || typeof scoringConfig !== "object" || Array.isArray(scoringConfig) || !Array.isArray(data.items) || data.items.length < 1 || data.items.length > 300) return fail("مشخصات آزمون یا فهرست سؤال‌ها معتبر نیست.", 422);
    const seen = new Set();
    for (const item of data.items) {
      if (!item || typeof item.id !== "string" || !item.id || item.id.length > 80 || seen.has(item.id) || typeof item.prompt !== "string" || !item.prompt.trim() || item.prompt.length > 2000 || !Array.isArray(item.options) || item.options.length < 2 || item.options.length > 10) return fail("ساختار یکی از سؤال‌ها معتبر نیست.", 422);
      seen.add(item.id);
      const keys = new Set();
      for (const option of item.options) {
        if (!option || typeof option.key !== "string" || !option.key || option.key.length > 80 || keys.has(option.key) || typeof option.label !== "string" || !option.label.trim() || option.label.length > 500) return fail("ساختار گزینه‌های یکی از سؤال‌ها معتبر نیست.", 422);
        keys.add(option.key);
      }
    }
    if (module.validateDefinition && module.validateDefinition(data.items, scoringConfig) !== true) return fail("ساختار سؤال‌ها با ماژول نمره‌گذاری این آزمون سازگار نیست.", 422);
    const versionId = assessmentId + ":" + version;
    const existing = await env.DB.prepare("SELECT id FROM assessment_versions WHERE id=?").bind(versionId).first();
    if (existing) return fail("این نسخه قبلاً ثبت شده است؛ برای تغییر سؤال‌ها نسخه جدید تعریف کنید.", 409);
    const now = nowSeconds();
    const content = {
      description: typeof data.description === "string" ? data.description.slice(0, 1000) : "",
      instructions: typeof data.instructions === "string" ? data.instructions.slice(0, 2000) : "",
      items: data.items,
      scoringConfig
    };
    const encryptedContent = await encryptJson(content, env);
    await env.DB.batch([
      env.DB.prepare("UPDATE assessment_versions SET enabled=0 WHERE assessment_id=?").bind(assessmentId),
      env.DB.prepare("INSERT INTO assessment_versions (id,assessment_id,version,title,enabled,config_json,content_ciphertext,created_at) VALUES (?,?,?,?,1,?,?,?)")
        .bind(versionId, assessmentId, version, title, JSON.stringify({ itemCount: data.items.length }), encryptedContent, now)
    ]);
    await audit(env, "assessment.imported", "assessment", versionId, { itemCount: data.items.length });
    return json({ ok: true, assessment: { id: assessmentId, version, title, itemCount: data.items.length } }, 201);
  }
  if (path === "/api/admin/assessments" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,assessment_id,version,title,content_ciphertext,created_at FROM assessment_versions WHERE enabled=1 ORDER BY title").all();
    const assessments = [];
    for (const row of rows.results) {
      if (!getAssessment(row.assessment_id, row.version)) continue;
      const content = await decryptJson(row.content_ciphertext, env);
      assessments.push({ id: row.assessment_id, version: row.version, title: row.title, category: getAssessment(row.assessment_id, row.version).category, itemCount: content.items.length, createdAt: row.created_at });
    }
    return json({ assessments });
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
    const versionRow = await env.DB.prepare("SELECT id,version,title,content_ciphertext FROM assessment_versions WHERE assessment_id=? AND enabled=1 ORDER BY created_at DESC LIMIT 1").bind(assessmentId).first();
    if (!versionRow || !getAssessment(assessmentId, versionRow.version)) return fail("محتوای خصوصی این آزمون هنوز وارد سامانه نشده است.", 422);
    const content = await decryptJson(versionRow.content_ciphertext, env);
    if (!Array.isArray(content.items) || !content.items.length) return fail("بانک سؤال این آزمون معتبر نیست.", 503);
    const requestedLinkTtl = Number(data.linkTtlSeconds ?? env.CLIENT_LINK_DEFAULT_TTL_SECONDS ?? 259200);
    const requestedAttemptTtl = Number(data.attemptTtlSeconds ?? env.CLIENT_ATTEMPT_TTL_SECONDS ?? 3600);
    if (!Number.isFinite(requestedLinkTtl) || !Number.isFinite(requestedAttemptTtl)) return fail("مدت اعتبار لینک یا مهلت آزمون معتبر نیست.", 422);
    const ttl = Math.min(Math.max(Math.floor(requestedLinkTtl), 3600), 2592000);
    const attemptTtl = Math.min(Math.max(Math.floor(requestedAttemptTtl), 900), 86400);
    const token = randomToken(32), tokenHash = await sha256(token), linkId = id(), now = nowSeconds();
    const versionId = versionRow.id;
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
    const row = await env.DB.prepare("SELECT r.id,r.result_ciphertext,a.ai_consent,a.ai_consent_at,av.assessment_id,av.version,av.content_ciphertext FROM results r JOIN attempts a ON a.id=r.attempt_id JOIN assessment_links l ON l.id=a.link_id JOIN assessment_versions av ON av.id=l.assessment_version_id WHERE r.id=?").bind(aiMatch[1]).first();
    if (!row) return fail("نتیجه پیدا نشد.", 404);
    if (row.ai_consent !== 1 || !row.ai_consent_at) return fail("مراجع برای پردازش هوش مصنوعی رضایت نداده است.", 403);
    const assessment = getAssessment(row.assessment_id, row.version);
    if (!assessment?.buildAiPrompt) return fail("تحلیل هوشمند برای این آزمون آماده نشده است.", 422);
    const result = await decryptJson(row.result_ciphertext, env);
    const assessmentContent = await decryptJson(row.content_ciphertext, env);
    const { system, prompt } = assessment.buildAiPrompt(result, assessmentContent.scoringConfig);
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
    a.id AS assessment_version_id,a.assessment_id,a.version,a.title,a.content_ciphertext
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
  const content = await decryptJson(link.content_ciphertext, env);
  if (!Array.isArray(content.items) || !content.items.length) return fail("بانک سؤال این آزمون در دسترس نیست.", 503);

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
