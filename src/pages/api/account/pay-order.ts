export const prerender = false;

import type { APIRoute } from "astro";
import { payOrder, payGuestOrder } from "../../../lib/auth/session";

export const POST: APIRoute = async (ctx) => {
  try {
    const body = await ctx.request.json();
    const orderId = Number(body?.order_id || 0);

    if (!orderId) {
      return Response.json(
        { ok: false, error: "Pedido inválido." },
        { status: 400 },
      );
    }

    const orderKey = String(body?.order_key || "").trim();
    const payload = {
      billing_address: body?.billing_address || {},
      shipping_address: body?.shipping_address || {},
      fiscal_document: body?.fiscal_document || { type: "boleta" },
      payment_method: String(body?.payment_method || ""),
    };

    const data = orderKey
      ? await payGuestOrder(orderId, orderKey, payload)
      : await payOrder(ctx, orderId, payload);

    return Response.json({ ok: true, data });
  } catch (error: any) {
    console.error("API pagar pedido existente:", error);

    return Response.json(
      {
        ok: false,
        error: error?.message || "No pudimos iniciar el pago.",
      },
      {
        status: Number(error?.status || 400),
        headers: {
          "Cache-Control": "private, no-store",
          ...(error?.status === 429
            ? { "Retry-After": String(error.retryAfter || 60) }
            : {}),
        },
      },
    );
  }
};
