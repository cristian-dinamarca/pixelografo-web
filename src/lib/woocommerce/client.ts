import type { APIContext } from 'astro';
import { retryAfterSeconds } from '../retry-after';

const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || '').replace(/\/$/, '');

export function wcUrl(path: string) {
  return `${base}/wp-json/wc/store/v1/${path.replace(/^\//, '')}`;
}

/**
 * Cart Token
 */
export function getCartToken(cookies: APIContext['cookies']) {
  return cookies.get('wc_cart_token')?.value;
}

export function setCartToken(
  cookies: APIContext['cookies'],
  token: string
) {
  cookies.set('wc_cart_token', token, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30
  });
}

export function clearCartToken(cookies: APIContext['cookies']) {
  cookies.delete('wc_cart_token', {
    path: '/'
  });
}

/**
 * WooCommerce Store API Nonce
 */
export function getCartNonce(cookies: APIContext['cookies']) {
  return cookies.get('wc_store_nonce')?.value;
}

export function setCartNonce(
  cookies: APIContext['cookies'],
  nonce: string
) {
  cookies.set('wc_store_nonce', nonce, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24
  });
}

export function clearCartNonce(cookies: APIContext['cookies']) {
  cookies.delete('wc_store_nonce', {
    path: '/'
  });
}

/**
 * WooCommerce Store API request
 */
export async function wcFetch(
  path: string,
  init: RequestInit = {},
  cookies?: APIContext['cookies']
) {
  if (!base) {
    throw new Error(
      'PUBLIC_WOOCOMMERCE_URL no está configurada.'
    );
  }

  const headers = new Headers(init.headers);

  headers.set('Accept', 'application/json');

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  /**
   * Cart Token
   */
  const token = cookies
    ? getCartToken(cookies)
    : undefined;

  if (token) {
    headers.set('Cart-Token', token);
  }

  /**
   * Store API Nonce
   */
  const nonce = cookies
    ? getCartNonce(cookies)
    : undefined;

  if (nonce) {
    headers.set('Nonce', nonce);
  }

  const method = (init.method || 'GET').toUpperCase();
  const url = new URL(wcUrl(path));
  const isCartRequest = /^(?:cart|checkout)(?:\/|\?|$)/.test(path.replace(/^\//, ''));

  // Some origin caches serve Store API responses without varying on Cart-Token,
  // even when WooCommerce sends no-store. Never reuse their cached GET URL.
  if (isCartRequest) {
    headers.set('Cache-Control', 'no-cache, no-store');
    if (method === 'GET') url.searchParams.set('_wc_request', crypto.randomUUID());
  }

  const response = await fetch(url.toString(), {
    ...init,
    headers,
    cache: 'no-store',
    // Las lecturas no deben colgar la página. Una escritura no se corta: pudo completarse.
    signal: method === 'GET' ? AbortSignal.timeout(8000) : undefined
  });

  /**
   * WooCommerce may issue a new Cart-Token.
   */
  const newToken = response.headers.get('Cart-Token');

  /**
   * WooCommerce may issue a new Store API Nonce.
   */
  const newNonce = response.headers.get('Nonce');

  const text = await response.text();

  let data: any = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const error = new Error(
      data?.message ||
        `WooCommerce respondió HTTP ${response.status}.`
    ) as Error & {
      status?: number;
      code?: string;
      data?: unknown;
      responseBody?: unknown;
      retryAfter?: number;
    };

    error.status = response.status;
    if (response.status === 429) error.retryAfter = retryAfterSeconds(response.headers.get('Retry-After'));
    error.code = data?.code;
    error.data = data?.data;
    error.responseBody = data;

    throw error;
  }

  // Only successful cart/checkout responses may update session credentials.
  if (isCartRequest && cookies) {
    if (newToken && newToken !== token) setCartToken(cookies, newToken);
    if (newNonce && newNonce !== nonce) setCartNonce(cookies, newNonce);
  }

  return {
    data,
    headers: response.headers,
    status: response.status
  };
}
