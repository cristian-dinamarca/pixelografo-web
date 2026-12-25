import type { APIContext } from "astro";
import { wcFetch } from "./client";

export async function getCategories(ctx: APIContext) {
  return (
    await wcFetch(
      "products/categories?per_page=100&hide_empty=true",
      {},
      ctx.cookies,
    )
  ).data;
}

export async function getCategoryBySlug(ctx: APIContext, slug: string) {
  // Some Store API versions ignore the slug parameter. Match the returned slug explicitly.
  for (let page = 1; ; page++) {
    const { data } = await wcFetch(
      `products/categories?per_page=100&hide_empty=false&page=${page}`,
      {},
      ctx.cookies,
    );
    if (!Array.isArray(data)) return null;
    const category = data.find((item) => item.slug === slug);
    if (category) return category;
    if (data.length < 100) return null;
  }
}
