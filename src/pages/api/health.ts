import type { APIRoute } from "astro";
export const prerender = false;

// Liveness only: independent of WooCommerce availability and customer sessions.
export const GET: APIRoute = () => Response.json({ status: "ok" });
