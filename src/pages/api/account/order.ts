export const prerender = false;
import type { APIRoute } from "astro";
import { order } from "../../../lib/auth/session";

export const GET: APIRoute = async (ctx) => {
  const id = Number(ctx.url.searchParams.get("id") || 0);
  if (!id)
    return Response.json(
      { ok: false, error: "Pedido inválido." },
      { status: 400 },
    );
  try {
    return Response.json({ ok: true, data: await order(ctx, id) });
  } catch (error: any) {
    return Response.json(
      { ok: false, error: error?.message || "No se pudo cargar el pedido." },
      { status: error?.status || 500 },
    );
  }
};
