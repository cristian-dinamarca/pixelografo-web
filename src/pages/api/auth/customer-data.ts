import type { APIRoute } from "astro";
import { me, updateProfile, updateAddresses } from "../../../lib/auth/session";

export const prerender = false;

export const PUT: APIRoute = async (ctx) => {
  try {
    const body = await ctx.request.json();
    const section =
      body?.section === "personal" || body?.section === "address"
        ? body.section
        : "all";

    const current = await me(ctx);
    if (!current) {
      return Response.json(
        { ok: false, error: "No autenticado." },
        { status: 401 },
      );
    }

    let user = current;

    if (section === "personal" || section === "all") {
      const personal =
        body?.personal && typeof body.personal === "object"
          ? body.personal
          : {};

      user = await updateProfile(ctx, {
        first_name: String(personal.first_name ?? current.first_name ?? ""),
        last_name: String(personal.last_name ?? current.last_name ?? ""),
        // The checkout contact email never replaces the account email. Changing
        // it is only possible from the profile, with a code sent to the new one.
        email: String(
          (section === "personal" && personal.email) || current.email || "",
        ),
        email_code: String(personal.email_code ?? ""),
        phone: String(personal.phone ?? current.billing?.phone ?? ""),
      });
    }

    if (section === "address" || section === "all") {
      const address =
        body?.address && typeof body.address === "object" ? body.address : {};

      const shared = {
        company: "",
        address_1: String(
          address.address_1 ?? current.billing?.address_1 ?? "",
        ),
        address_2: String(
          address.address_2 ?? current.billing?.address_2 ?? "",
        ),
        city: String(address.city ?? current.billing?.city ?? ""),
        state: String(address.state ?? current.billing?.state ?? ""),
        postcode: "",
        country: String(address.country ?? current.billing?.country ?? "CL"),
      };

      user = await updateAddresses(ctx, {
        billing: shared,
        shipping: shared,
      });
    }

    return Response.json({ ok: true, user });
  } catch (error: any) {
    return Response.json(
      {
        ok: false,
        code: error?.code || null,
        error: error?.message || "No fue posible guardar tus datos.",
      },
      {
        status: error?.status || 400,
        headers: {
          "Cache-Control": "private, no-store",
          ...(error?.status === 429
            ? { "Retry-After": String(error.retryAfter || 60) }
            : {}),
        },
      },
    );
  }
};
