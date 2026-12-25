export interface BentoImage {
  id: number;
  src: string;
  width: number;
  height: number;
  srcset: string;
  alt: string;
  fit: "cover" | "contain";
  focalX: number;
  focalY: number;
}
export interface BentoBackground {
  id: number;
  src: string;
  width: number;
  height: number;
  srcset: string;
  focalX: number;
  focalY: number;
  overlay: number;
}
export type HalfRows = 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | 4.5 | 5;
export type HalfDesktopColumns = HalfRows | 5.5 | 6;
export type HalfTabletColumns = 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4;

export interface BentoCard {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  lang: string;
  link: { href: string; label: string };
  image: BentoImage | null;
  backgroundColor: string;
  background: BentoBackground | null;
  backgroundTablet: BentoBackground | null;
  backgroundMobile: BentoBackground | null;
  size: {
    desktop: { columns: HalfDesktopColumns; rows: HalfRows };
    tablet: { columns: HalfTabletColumns; rows: HalfRows };
    mobile: { columns: 1; rows: HalfRows };
  };
}
export interface BentoData {
  version: 1;
  layout: "featured" | "balanced";
  theme: "ivory" | "sage" | "ink";
  defaultBackgroundColor: string;
  headingLevel: 2 | 3 | 4;
  minHeight: number;
  maxHeight: number;
  imageHeight: number;
  gap: number;
  heightMode: "flexible" | "bounded";
  cards: BentoCard[];
}
type Obj = Record<string, unknown>;
function object(value: unknown): Obj {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Objeto Bento inválido.");
  return value as Obj;
}
function text(value: unknown, max: number): string {
  if (typeof value !== "string" || Array.from(value).length > max)
    throw new Error("Texto Bento inválido.");
  return value;
}
function integer(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new Error("Tamaño Bento inválido.");
  return value;
}
function halfStep(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    Math.abs(value * 2 - Math.round(value * 2)) > 1e-9
  )
    throw new Error("Tamaño Bento inválido.");
  return value;
}
function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T))
    throw new Error("Variante Bento inválida.");
  return value as T;
}
function url(value: unknown, remoteOnly = false): string {
  const s = text(value, 8192);
  if (
    !remoteOnly &&
    (s === "" || /^\/(?![\/\\])[^\s]*$/.test(s) || /^#[a-zA-Z0-9_-]+$/.test(s))
  )
    return s;
  try {
    const parsed = new URL(s);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password
    )
      return s;
  } catch {
    /* rejected below */
  }
  throw new Error("URL Bento inválida.");
}
function srcset(value: unknown): string {
  return text(value, 32768)
    .split(",")
    .map((entry) => {
      if (!entry.trim()) return "";
      const match = entry.trim().match(/^(https?:\/\/\S+)\s+(\d+)w$/);
      if (!match) throw new Error("srcset Bento inválido.");
      return `${url(match[1], true)} ${match[2]}w`;
    })
    .filter(Boolean)
    .join(", ");
}
function color(value: unknown, fallback = ""): string {
  if (value == null || value === "") return fallback;
  const s = text(value, 7).trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s))
    return (
      "#" +
      s
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
    );
  throw new Error("Color Bento inválido.");
}
function background(value: unknown): BentoBackground | null {
  if (value == null) return null;
  const bg = object(value);
  return {
    id: integer(bg.id, 1, Number.MAX_SAFE_INTEGER),
    src: url(bg.src, true),
    width: integer(bg.width, 1, 100000),
    height: integer(bg.height, 1, 100000),
    srcset: srcset(bg.srcset),
    focalX: integer(bg.focalX ?? 50, 0, 100),
    focalY: integer(bg.focalY ?? 50, 0, 100),
    overlay: integer(bg.overlay ?? 70, 65, 90),
  };
}
function cardSize(value: unknown): BentoCard["size"] {
  if (value == null)
    return {
      desktop: { columns: 2, rows: 1 },
      tablet: { columns: 2, rows: 1 },
      mobile: { columns: 1, rows: 1 },
    };
  const s = object(value),
    desktop = object(s.desktop),
    tablet = object(s.tablet),
    mobile = object(s.mobile);
  const dc = halfStep(desktop.columns, 1, 6) as HalfDesktopColumns;
  const dr = halfStep(desktop.rows, 1, 5) as HalfRows;
  const tc = halfStep(tablet.columns, 1, 4) as HalfTabletColumns;
  const tr = halfStep(tablet.rows, 1, 5) as HalfRows;
  const mr = halfStep(mobile.rows, 1, 5) as HalfRows;
  return {
    desktop: { columns: dc, rows: dr },
    tablet: { columns: tc, rows: tr },
    mobile: { columns: 1, rows: mr },
  };
}

