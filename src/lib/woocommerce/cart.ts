import type { APIContext } from 'astro';
import { clearCartToken, getCartToken, wcFetch } from './client';

export async function getCart(ctx: APIContext) {
  ctx.locals.cartAttempted = true;
  const cart = (await wcFetch("cart", {}, ctx.cookies)).data;
  if (!cart || !Array.isArray(cart.items) || !cart.totals) {
    throw Object.assign(
      new Error("WooCommerce devolvió un carrito inválido."),
      { status: 502 },
    );
  }
  ctx.locals.cart = cart;
  if (ctx.locals.store) ctx.locals.store.cartCount = cart.items_count || 0;
  return cart;
}

/**
 * The Store API requires a valid Cart-Token (or Nonce) for cart mutations.
 * On a new browser session there is no token yet, so initialize the cart
 * first. The GET /cart response gives WooCommerce a chance to issue one.
 */
async function ensureCartToken(ctx: APIContext) {
  if (!getCartToken(ctx.cookies)) {
    await getCart(ctx);
  }
}

/**
 * Resolve global WooCommerce attribute values from their display names
 * to their actual term slugs. For example: "Rojo" -> "rojo".
 *
 * Store API requires global attributes to use the pa_ taxonomy as the
 * attribute name and the term slug as the value.
 */
const normalizeAttributeKey = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^attribute[_-]?/, '')
    .replace(/^pa[_-]?/, '')
    .replace(/[^a-z0-9]+/g, '');

const normalizeAttributeValue = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const parentAttributeAliases = (attribute: any) => {
  const taxonomy = String(attribute?.taxonomy || '');
  const slug = String(attribute?.slug || '');
  const name = String(attribute?.name || '');

  return [
    taxonomy,
    slug,
    name,
    taxonomy ? `attribute_${taxonomy}` : '',
    slug ? `attribute_${slug}` : ''
  ].filter(Boolean);
};

const attributeTerms = (attribute: any) => {
  if (Array.isArray(attribute?.terms) && attribute.terms.length) {
    return attribute.terms;
  }

  if (Array.isArray(attribute?.options)) {
    return attribute.options.map((value: unknown) => ({
      name: String(value),
      slug: String(value)
    }));
  }

  return [];
};

async function normalizeVariation(
  ctx: APIContext,
  productId: number,
  variation: { attribute: string; value: string }[]
) {
  if (!variation.length) return [];

  const product = (await wcFetch(`products/${productId}`, {}, ctx.cookies)).data;
  const attributes = Array.isArray(product?.attributes) ? product.attributes : [];

  return Promise.all(
    variation.map(async (item) => {
      const itemKey = normalizeAttributeKey(item.attribute);

      const productAttribute = attributes.find((attribute: any) =>
        parentAttributeAliases(attribute)
          .some((alias) => normalizeAttributeKey(alias) === itemKey)
      );

      if (!productAttribute) {
        return {
          attribute: item.attribute,
          value: item.value
        };
      }

      const taxonomy = String(productAttribute?.taxonomy || '');
      const isGlobal = Boolean(taxonomy && productAttribute?.id);
      let terms = attributeTerms(productAttribute);

      // Compatibilidad: si una integración no incluyó terms en Store API,
      // consultamos el endpoint de términos como fallback.
      if (isGlobal && !terms.length) {
        try {
          const response = (
            await wcFetch(
              `products/attributes/${productAttribute.id}/terms?per_page=100`,
              {},
              ctx.cookies
            )
          ).data;

          if (Array.isArray(response)) terms = response;
        } catch {
          // WooCommerce validará finalmente el valor si no podemos resolverlo.
        }
      }

      const normalizedValue = normalizeAttributeValue(item.value);
      const term = terms.find((candidate: any) =>
        normalizeAttributeValue(candidate?.name) === normalizedValue ||
        normalizeAttributeValue(candidate?.slug) === normalizedValue
      );

      if (isGlobal) {
        return {
          attribute: taxonomy,
          value: String(term?.slug || item.value)
        };
      }

      return {
        attribute: String(productAttribute?.name || productAttribute?.slug || item.attribute),
        value: String(term?.name || term?.slug || item.value)
      };
    })
  );
}

