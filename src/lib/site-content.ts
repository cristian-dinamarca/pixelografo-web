import defaults from "../../integrations/wordpress/pixelografo-site/defaults.json";
export type SiteContent = typeof defaults;
export function parseSiteContent(value: unknown): SiteContent {
  const result = { ...defaults };
  if (!value || typeof value !== "object") return result;
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof SiteContent)[]) {
    const text = input[key];
    if (typeof text !== "string") continue;
    if (key.endsWith("_color") && !/^#[a-f\d]{6}$/i.test(text)) continue;
    if (key.endsWith("_url") || key.endsWith("_image")) {
      if (!/^\/(?![\/\\])[^\s\\]*$/.test(text)) {
        try {
          const url = new URL(text);
          if (
            !["http:", "https:"].includes(url.protocol) ||
            url.username ||
            url.password
          )
            continue;
        } catch {
          continue;
        }
      }
    }
    result[key] = text;
  }
  return result;
}
export async function getSiteContent(): Promise<SiteContent> {
  const base = import.meta.env.PUBLIC_WOOCOMMERCE_URL?.replace(/\/$/, "");
  if (!base) return { ...defaults };
  try {
    const response = await fetch(`${base}/wp-json/pixelografo/v1/site`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ...defaults };
    return parseSiteContent(await response.json());
  } catch {
    return { ...defaults };
  }
}