export function parseBento(value: unknown): BentoData {
  const v = object(value);
  if (v.version !== 1 || !Array.isArray(v.cards))
    throw new Error("Versión o tarjetas Bento inválidas.");
  return {
    version: 1,
    layout: choice(v.layout, ["featured", "balanced"]),
    theme: choice(v.theme, ["ivory", "sage", "ink"]),
    defaultBackgroundColor: color(
      v.defaultBackgroundColor ?? "#f4f1e9",
      "#f4f1e9",
    ),
    headingLevel: integer(v.headingLevel, 2, 4) as 2 | 3 | 4,
    minHeight: integer(v.minHeight, 160, 360),
    maxHeight: integer(v.maxHeight, 400, 800),
    imageHeight: integer(v.imageHeight, 120, 360),
    gap: integer(v.gap, 12, 40),
    heightMode: choice(v.heightMode, ["flexible", "bounded"]),
    cards: v.cards.map((raw): BentoCard => {
      const c = object(raw),
        link = object(c.link),
        image = c.image == null ? null : object(c.image);
      const bg = background(c.background);
      const bgTablet = bg ? background(c.backgroundTablet) : null;
      const bgMobile = bg ? background(c.backgroundMobile) : null;
      const lang = c.lang == null ? "" : text(c.lang, 35);
      if (lang && !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(lang))
        throw new Error("Idioma Bento inválido.");
      const title = text(c.title, 80).trim();
      if (!title) throw new Error("El título de cada tarjeta es obligatorio.");
      return {
        id: text(c.id, 100),
        eyebrow: text(c.eyebrow, 32),
        title,
        description: text(c.description, 180),
        lang,
        link: { href: url(link.href), label: text(link.label, 32) },
        image: image && {
          id: integer(image.id, 1, Number.MAX_SAFE_INTEGER),
          src: url(image.src, true),
          width: integer(image.width, 1, 100000),
          height: integer(image.height, 1, 100000),
          // URLs in srcset are only accepted as HTTP(S), each with a width descriptor.
          srcset: srcset(image.srcset),
          alt: text(image.alt, 240),
          fit: choice(image.fit, ["cover", "contain"]),
          focalX: integer(image.focalX, 0, 100),
          focalY: integer(image.focalY, 0, 100),
        },
        backgroundColor: color(c.backgroundColor ?? "", ""),
        background: bg,
        backgroundTablet: bgTablet,
        backgroundMobile: bgMobile,
        size: cardSize(c.size),
      };
    }),
  };
}
export function parseBentoResponse(value: unknown): {
  version: 1;
  postId: number;
  blocks: BentoData[];
} {
  const v = object(value);
  if (v.version !== 1 || !Array.isArray(v.blocks))
    throw new Error("Respuesta Bento inválida.");
  return {
    version: 1,
    postId: integer(v.postId, 1, Number.MAX_SAFE_INTEGER),
    blocks: v.blocks.map(parseBento),
  };
}

/** Read published Home content on each SSR request so editorial changes stay in sync. */
export async function getHomeBento(): Promise<BentoData[]> {
  const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(
    /\/$/,
    "",
  );
  if (!base) return [];
  try {
    const pagesResponse = await fetch(
      `${base}/wp-json/wp/v2/pages?slug=home&_fields=id`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!pagesResponse.ok) throw new Error(`Home: ${pagesResponse.status}`);
    const pages = await pagesResponse.json();
    const id = pages[0]?.id;
    if (!Number.isSafeInteger(id)) return [];
    const response = await fetch(
      `${base}/wp-json/bento-studio/v1/posts/${id}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) throw new Error(`Bento: ${response.status}`);
    return parseBentoResponse(await response.json()).blocks;
  } catch (error) {
    console.warn(
      "[store] No se pudo cargar el bento de Home:",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return [];
  }
}
