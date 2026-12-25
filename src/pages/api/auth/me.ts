import type { APIRoute } from "astro";
import { me } from "../../../lib/auth/session";

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const user = await me(ctx);

  return Response.json(
    { authenticated: !!user, user },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
        Expires: "0",
      },
    },
  );
};
