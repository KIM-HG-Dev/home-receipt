export const SESSION_COOKIE_NAME = "hr_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

const SESSION_SALT = "home-receipt-session-token-v1";

export function getAppPassword(): string {
  return (process.env.APP_PASSWORD || "").trim();
}

export function isAuthEnabled(): boolean {
  return getAppPassword().length > 0;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

export async function deriveSessionToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(SESSION_SALT));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifySessionCookie(
  cookieValue: string | undefined
): Promise<boolean> {
  const password = getAppPassword();
  if (!password) return true;
  if (!cookieValue) return false;

  const expected = await deriveSessionToken(password);
  return constantTimeEqual(cookieValue, expected);
}
