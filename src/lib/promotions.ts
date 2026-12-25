export interface Promotion {
  id: number;
  src: string;
  tabletSrc?: string;
  mobileSrc?: string;
  alt: string;
  title: string;
  text: string;
  link: string;
  buttonLabel: string;
}
export interface PromotionSlider {
  label: string;
  slides: Promotion[];
}
function safeUrl(value: unknown, relative = false): string {
  if (typeof value !== "string") return "";
  if (relative && /^\/(?![\/\\])[^\s\\]*$/.test(value)) return value;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
export function parsePromotions(value: unknown): PromotionSlider[] {
  if (!value || typeof value !== "object") return [];
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || !Array.isArray(data.blocks)) return [];
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return data.blocks.slice(0, 10).flatMap((block) => {
    if (!block || !Array.isArray(block.slides)) return [];
    const slides = block.slides
      .slice(0, 12)
      .flatMap((s: Record<string, unknown>) => {
        if (!s || typeof s !== "object") return [];
        const src = safeUrl(s.src);
        if (!src) return [];
        return [
          {
            id: Number(s.id) || 0,
            src,
            tabletSrc: safeUrl(s.tabletSrc),
            mobileSrc: safeUrl(s.mobileSrc),
            alt: text(s.alt),
            title: text(s.title),
            text: text(s.text),
            link: safeUrl(s.link, true),
            buttonLabel:
              text(s.buttonLabel) || text(s.linkLabel) || "Ver promoción",
          },
        ];
      });
    return slides.length
      ? [{ label: text(block.label) || "Promociones", slides }]
      : [];
  });
}
export async function getHomePromotions(): Promise<PromotionSlider[]> {
  const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(
    /\/$/,
    "",
  );
  if (!base) return [];
  try {
    const response = await fetch(
      `${base}/wp-json/punto-pixel/v1/home-sliders`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parsePromotions(await response.json());
  } catch (error) {
    console.warn(
      "[store] No se pudieron cargar las promociones:",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return [];
  }
}
