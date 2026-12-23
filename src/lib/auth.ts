/* Single-user login via the ADMIN_PASSWORD env. The cookie holds a hash of the password (salted with APP_SECRET). Uses Web Crypto so it also runs in the proxy. */

export const SESSION_COOKIE = "jab_session";

export async function sessionToken(): Promise<string> {
  const pw = process.env.ADMIN_PASSWORD ?? "";
  const secret = process.env.APP_SECRET ?? "";
  const data = new TextEncoder().encode(`${pw}:${secret}:session-v1`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
