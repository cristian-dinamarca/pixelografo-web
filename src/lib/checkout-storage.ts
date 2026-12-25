export const CHECKOUT_STORAGE_KEYS = [
  "astro_checkout_saved_v1",
  "astro_checkout_draft_v1",
  "astro_checkout_draft_v2",
  "astro_checkout_session_token_v1",
  "astro_checkout_pending_order_v1",
] as const;
export const DRAFT_MAX_AGE = 6 * 60 * 60 * 1000;
export const SAVED_ADDRESS_MAX_AGE = 90 * 24 * 60 * 60 * 1000;

export function isFreshCheckoutDraft(
  value: unknown,
  now = Date.now(),
): boolean {
  if (!value || typeof value !== "object") return false;
  const createdAt = (value as { created_at?: unknown }).created_at;
  return (
    typeof createdAt === "number" &&
    Number.isFinite(createdAt) &&
    createdAt <= now &&
    now - createdAt < DRAFT_MAX_AGE
  );
}

export function isFreshSavedAddress(value: unknown, now = Date.now()): boolean {
  if (!value || typeof value !== "object") return false;
  const { created_at: createdAt, expires } = value as {
    created_at?: unknown;
    expires?: unknown;
  };
  return (
    typeof createdAt === "number" &&
    Number.isFinite(createdAt) &&
    typeof expires === "number" &&
    Number.isFinite(expires) &&
    createdAt <= now &&
    now - createdAt < SAVED_ADDRESS_MAX_AGE &&
    expires > now &&
    expires <= createdAt + SAVED_ADDRESS_MAX_AGE
  );
}

export function clearCheckoutStorage(): boolean {
  let success = true;
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      for (const key of CHECKOUT_STORAGE_KEYS) window[name].removeItem(key);
    } catch {
      success = false;
    }
  }
  return success;
}
