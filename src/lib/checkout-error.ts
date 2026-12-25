import { retryAfterSeconds } from "./retry-after";

export function checkoutResponseError(
  response: Response,
  result: any,
  stage: string,
) {
  return Object.assign(
    new Error(result?.error || "No pudimos iniciar el pago."),
    {
      status: response.status,
      code: result?.code,
      stage: result?.stage || stage,
      retryAfter:
        response.status === 429
          ? retryAfterSeconds(response.headers.get("Retry-After"))
          : undefined,
    },
  );
}

export function friendlyCheckoutError(error: unknown) {
  const detail = error as {
    message?: string;
    status?: number;
    stage?: string;
    retryAfter?: number;
  };
  if (detail?.status === 429) {
    return `La tienda está limitando temporalmente las solicitudes. Espera ${detail.retryAfter || 60} segundos antes de volver a intentar. Tus datos se conservan.`;
  }
  if (detail?.stage === "customer-data") {
    return "No pudimos guardar tus datos en la cuenta. El pago aún no se ha iniciado. Puedes desmarcar «Guardar esta información» e intentarlo nuevamente.";
  }
  const raw = String(detail?.message || "").toLowerCase();
  if (raw.includes("rut") || raw.includes("datos de facturación"))
    return detail.message!;
  if (raw.includes("stock") || raw.includes("existencia"))
    return "Uno de los productos ya no tiene stock suficiente. Revisa tu carrito antes de continuar.";
  if (/coupon|cupón|cupon/.test(raw))
    return "El cupón ya no es válido o no se puede aplicar a esta compra.";
  if (/nonce|cabecera|header/.test(raw))
    return "No pudimos validar la sesión del carrito. Recarga el checkout antes de volver a intentar.";
  if (/cart|carrito/.test(raw))
    return "Tu carrito cambió y necesitamos actualizarlo. Revisa los productos antes de continuar.";
  if (detail?.status && detail.status >= 500)
    return "La tienda no pudo confirmar el resultado de la solicitud de pago. Revisa tus pedidos antes de volver a intentar.";
  if (/payment|pago|gateway/.test(raw))
    return "No pudimos iniciar el pago. Revisa el medio de pago e inténtalo nuevamente.";
  return "No pudimos confirmar el resultado de esta solicitud. Revisa tus pedidos antes de volver a intentar.";
}
