/** Site name. Appended to every page title and used as `og:site_name`. */
export const SITE_NAME = "Pixelógrafo";
/** Fallback meta description for pages that don't set their own. */
export const SITE_DESCRIPTION = "Descubre los productos de Pixelógrafo.";
/** Canonical origin. Resolves canonical URLs, social images, and the sitemap. */
export const SITE_URL =
  import.meta.env.PUBLIC_SITE_URL || "http://localhost:4321";
/** BCP 47 locale tag used to format dates and numbers. */
export const SITE_LOCALE = "es-CL";
/** Routes excluded from search and the sitemap. Surrounding slashes are ignored. */
export const NOINDEX_ROUTES: string[] = [
  "/404",
  "/acceso",
  "/login",
  "/registro",
  "/carrito",
  "/checkout",
  "/mi-cuenta",
  "/pago",
  "/example-components",
];
