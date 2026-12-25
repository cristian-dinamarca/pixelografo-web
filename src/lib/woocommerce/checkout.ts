import type { APIContext } from 'astro';
import { retryAfterSeconds } from '../retry-after';
import { clearCartNonce, wcFetch } from './client';

export async function getCheckout(ctx: APIContext) {
  return (await wcFetch('checkout', {}, ctx.cookies)).data;
}

export async function recoverCheckoutSession(ctx: APIContext) {
  // El Cart-Token representa el carrito y se conserva.
  // El Nonce sí puede quedar obsoleto después de salir hacia un gateway.
  clearCartNonce(ctx.cookies);

  // GET /cart no necesita un nonce para consultar el carrito mediante
  // Cart-Token y permite que WooCommerce entregue uno nuevo.
  const cartResponse = await wcFetch('cart', {}, ctx.cookies);

  // El Cart response anterior contiene payment_methods/payment_requirements.
  // Pedimos además checkout para recuperar el estado/direcciones de la orden
  // de checkout, pero los gateways se leerán del carrito.
  const checkoutResponse = await wcFetch('checkout', {}, ctx.cookies);

  return {
    cart: cartResponse.data,
    checkout: checkoutResponse.data
  };
}

export async function updateCheckout(ctx: APIContext, payload: unknown) {
  return (await wcFetch('checkout', {
    method: 'PUT',
    body: JSON.stringify(payload)
  }, ctx.cookies)).data;
}

export async function processCheckout(ctx: APIContext, payload: unknown) {
  return (await wcFetch('checkout', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, ctx.cookies)).data;
}


export async function saveOrderFiscalData(
  orderId: number,
  orderKey: string,
  fiscalDocument: any,
  billingAddress: any,
  shippingAddress: any
) {
  const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || '').replace(/\/$/, '');

  if (!base || !orderId || !orderKey) {
    throw Object.assign(
      new Error('No fue posible asociar los datos tributarios a la orden.'),
      { status: 500 }
    );
  }

  const response = await fetch(`${base}/wp-json/astro/v1/order-fiscal-data`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      order_id: orderId,
      order_key: orderKey,
      fiscal_document: fiscalDocument,
      billing_address: billingAddress,
      shipping_address: shippingAddress
    })
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data?.ok) {
    throw Object.assign(
      new Error(data?.message || 'No fue posible guardar los datos tributarios.'),
      { status: response.ok ? 502 : response.status, data, retryAfter: response.status === 429 ? retryAfterSeconds(response.headers.get("Retry-After")) : undefined }
    );
  }

  return data;
}
