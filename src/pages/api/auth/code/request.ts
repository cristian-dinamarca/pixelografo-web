import type { APIRoute } from "astro";
import { requestEmailCode } from "../../../../lib/auth/session";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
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
