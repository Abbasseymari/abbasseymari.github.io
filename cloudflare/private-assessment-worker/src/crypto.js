const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Cloudflare Workers currently rejects PBKDF2 iteration counts above 100,000.
const ADMIN_PASSWORD_ITERATIONS = 100000;

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function decodeAdminSecret(value, name, expectedBytes) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("ADMIN_AUTH_" + name.replace("ADMIN_PASSWORD_", "") + "_INVALID_BASE64");
  }
  let decoded;
  try { decoded = fromBase64(value); } catch { throw new Error(name + "_INVALID_BASE64"); }
  if (toBase64(decoded) !== value || decoded.byteLength !== expectedBytes) {
    throw new Error("ADMIN_AUTH_" + name.replace("ADMIN_PASSWORD_", "") + "_INVALID_LENGTH_OR_ENCODING");
  }
  return decoded;
}
export function randomToken(bytes = 32) {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return toBase64(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
export async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toBase64(new Uint8Array(digest));
}
export function classifyAdminCryptoError(error) {
  const allowed = {
    NotSupportedError: "NOT_SUPPORTED",
    OperationError: "OPERATION",
    InvalidAccessError: "INVALID_ACCESS",
    DataError: "DATA",
    TypeError: "TYPE",
    QuotaExceededError: "QUOTA",
    AbortError: "ABORT",
    UnknownError: "UNKNOWN"
  };
  const name = typeof error?.name === "string" ? error.name : "";
  return "ADMIN_AUTH_CRYPTO_FAILED_" + (allowed[name] || "UNCLASSIFIED");
}

export async function verifyAdminPassword(password, env) {
  if (!env.ADMIN_PASSWORD_SALT) throw new Error("ADMIN_AUTH_SALT_MISSING");
  if (!env.ADMIN_PASSWORD_HASH) throw new Error("ADMIN_AUTH_HASH_MISSING");
  const salt = decodeAdminSecret(env.ADMIN_PASSWORD_SALT, "ADMIN_PASSWORD_SALT", 16);
  const expected = decodeAdminSecret(env.ADMIN_PASSWORD_HASH, "ADMIN_PASSWORD_HASH", 32);
  try {
    const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt,
      iterations: ADMIN_PASSWORD_ITERATIONS,
      hash: "SHA-256"
    }, material, 256);
    const actual = new Uint8Array(bits);
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch (error) {
    // Keep diagnostics useful without logging the password, secret bytes, or engine error message.
    throw new Error(classifyAdminCryptoError(error));
  }
}
async function encryptionKey(env) {
  if (!env.DATA_ENCRYPTION_KEY) throw new Error("DATA_ENCRYPTION_KEY_NOT_CONFIGURED");
  const raw = fromBase64(env.DATA_ENCRYPTION_KEY);
  if (raw.byteLength !== 32) throw new Error("DATA_ENCRYPTION_KEY_INVALID");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptJson(value, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(env);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(value)));
  return JSON.stringify({ v: 1, iv: toBase64(iv), data: toBase64(new Uint8Array(ciphertext)) });
}
export async function decryptJson(value, env) {
  const envelope = JSON.parse(value);
  if (envelope?.v !== 1 || !envelope.iv || !envelope.data) throw new Error("CIPHERTEXT_INVALID");
  const key = await encryptionKey(env);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(envelope.iv) }, key, fromBase64(envelope.data));
  return JSON.parse(decoder.decode(plaintext));
}
export { toBase64 };
