import { retryAfterSeconds } from "../retry-after";

type CodeResult = {
  ok: boolean;
  exists?: boolean | null;
  message?: string;
  error?: string;
};

// State belongs to this page only, never to a shared server or browser storage.
export function createEmailCodeRequester(
  fetcher: typeof fetch = fetch,
  now = Date.now,
) {
  const pending = new Map<string, Promise<CodeResult>>();
  const checked = new Map<string, { result: CodeResult; expires: number }>();
  const sentUntil = new Map<string, number>();
  let limitedUntil = 0;

  const waitError = (until: number) =>
    new Error(
      `La verificación está temporalmente limitada. Espera ${Math.max(1, Math.ceil((until - now()) / 1000))} segundos antes de volver a intentarlo.`,
    );

  return function send(
    address: string,
    existingOnly = false,
  ): Promise<CodeResult> {
    address = address.trim().toLowerCase();
    const key = `${existingOnly}:${address}`;
    if (pending.has(key)) return pending.get(key)!;
    const previous = checked.get(address);
    if (existingOnly && previous && previous.expires > now())
      return Promise.resolve(previous.result);
    const until = Math.max(limitedUntil, sentUntil.get(address) || 0);
    if (until > now()) return Promise.reject(waitError(until));

    const request = (async () => {
      const response = await fetcher("/api/auth/code/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ email: address, existing_only: existingOnly }),
      });
      const result: CodeResult | null = await response.json().catch(() => null);
      if (response.status === 429) {
        limitedUntil =
          now() +
          retryAfterSeconds(response.headers.get("Retry-After"), now()) * 1000;
        throw waitError(limitedUntil);
      }
      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error ||
            "No pudimos comprobar tu correo. Inténtalo nuevamente en unos momentos.",
        );
      }
      if (existingOnly)
        checked.set(address, { result, expires: now() + 300_000 });
      if (!existingOnly || result.exists === true)
        sentUntil.set(address, now() + 60_000);
      return result;
    })();
    pending.set(key, request);
    void request.finally(() => pending.delete(key)).catch(() => {});
    return request;
  };
}
