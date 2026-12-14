// Encrypted, short-lived "return to job" token.
//
// Purpose: the performer page must NOT open a job just because a job id was typed / pasted
// into the URL. A job can only be reopened when the user comes BACK from the logbook form,
// and that trip carries an opaque token instead of a readable job id.
//
// The token is AES-256-GCM encrypted (Web Crypto) with a random key that lives only in this
// tab's sessionStorage, and it carries { jobId, view, userId, expiry }. So a token is useless:
//   - to another person   (userId mismatch)
//   - in another tab / browser / after the tab is closed (key is not there -> cannot decrypt)
//   - after TTL_MS        (expired)
//   - if it is edited     (GCM authentication fails)
//
// NOTE: this only controls the UI. Real protection must also be enforced by the backend
// (GET /jobactivity/jobs/{jobId} must verify that the caller may see that job).

const KEY_STORAGE = "jab:rtKey";
const TTL_MS = 15 * 60 * 1000; // a logbook visit longer than this simply lands on the jobs grid
export const RETURN_PARAM = "rt";

const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const fromB64Url = (s) => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Per-tab AES key. `create` is false when only decrypting: no key => nothing can be valid. */
async function getKey(create) {
  let raw = sessionStorage.getItem(KEY_STORAGE);
  if (!raw) {
    if (!create) return null;
    raw = toB64Url(crypto.getRandomValues(new Uint8Array(32)));
    sessionStorage.setItem(KEY_STORAGE, raw);
  }
  return crypto.subtle.importKey("raw", fromB64Url(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** @returns {Promise<string|null>} opaque token, or null if it could not be created (fail closed). */
export async function createReturnToken({ jobId, view, userId }) {
  try {
    if (!jobId || !crypto?.subtle) return null;
    const key = await getKey(true);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = enc.encode(JSON.stringify({ j: jobId, v: view || "", u: userId, e: Date.now() + TTL_MS }));
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, payload));
    const out = new Uint8Array(iv.length + cipher.length);
    out.set(iv);
    out.set(cipher, iv.length);
    return toB64Url(out);
  } catch (e) {
    console.error("Could not create return token:", e);
    return null;
  }
}

/** @returns {Promise<{jobId: string, view: string}|null>} null for anything missing, forged, expired or foreign. */
export async function readReturnToken(token, userId) {
  try {
    if (!token || !userId || !crypto?.subtle) return null;
    const key = await getKey(false);
    if (!key) return null;
    const bytes = fromB64Url(token);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    const p = JSON.parse(dec.decode(plain));
    if (!p?.j || p.u !== userId || !(p.e > Date.now())) return null;
    return { jobId: String(p.j), view: p.v || "" };
  } catch (e) {
    return null; // bad base64, tampered data, wrong key ...
  }
}
