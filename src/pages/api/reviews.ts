import type { APIRoute } from "astro";
import { getSessionToken } from "../../lib/auth/session";

export const prerender = false;

const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(/\/$/, "");

export const POST: APIRoute = async (ctx) => {
  try {
    const token = getSessionToken(ctx.cookies);
    if (!token) {
      return Response.json(
        { ok: false, error: "Debes iniciar sesión para escribir una reseña." },
        { status: 401 },
      );
    }

    const form = await ctx.request.formData();
    const response = await fetch(`${base}/wp-json/astro/v1/reviews`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      body: form,
      cache: "no-store",
    });

    const text = await response.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }

    if (!response.ok) {
      return Response.json(
        {
          ok: false,
          error: data?.message || "No fue posible enviar la reseña.",
        },
        { status: response.status },
      );
    }

    return Response.json({ ok: true, ...data });
  } catch (error: any) {
    return Response.json(
      {
        ok: false,
        error: error?.message || "No fue posible enviar la reseña.",
      },
      { status: 500 },
    );
  }
};
