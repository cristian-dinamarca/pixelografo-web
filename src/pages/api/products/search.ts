export const prerender = false;

import type { APIRoute } from "astro";
import { wcFetch } from "../../../lib/woocommerce/client";
import { normalizeStoreProduct } from "../../../lib/woocommerce/products";
import { formatMoney } from "../../../lib/money";

const SERVER_CACHE_TTL = 60 * 1000;
const SERVER_CACHE_MAX = 200;

type SearchCacheEntry = {
  products: any[];
  total: number;
  createdAt: number;
};

const searchCache = new Map<string, SearchCacheEntry>();

const normalizeCacheKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const readServerCache = (query: string) => {
  const key = normalizeCacheKey(query);
  const entry = searchCache.get(key);

  if (!entry) return null;

  if (Date.now() - entry.createdAt > SERVER_CACHE_TTL) {
    searchCache.delete(key);
    return null;
  }

  return entry;
};

const saveServerCache = (query: string, products: any[], total: number) => {
  const key = normalizeCacheKey(query);

  // Reinserta para que el Map mantenga un orden LRU simple.
  searchCache.delete(key);
  searchCache.set(key, {
    products,
    total,
    createdAt: Date.now(),
  });

  while (searchCache.size > SERVER_CACHE_MAX) {
    const oldestKey = searchCache.keys().next().value;
    if (!oldestKey) break;
    searchCache.delete(oldestKey);
  }
};

export const GET: APIRoute = async (ctx) => {
  const query = String(ctx.url.searchParams.get("q") || "").trim();

  if (query.length < 2) {
    return Response.json({ ok: true, products: [], total: 0 });
  }

  const cached = readServerCache(query);
  if (cached) {
    return Response.json(
      {
        ok: true,
        products: cached.products,
        total: cached.total,
        cached: true,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=0",
        },
      },
    );
  }

  try {
    const params = new URLSearchParams({
      search: query,
      per_page: "10",
      page: "1",
    });

    // La búsqueda de catálogo es pública y no necesita Cart-Token/Nonce.
    // Evitamos variar la llamada por sesión del comprador.
    const response = await wcFetch(`products?${params.toString()}`);
    const source = Array.isArray(response.data) ? response.data : [];
    const total = Number(response.headers.get("X-WP-Total") || source.length);

    const products = source
      .map(normalizeStoreProduct)
      .slice(0, 10)
      .map((product: any) => ({
        id: product.id,
        name: String(product.name || ""),
        slug: String(product.slug || ""),
        image: String(
          product.images?.[0]?.thumbnail || product.images?.[0]?.src || "",
        ),
        price: formatMoney(product?.prices?.price, product?.prices || {}),
        is_in_stock: product?.is_in_stock !== false,
      }));

    saveServerCache(query, products, total);

    return Response.json(
      { ok: true, products, total, cached: false },
      {
        headers: {
          "Cache-Control": "private, max-age=0",
        },
      },
    );
  } catch (error: any) {
    console.error("Product search error:", error);
    return Response.json(
      { ok: false, error: error?.message || "No pudimos buscar productos." },
      { status: Number(error?.status || 500) },
    );
  }
};
