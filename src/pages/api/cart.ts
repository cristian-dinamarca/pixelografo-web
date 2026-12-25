export const prerender = false;

import type { APIRoute } from "astro";

import {
  addItem,
  applyCoupon,
  getCart,
  removeCoupon,
  removeItem,
  selectShippingRate,
  updateCustomer,
  updateItem,
} from "../../lib/woocommerce/cart";
import { getStoreSettings } from "../../lib/store-settings";

function errorResponse(error: any) {
  const status =
    Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status <= 599
      ? error.status
      : 500;

  return Response.json(
    {
      ok: false,
      error: error?.message || "Error de WooCommerce.",
      code: error?.code || null,
      data: error?.data ?? null,
      details: error?.responseBody ?? null,
    },
    { status },
  );
}

async function withStoreSettings(data: any) {
  const settings = await getStoreSettings();
  if (data && typeof data === "object") {
    data.coupons_enabled = settings.coupons_enabled;
  }
  return data;
}

export const GET: APIRoute = async (ctx) => {
  try {
    const data = await withStoreSettings(await getCart(ctx));

    return Response.json({
      ok: true,
      data,
    });
  } catch (error) {
    return errorResponse(error);
  }
};

export const POST: APIRoute = async (ctx) => {
  try {
    /*
     * NO validar Content-Type aquí.
     *
     * Astro/dev server puede alterar cómo llega el header dependiendo
     * del adaptador/runtime. Lo importante es que el body sea JSON.
     */
    let body: any;

    try {
      body = await ctx.request.json();
    } catch (error) {
      console.error("No se pudo leer JSON:", error);

      return Response.json(
        {
          ok: false,
          error: "El body de la petición no contiene JSON válido.",
        },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return Response.json(
        {
          ok: false,
          error: "Body inválido.",
        },
        { status: 400 },
      );
    }

    let data;

    switch (body.action) {
      case "add": {
        const id = Number(body.id);
        const quantity = Number(body.quantity ?? 1);

        const variation = Array.isArray(body.variation) ? body.variation : [];

        data = await addItem(ctx, id, quantity, variation);

        break;
      }

      case "update": {
        data = await updateItem(
          ctx,
          String(body.key || ""),
          Number(body.quantity),
        );

        break;
      }

      case "remove": {
        data = await removeItem(ctx, String(body.key || ""));

        break;
      }

      case "customer": {
        data = await updateCustomer(
          ctx,
          body.billing_address || {},
          body.shipping_address || {},
        );

        break;
      }

      case "shipping": {
        data = await selectShippingRate(
          ctx,
          body.package_id,
          String(body.rate_id || ""),
        );

        break;
      }

      case "coupon-apply": {
        data = await applyCoupon(ctx, String(body.code || ""));
        break;
      }

      case "coupon-remove": {
        data = await removeCoupon(ctx, String(body.code || ""));
        break;
      }

      default:
        return Response.json(
          {
            ok: false,
            error: `Acción de carrito desconocida: ${String(body.action)}`,
          },
          { status: 400 },
        );
    }

    data = await withStoreSettings(data);

    return Response.json({
      ok: true,
      data,
    });
  } catch (error) {
    console.error("API /api/cart:", error);

    return errorResponse(error);
  }
};
