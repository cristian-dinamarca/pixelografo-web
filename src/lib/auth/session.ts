import type { APIContext } from "astro";
import { retryAfterSeconds } from "../retry-after";

const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(/\/$/, "");
const COOKIE = "astro_session";
const MAX_AGE = 60 * 60 * 24 * 365;

function apiUrl(path: string) {
  return `${base}/wp-json/astro/v1/${path.replace(/^\//, "")}`;
}

export function getSessionToken(cookies: APIContext["cookies"]) {
  return cookies.get(COOKIE)?.value;
}

export function setSessionToken(cookies: APIContext["cookies"], token: string) {
  cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export function clearSessionToken(cookies: APIContext["cookies"]) {
  // Expira explícitamente la cookie en la misma ruta usada al crearla.
  // Esto evita que una sesión vieja provoque bucles login <-> mi-cuenta.
  cookies.set(COOKIE, "", {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

async function request<T = any>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  if (!base) throw new Error("PUBLIC_WOOCOMMERCE_URL no está configurada.");
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    cache: "no-store",
    // Reads must not hang the page. Writes are never cut: they may have succeeded.
    signal: init.method ? undefined : AbortSignal.timeout(8000),
  });
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const error = new Error(
      response.status === 429
        ? "La verificación está temporalmente limitada. Espera un momento antes de volver a intentarlo."
        : data?.message || `Error de autenticación (${response.status}).`,
    ) as Error & {
      status?: number;
      code?: string;
      data?: unknown;
      retryAfter?: number;
    };
    if (response.status === 429)
      error.retryAfter = retryAfterSeconds(response.headers.get("Retry-After"));
    error.status = response.status;
    error.code = data?.code;
    error.data = data;
    throw error;
  }
  return data as T;
}

export async function requestEmailCode(email: string, existingOnly = false) {
  return request<{ success: boolean; message: string; exists?: boolean }>(
    "auth/code/request",
    {
      method: "POST",
      body: JSON.stringify({ email, existing_only: existingOnly }),
    },
  );
}

export async function verifyEmailCode(
  ctx: APIContext,
  email: string,
  code: string,
) {
  const data = await request<{ user: any; session_token: string }>(
    "auth/code/verify",
    {
      method: "POST",
      body: JSON.stringify({ email, code }),
    },
  );
  setSessionToken(ctx.cookies, data.session_token);
  return data.user;
}

export async function logout(ctx: APIContext) {
  const token = getSessionToken(ctx.cookies);
  if (token) {
    try {
      await request("auth/logout", { method: "POST" }, token);
    } catch {}
  }
  clearSessionToken(ctx.cookies);
}

export async function me(ctx: APIContext) {
  const token = getSessionToken(ctx.cookies);
  if (!token) return null;
  try {
    return await request("auth/me", {}, token);
  } catch (error: any) {
    if (error?.status === 401) clearSessionToken(ctx.cookies);
    return null;
  }
}

export async function updateProfile(
  ctx: APIContext,
  payload: Record<string, unknown>,
) {
  const token = getSessionToken(ctx.cookies);
  if (!token)
    throw Object.assign(new Error("No autenticado."), { status: 401 });
  return request(
    "auth/profile",
    { method: "PUT", body: JSON.stringify(payload) },
    token,
  );
}

export async function updateAddresses(
  ctx: APIContext,
  payload: Record<string, unknown>,
) {
  const token = getSessionToken(ctx.cookies);
  if (!token)
    throw Object.assign(new Error("No autenticado."), { status: 401 });
  return request(
    "auth/addresses",
    { method: "PUT", body: JSON.stringify(payload) },
    token,
  );
}

export async function orders(ctx: APIContext, page = 1, perPage = 10) {
  const token = getSessionToken(ctx.cookies);
  if (!token)
    throw Object.assign(new Error("No autenticado."), { status: 401 });
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.min(20, Math.max(1, Number(perPage) || 10));
  return request(
    `auth/orders?page=${safePage}&per_page=${safePerPage}`,
    {},
    token,
  );
}

export async function order(ctx: APIContext, id: number) {
  const token = getSessionToken(ctx.cookies);
  if (!token)
    throw Object.assign(new Error("No autenticado."), { status: 401 });
  return request(`auth/orders/${id}`, {}, token);
}

export async function guestOrder(id: number, orderKey: string) {
  if (!id || !orderKey)
    throw Object.assign(new Error("Pedido inválido."), { status: 400 });
  return request(
    `guest/orders/${id}?order_key=${encodeURIComponent(orderKey)}`,
    {},
  );
}

export async function payGuestOrder(
  id: number,
  orderKey: string,
  payload: Record<string, unknown> = {},
) {
  if (!id || !orderKey)
    throw Object.assign(new Error("Pedido inválido."), { status: 400 });
  return request(`guest/orders/${id}/pay`, {
    method: "POST",
    body: JSON.stringify({ ...payload, order_key: orderKey }),
  });
}

export async function payOrder(
  ctx: APIContext,
  id: number,
  payload: Record<string, unknown> = {},
) {
  const token = getSessionToken(ctx.cookies);
  if (!token)
    throw Object.assign(new Error("No autenticado."), { status: 401 });

  return request(
    `auth/orders/${id}/pay`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function claimOrder(
  ctx: APIContext,
  orderId: number,
  orderKey: string,
) {
  const token = getSessionToken(ctx.cookies);
  if (!token) return null;
  try {
    return await request(
      "auth/orders/claim",
      {
        method: "POST",
        body: JSON.stringify({ order_id: orderId, order_key: orderKey }),
      },
      token,
    );
  } catch {
    return null;
  }
}
