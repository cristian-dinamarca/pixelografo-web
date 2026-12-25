import type { APIRoute } from "astro";
import { getCart } from "../../lib/woocommerce/cart";
import { getSessionToken } from "../../lib/auth/session";

export const prerender = false;

const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(/\/$/, "");

function snapshotCart(cart: any) {
  return (Array.isArray(cart?.items) ? cart.items : []).map((item: any) => ({
    id: Number(item?.id || 0),
    quantity: Number(item?.quantity || 1),
    name: String(item?.name || ""),
    variation: Array.isArray(item?.variation)
      ? item.variation.map((entry: any) => ({
          attribute: String(entry?.attribute || entry?.name || ""),
          value: String(entry?.value || ""),
        }))
      : [],
    image: item?.images?.[0]?.thumbnail || item?.images?.[0]?.src || "",
    price: item?.prices?.price || "",
  }));
}

async function wpRequest(
  ctx: Parameters<APIRoute>[0],
  path: string,
  body: any,
) {
  const token = getSessionToken(ctx.cookies);
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${base}/wp-json/astro/v1/${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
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
    throw Object.assign(
      new Error(data?.message || "No fue posible guardar el checkout."),
      { status: response.status },
    );
  }

  return data;
}

export const POST: APIRoute = async (ctx) => {
  try {
    const body = await ctx.request.json();
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();

    if (!email || !email.includes("@")) {
      return Response.json(
        { ok: false, error: "Correo electrónico inválido." },
        { status: 400 },
      );
    }

    const cart = await getCart(ctx);
    const data = await wpRequest(ctx, "checkout-session", {
      token: String(body?.token || ""),
      email,
      billing:
        body?.billing && typeof body.billing === "object" ? body.billing : {},
      cart: snapshotCart(cart),
    });

    return Response.json({ ok: true, data });
  } catch (error: any) {
    return Response.json(
      {
        ok: false,
        error: error?.message || "No fue posible guardar el checkout.",
      },
      { status: error?.status || 500 },
    );
  }
};

export const PUT: APIRoute = async (ctx) => {
  try {
    const body = await ctx.request.json();
    const data = await wpRequest(ctx, "checkout-session/submitted", {
      token: String(body?.token || ""),
      order_id: Number(body?.order_id || 0),
    });

    return Response.json({ ok: true, data });
  } catch (error: any) {
    return Response.json(
      {
        ok: false,
        error: error?.message || "No fue posible actualizar el checkout.",
      },
      { status: error?.status || 500 },
    );
  }
};