export async function addItem(
  ctx: APIContext,
  id: number,
  quantity: number,
  variation: { attribute: string; value: string }[] = []
) {
  if (!Number.isInteger(id) || id <= 0) {
    throw Object.assign(new Error('ID de producto inválido.'), { status: 400 });
  }

  if (!Number.isInteger(quantity) || quantity < 1) {
    throw Object.assign(new Error('La cantidad debe ser un entero mayor que 0.'), {
      status: 400
    });
  }

  await ensureCartToken(ctx);

  const normalizedVariation = await normalizeVariation(ctx, id, variation);

  const payload = {
    id,
    quantity,
    variation: normalizedVariation
  };

  try {
    return (
      await wcFetch(
        'cart/add-item',
        {
          method: 'POST',
          body: JSON.stringify(payload)
        },
        ctx.cookies
      )
    ).data;
  } catch (error: any) {
    // If the stored token expired/was invalid, start a fresh WooCommerce
    // cart session and retry exactly once.
    if (error?.status === 401 || error?.status === 403) {
      clearCartToken(ctx.cookies);
      await ensureCartToken(ctx);

      return (
        await wcFetch(
          'cart/add-item',
          {
            method: 'POST',
            body: JSON.stringify(payload)
          },
          ctx.cookies
        )
      ).data;
    }

    throw error;
  }
}

export async function updateItem(ctx: APIContext, key: string, quantity: number) {
  return (
    await wcFetch(
      'cart/update-item',
      {
        method: 'POST',
        body: JSON.stringify({ key, quantity })
      },
      ctx.cookies
    )
  ).data;
}

export async function removeItem(ctx: APIContext, key: string) {
  return (
    await wcFetch(
      'cart/remove-item',
      {
        method: 'POST',
        body: JSON.stringify({ key })
      },
      ctx.cookies
    )
  ).data;
}

export async function updateCustomer(
  ctx: APIContext,
  billing_address: any,
  shipping_address: any
) {
  return (
    await wcFetch(
      'cart/update-customer',
      {
        method: 'POST',
        body: JSON.stringify({ billing_address, shipping_address })
      },
      ctx.cookies
    )
  ).data;
}

export async function selectShippingRate(
  ctx: APIContext,
  package_id: number | string,
  rate_id: string
) {
  return (
    await wcFetch(
      'cart/select-shipping-rate',
      {
        method: 'POST',
        body: JSON.stringify({ package_id, rate_id })
      },
      ctx.cookies
    )
  ).data;
}


export async function clearCart(ctx: APIContext) {
  const cart = await getCart(ctx);
  const items = Array.isArray(cart?.items) ? cart.items : [];

  for (const item of items) {
    if (item?.key) {
      await removeItem(ctx, String(item.key));
    }
  }

  return getCart(ctx);
}

async function addSnapshotItems(ctx: APIContext, items: any[]) {
  let added = 0;

  for (const item of items) {
    const id = Number(item?.id || 0);
    const quantity = Math.max(1, Number(item?.quantity || 1));
    if (!id) continue;

    const variation = Array.isArray(item?.variation)
      ? item.variation.map((entry: any) => ({
          attribute: String(entry?.attribute || entry?.name || ''),
          value: String(entry?.value || '')
        })).filter((entry: any) => entry.attribute && entry.value)
      : [];

    try {
      await addItem(ctx, id, quantity, variation);
      added++;
    } catch (error: any) {
      // Un producto agotado o retirado no debe impedir recuperar los demás.
      console.error('Cart item not restored', { id, status: error?.status, code: error?.code });
    }
  }

  return added;
}

/** Reemplaza el carrito. Si no se puede agregar nada, conserva el que había. */
export async function restoreCartSnapshot(ctx: APIContext, items: any[] = []) {
  const previous = (await getCart(ctx)).items;
  await clearCart(ctx);

  const added = await addSnapshotItems(ctx, items);
  if (!added) {
    await addSnapshotItems(ctx, previous);
    throw Object.assign(
      new Error('Los productos de este carrito ya no están disponibles.'),
      { status: 409 }
    );
  }

  await getCart(ctx);
  return { missing: items.length - added };
}


export async function applyCoupon(ctx: APIContext, code: string) {
  const cleanCode = String(code || '').trim();
  if (!cleanCode) {
    throw Object.assign(new Error('Ingresa un código de cupón.'), { status: 400 });
  }

  await ensureCartToken(ctx);

  return (
    await wcFetch(
      'cart/apply-coupon',
      {
        method: 'POST',
        body: JSON.stringify({ code: cleanCode })
      },
      ctx.cookies
    )
  ).data;
}

export async function removeCoupon(ctx: APIContext, code: string) {
  const cleanCode = String(code || '').trim();
  if (!cleanCode) {
    throw Object.assign(new Error('Cupón inválido.'), { status: 400 });
  }

  return (
    await wcFetch(
      'cart/remove-coupon',
      {
        method: 'POST',
        body: JSON.stringify({ code: cleanCode })
      },
      ctx.cookies
    )
  ).data;
}
