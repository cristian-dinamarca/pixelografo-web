/** Reject browser mutations explicitly originating from another site. */
export function isCrossSiteMutation(
  request: Request,
  siteOrigin?: string,
): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase()))
    return false;
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false; // Server integrations have no browser Origin header.
  const allowed = new Set([new URL(request.url).origin]);
  if (siteOrigin) {
    try {
      allowed.add(new URL(siteOrigin).origin);
    } catch {}
  }
  return !allowed.has(origin);
}
