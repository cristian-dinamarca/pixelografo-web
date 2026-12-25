import type { APIRoute } from "astro";
import { verifyEmailCode } from "../../../../lib/auth/session";

export const prerender = false;

function safeRedirect(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//"))
    return "/mi-cuenta";
  return value;
}

export const POST: APIRoute = async (ctx) => {
  const contentType = ctx.request.headers.get("content-type") || "";
  const wantsHtml =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  let email = "";
  let code = "";
  let redirect = "/mi-cuenta";

  try {
    if (wantsHtml) {
      const form = await ctx.request.formData();
      email = String(form.get("email") || "")
        .trim()
        .toLowerCase();
      code = String(form.get("code") || "").replace(/\D/g, "");
      redirect = safeRedirect(String(form.get("redirect") || ""));
    } else {
      const body = await ctx.request.json();
      email =
        typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
      redirect = safeRedirect(
        typeof body?.redirect === "string" ? body.redirect : null,
      );
    }

    if (!email || !/^\d{6}$/.test(code)) {
      if (wantsHtml) {
        const url = new URL("/login", ctx.url);
        url.searchParams.set("redirect", redirect);
        url.searchParams.set("error", "codigo-invalido");
        return ctx.redirect(url.pathname + url.search, 303);
      }
      return Response.json(
        { ok: false, error: "Código inválido." },
        { status: 400 },
      );
    }

    const user = await verifyEmailCode(ctx, email, code);

    if (wantsHtml) {
      return ctx.redirect(redirect, 303);
    }

    return Response.json({ ok: true, user, redirect });
  } catch (error: any) {
    if (wantsHtml) {
      const url = new URL("/login", ctx.url);
      url.searchParams.set("redirect", redirect);
      url.searchParams.set("error", "codigo-invalido");
      return ctx.redirect(url.pathname + url.search, 303);
    }

    return Response.json(
      {
        ok: false,
        error: error?.message || "El código no es válido o expiró.",
      },
      { status: error?.status || 401 },
    );
  }
};
