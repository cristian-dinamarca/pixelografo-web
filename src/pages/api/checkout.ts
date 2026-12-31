import type { APIRoute } from "astro";
import {
  getCheckout,
  updateCheckout,
  processCheckout,
  saveOrderFiscalData,
} from "../../lib/woocommerce/checkout";
import { claimOrder } from "../../lib/auth/session";

function bad(error: any, stage = "checkout", order?: any) {
  console.error("Checkout request failed", {
    stage,
    status: error?.status,
    code: error?.code,
  });
  return Response.json(
    {
      ok: false,
      error: error?.message || "Error de checkout.",
      code: error?.code || null,
      data: error?.data ?? null,
      stage,
      ...(order?.order_id
        ? { order: { id: order.order_id, key: order.order_key || "" } }
        : {}),
    },
    {
      status: error?.status || 500,
      headers: {
        "Cache-Control": "private, no-store",
        ...(error?.status === 429
          ? { "Retry-After": String(error.retryAfter || 60) }
          : {}),
      },
    },
  );
}

function normalizeCheckoutIntent(body: any) {
  const fiscal = body?.fiscal_document || { type: "boleta" };
  const type = fiscal?.type === "factura" ? "factura" : "boleta";

  // Astro no decide qué dirección debe copiarse sobre cuál. Solo envía
  // Entrega, Facturación y la intención del checkbox por separado.
  const requestedUseShipping =
    fiscal?.use_shipping_as_billing === true ||
    fiscal?.use_shipping_address === true;

  const useShippingAsBilling = type === "boleta" ? true : requestedUseShipping;

  return {
    ...body,
    billing_address: { ...(body?.billing_address || {}) },
    shipping_address: { ...(body?.shipping_address || {}) },
    fiscal_document: {
      ...fiscal,
      type,
      use_shipping_as_billing: useShippingAsBilling,
      use_shipping_address: useShippingAsBilling,
    },
  };
}

export const GET: APIRoute = async (ctx) => {
  try {
    return Response.json({ ok: true, data: await getCheckout(ctx) });
  } catch (error) {
    return bad(error);
  }
};

export const PUT: APIRoute = async (ctx) => {
  try {
    return Response.json({
      ok: true,
      data: await updateCheckout(ctx, await ctx.request.json()),
    });
  } catch (error) {
    return bad(error);
  }
};

export const POST: APIRoute = async (ctx) => {
  let stage = "checkout";
  let order: any;
  try {
    const rawBody = await ctx.request.json();
    const normalizedBody = normalizeCheckoutIntent(rawBody);
    const fiscalDocument = normalizedBody.fiscal_document;

    // Esta es la única normalización de direcciones antes de crear/procesar
    // la orden. Store API recibe billing y shipping ya definitivos.
    const checkoutPayload = { ...normalizedBody };
    delete checkoutPayload.fiscal_document;

    const data = await processCheckout(ctx, checkoutPayload);
    order = data;

    if (data?.order_id) {
      // Crear la orden NO significa que el pago haya terminado.
      // Conservamos Cart-Token y Nonce durante el flujo del gateway para que
      // una cancelación, rechazo o retorno permita reintentar el checkout.
      await claimOrder(
        ctx,
        Number(data.order_id),
        String(data.order_key || ""),
      );

      stage = "fiscal-data";
      await saveOrderFiscalData(
        Number(data.order_id),
        String(data?.order_key || ""),
        fiscalDocument,
        checkoutPayload.billing_address,
        checkoutPayload.shipping_address,
      );
    }

    return Response.json({ ok: true, data });
  } catch (error) {
    return bad(error, stage, order);
  }
};
