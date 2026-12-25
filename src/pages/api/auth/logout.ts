import type { APIRoute } from "astro";
import { logout } from "../../../lib/auth/session";
export const prerender = false;
export const POST: APIRoute = async (ctx) => {
  await logout(ctx);
  return Response.json({ ok: true });
};
