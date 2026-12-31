/** Per-process limit keyed by visitor. Returns the seconds to wait, or 0. */
export function createRateLimiter(
  limit: number,
  windowMs: number,
  maxKeys = 5000,
) {
  const entries = new Map<string, { count: number; expires: number }>();
  return (key: string, now = Date.now()): number => {
    for (const [name, entry] of entries)
      if (entry.expires <= now) entries.delete(name);
    const entry = entries.get(key);
    if (!entry) {
      if (entries.size < maxKeys)
        entries.set(key, { count: 1, expires: now + windowMs });
      return 0;
    }
    if (entry.count >= limit) return Math.ceil((entry.expires - now) / 1000);
    entry.count++;
    return 0;
  };
}
