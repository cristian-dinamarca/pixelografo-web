import type { APIContext } from "astro";
import { wcFetch } from "./client";

/**
 * Store API actual expone los valores de atributos del producto padre en
 * `terms`. Versiones anteriores/integraciones pueden seguir entregando
 * `options`, por lo que conservamos ambos y generamos `options` como vista
 * compatible para los componentes existentes.
 */
export function getStoreAttributeOptions(attribute: any): string[] {
  if (Array.isArray(attribute?.terms) && attribute.terms.length) {
    return attribute.terms
      .map((term: any) => String(term?.name || term?.slug || "").trim())
      .filter(Boolean);
  }

  if (Array.isArray(attribute?.options)) {
    return attribute.options
      .map((option: unknown) => String(option))
      .filter(Boolean);
  }

  return [];
}

export function normalizeStoreProduct(product: any) {
  if (!product || typeof product !== "object") return product;

  const attributes = Array.isArray(product.attributes)
    ? product.attributes.map((attribute: any) => ({
        ...attribute,
        options: getStoreAttributeOptions(attribute),
      }))
    : [];

  return {
    ...product,
    attributes,
  };
}

const normalizeStoreProducts = (items: any) =>
  Array.isArray(items) ? items.map(normalizeStoreProduct) : [];

export async function getProducts(
  ctx: APIContext,
  params = "per_page=24&orderby=date&order=desc",
) {
  return normalizeStoreProducts(
    (await wcFetch(`products?${params}`, {}, ctx.cookies)).data,
  );
}

export async function getProductBySlug(ctx: APIContext, slug: string) {
  const data = await wcFetch(
    `products?slug=${encodeURIComponent(slug)}&per_page=1`,
    {},
    ctx.cookies,
  );
  return normalizeStoreProduct(data.data?.[0] || null);
}

export async function getProduct(ctx: APIContext, id: number) {
  return normalizeStoreProduct(
    (await wcFetch(`products/${id}`, {}, ctx.cookies)).data,
  );
}

export async function getVariations(ctx: APIContext, parentId: number) {
  const [variants, parent] = await Promise.all([
    wcFetch(
      `products?type=variation&parent=${parentId}&per_page=100`,
      {},
      ctx.cookies,
    ),
    wcFetch(`products/${parentId}`, {}, ctx.cookies),
  ]);
  const definitions = Array.isArray(parent.data?.variations)
    ? parent.data.variations
    : [];
  return normalizeStoreProducts(variants.data).map((variant: any) => ({
    ...variant,
    attributes: variant.attributes?.length
      ? variant.attributes
      : definitions.find((item: any) => Number(item.id) === Number(variant.id))
          ?.attributes || [],
  }));
}

export async function getRelatedProducts(
  ctx: APIContext,
  product: any,
  limit = 12,
) {
  const currentId = Number(product?.id || 0);

  const normalize = (items: any[]) =>
    normalizeStoreProducts(items)
      .filter((item: any) => Number(item?.id) !== currentId)
      .slice(0, limit);

  // 1. WooCommerce related_ids
  const relatedIds = Array.isArray(product?.related_ids)
    ? product.related_ids.filter((id: unknown) => Number(id) > 0)
    : [];

  if (relatedIds.length) {
    try {
      const ids = relatedIds.slice(0, limit).join(",");
      const data =
        (
          await wcFetch(
            `products?include=${ids}&per_page=${limit}`,
            {},
            ctx.cookies,
          )
        ).data || [];

      const related = normalize(data);
      if (related.length) return related;
    } catch {
      // Seguimos con el siguiente fallback.
    }
  }

  // 2. Productos de la misma categoría.
  // Preferimos slug porque es más compatible con Store API que usar el ID.
  const categories = Array.isArray(product?.categories)
    ? product.categories
    : [];
  const category = categories.find(
    (item: any) => item?.slug || Number(item?.id) > 0,
  );

  if (category) {
    try {
      const value = category.slug || category.id;
      const data =
        (
          await wcFetch(
            `products?category=${encodeURIComponent(String(value))}&exclude=${currentId}&per_page=${limit}`,
            {},
            ctx.cookies,
          )
        ).data || [];

      const related = normalize(data);
      if (related.length) return related;
    } catch {
      // Seguimos con productos recientes.
    }
  }

  // 3. Último fallback: productos recientes, excluyendo el actual.
  try {
    const data =
      (
        await wcFetch(
          `products?exclude=${currentId}&per_page=${limit}&orderby=date&order=desc`,
          {},
          ctx.cookies,
        )
      ).data || [];

    return normalize(data);
  } catch {
    return [];
  }
}

export interface ProductCategory {
  id: number;
  name: string;
  slug: string;
  count: number;
  parent?: number;
  image?: { src: string; thumbnail?: string; alt?: string } | null;
}

export async function getProductCategories(ctx: APIContext) {
  const categories: ProductCategory[] = [];
  for (let page = 1; ; page++) {
    const { data } = await wcFetch(
      `products/categories?per_page=100&page=${page}&hide_empty=true`,
      {},
      ctx.cookies,
    );
    if (!Array.isArray(data)) break;
    categories.push(...data);
    if (data.length < 100) break;
  }
  return categories;
}

export async function getProductPage(ctx: APIContext, params: URLSearchParams) {
  const { data, headers } = await wcFetch(
    `products?${params}`,
    {},
    ctx.cookies,
  );
  return {
    products: normalizeStoreProducts(data),
    total: Number(headers.get("X-WP-Total") || 0),
    totalPages: Number(headers.get("X-WP-TotalPages") || 0),
  };
}

export async function getCatalogCurrency(ctx: APIContext) {
  const { data } = await wcFetch(
    "products/collection-data?calculate_price_range=true",
    {},
    ctx.cookies,
  );
  return {
    maxPrice:
      Number(data?.price_range?.max_price || 0) /
      10 ** Number(data?.price_range?.currency_minor_unit ?? 0),
    code: String(data?.price_range?.currency_code || "CLP"),
    decimals: Number(data?.price_range?.currency_minor_unit ?? 0),
  };
}
