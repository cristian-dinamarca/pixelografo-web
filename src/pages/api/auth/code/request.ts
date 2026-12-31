import type { APIRoute } from "astro";
import { requestEmailCode } from "../../../../lib/auth/session";
import { createRateLimiter } from "../../../../lib/rate-limit";

// WordPress sees every visitor as this server, so each one is limited here.
const retryAfterFor = createRateLimiter(20, 15 * 60 * 1000);

export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    const wait = retryAfterFor(clientAddress);
    if (wait)
      throw Object.assign(
        new Error(
          "La verificación está temporalmente limitada. Espera unos minutos antes de volver a intentarlo.",
        ),
        { status: 429, retryAfter: wait },
      );
    const body = await request.json();
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email) {
      return Response.json(
        { ok: false, error: "Ingresa tu correo electrónico." },
        { status: 400 },
      );
    }

    const result = await requestEmailCode(email, body?.existing_only === true);

    return Response.json(
      {
        ok: true,
        exists: typeof result?.exists === "boolean" ? result.exists : null,
        message: result?.message || "Te enviamos un código de 6 dígitos.",
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      },
    );
  } catch (error: any) {
    return Response.json(
      {
        ok: false,
        code: error?.code || "astro_email_code_error",
        error: error?.message || "No fue posible enviar el código.",
      },
      {
        status: error?.status || 500,
        headers: {
          ...(error?.status === 429
            ? { "Retry-After": String(error.retryAfter || 60) }
            : {}),
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      },
    );
  }
};
