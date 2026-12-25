import { defineMiddleware } from "astro:middleware";
import { me } from "@/lib/auth/session";
import { getCart } from "@/lib/woocommerce/cart";
import { isCrossSiteMutation } from "@/lib/privacy-security";

export const onRequest = defineMiddleware(async (context, next) => {
  if (
    context.url.pathname.startsWith("/api/") &&
    isCrossSiteMutation(context.request, import.meta.env.PUBLIC_SITE_URL)
  ) {
    return Response.json(
      { ok: false, error: "La solicitud debe enviarse desde esta tienda." },
      {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
  const respond = async () => {
    const response = await next();
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    if (context.url.pathname.startsWith("/api/"))
      response.headers.set("Cache-Control", "private, no-store");
    if (
      /^\/(?:checkout|mi-cuenta|pago|api)(?:\/|$)/.test(context.url.pathname)
    ) {
      response.headers.set("Referrer-Policy", "no-referrer");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return response;
  };

  if (
    /^\/api\/(?:cart|checkout|checkout-session)(?:\/|$)/.test(
      context.url.pathname,
    )
  ) {
    const response = await respond();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  const isStorePage =
    /^\/(?:$|tienda(?:\/|$)|producto\/|categoria\/|carrito(?:\/|$)|checkout(?:\/|$)|login(?:\/|$)|registro(?:\/|$)|mi-cuenta(?:\/|$)|pago\/)/.test(
      context.url.pathname,
    );
  if (!isStorePage) return respond();

  let loggedIn = false;
  let cartCount = 0;
  try {
    loggedIn = !!(await me(context));
  } catch {}
  // Cart/checkout load their own cart; success explicitly starts an empty one.
  if (
    !/^\/(?:carrito|checkout)(?:\/|$)/.test(context.url.pathname) &&
    !/^\/pago\/exito\/?$/.test(context.url.pathname)
  ) {
    try {
      cartCount = (await getCart(context))?.items_count || 0;
    } catch {}
  }
  context.locals.store = { loggedIn, cartCount };

  const response = await respond();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
