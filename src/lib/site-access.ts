import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ACCESS_COOKIE = "pixelografo_site_access";
export const ACCESS_SECONDS = 30 * 24 * 60 * 60;

export function siteAccessIsEnabled(password: string): boolean {
  return !!password && process.env.SITE_ACCESS_ENABLED === "true";
}

export function passwordMatches(candidate: string, password: string): boolean {
  if (!password || !candidate) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(candidate), digest(password));
}

function signature(payload: string, password: string): string {
  return createHmac("sha256", password)
    .update(`pixelografo-site-access:${payload}`)
    .digest("base64url");
}

export function createAccessToken(password: string, now = Date.now()): string {
  const payload = `v1.${Math.floor(now / 1000) + ACCESS_SECONDS}`;
  return `${payload}.${signature(payload, password)}`;
}

export function hasSiteAccess(
  token: string | undefined,
  password: string,
  now = Date.now(),
): boolean {
  if (!password || !token || token.length > 128) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !/^\d+$/.test(parts[1]))
    return false;
  const expires = Number(parts[1]);
  const current = Math.floor(now / 1000);
  if (expires <= current || expires > current + ACCESS_SECONDS) return false;
  const expected = signature(`${parts[0]}.${parts[1]}`, password);
  const received = Buffer.from(parts[2]);
  return (
    received.length === expected.length &&
    timingSafeEqual(received, Buffer.from(expected))
  );
}

export function safeReturnPath(value: string | null, fallback = "/"): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u0020]/.test(value)
  )
    return fallback;
  const destination = new URL(value, "https://pixelografo.invalid");
  if (
    destination.origin !== "https://pixelografo.invalid" ||
    destination.pathname.replace(/\/+$/, "") === "/acceso"
  )
    return fallback;
  return destination.pathname + destination.search + destination.hash;
}

// Per-process limit, without trusting a client-provided forwarding header.
const attempts = new Map<string, { count: number; expires: number }>();
const WINDOW_MS = 15 * 60 * 1000;
export function accessRetryAfter(address: string, now = Date.now()): number {
  const entry = attempts.get(address);
  if (!entry || entry.expires <= now) {
    attempts.delete(address);
    return 0;
  }
  return entry.count >= 10 ? Math.ceil((entry.expires - now) / 1000) : 0;
}
export function recordAccessFailure(address: string, now = Date.now()): void {
  for (const [key, entry] of attempts) {
    if (entry.expires <= now) attempts.delete(key);
  }
  const entry = attempts.get(address);
  if (entry) entry.count++;
  else if (attempts.size < 5000)
    attempts.set(address, { count: 1, expires: now + WINDOW_MS });
}
export function clearAccessFailures(address: string): void {
  attempts.delete(address);
}
