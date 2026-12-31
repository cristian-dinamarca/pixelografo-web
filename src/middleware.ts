import { defineMiddleware } from "astro:middleware";
import { me } from "@/lib/auth/session";
import { getCart } from "@/lib/woocommerce/cart";
import { isCrossSiteMutation } from "@/lib/privacy-security";

import {
  ACCESS_COOKIE,
  hasSiteAccess,
  siteAccessIsEnabled,
} from "@/lib/site-access";

export const onRequest = defineMiddleware(async (context, next) => {
  const accessPassword = process.env.SITE_ACCESS_PASSWORD || "";
  const pathname = context.url.pathname.replace(/\/+$/, "") || "/";
  const accessEnabled = siteAccessIsEnabled(accessPassword);
  if (
    accessEnabled &&
    pathname !== "/acceso" &&
    pathname !== "/api/health" &&
    !hasSiteAccess(context.cookies.get(ACCESS_COOKIE)?.value, accessPassword)
  ) {
    const headers = {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    };
    if (pathname.startsWith("/api/")) {
      return Response.json(
        { ok: false, error: "Introduce la contraseña para acceder al sitio." },
        { status: 401, headers },
      );
    }
    const destination =
      "/acceso?next=" +
      encodeURIComponent(context.url.pathname + context.url.search);
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: destination },
    });
  }
  if (
    (context.url.pathname.startsWith("/api/") || pathname === "/acceso") &&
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
    if (accessEnabled || pathname === "/acceso") {
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
    response.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
    if (context.url.protocol === "https:")
      response.headers.set("Strict-Transport-Security", "max-age=15552000");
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

  // Cart/checkout load their own cart; success explicitly starts an empty one.
  const loadsCart =
    !/^\/(?:carrito|checkout)(?:\/|$)/.test(context.url.pathname) &&
    !/^\/pago\/exito\/?$/.test(context.url.pathname);
  const [user, cart] = await Promise.all([
    me(context).catch(() => null),
    loadsCart ? getCart(context).catch(() => null) : null,
  ]);
  const loggedIn = !!user;
  const cartCount = cart?.items_count || 0;
  context.locals.store = { loggedIn, cartCount };

  const response = await respond();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
