import { randomToken, sha256 } from "./crypto.js";

export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers }
});
export const fail = (message, status = 400) => json({ error: message }, status);
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const id = () => crypto.randomUUID();

export function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
    "Vary": "Origin"
  };
}
export async function readJson(request, maxBytes = 20000) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new Error("BODY_TOO_LARGE");
  return JSON.parse(raw);
}
export function setCookie(token, maxAge) {
  return `__Host-seymari_admin=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export function clearCookie() {
  return "__Host-seymari_admin=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
export function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  const match = header.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return match ? match.slice(name.length + 1) : "";
}
export async function createSession(env) {
  const token = randomToken(32), tokenHash = await sha256(token), now = nowSeconds();
  const ttl = Number(env.ADMIN_SESSION_TTL_SECONDS || 28800);
  await env.DB.prepare("INSERT INTO admin_sessions (id, token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id(), tokenHash, now, now + ttl, now).run();
  return { token, ttl };
}
export async function requireAdmin(request, env) {
  const token = getCookie(request, "__Host-seymari_admin");
  if (!token) return null;
  const tokenHash = await sha256(token), now = nowSeconds();
  const row = await env.DB.prepare("SELECT id, expires_at FROM admin_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?")
    .bind(tokenHash, now).first();
  if (!row) return null;
  await env.DB.prepare("UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?").bind(now, row.id).run();
  return { sessionId: row.id };
}
export async function checkRateLimit(request, env, prefix) {
  if (!env.AUTH_LIMITER) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = `${prefix}:${ip}`;
  const result = await env.AUTH_LIMITER.limit({ key });
  return result.success;
}

export function setClientCookie(token, maxAge) {
  return `__Host-seymari_client=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export function clearClientCookie() {
  return "__Host-seymari_client=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
