const base = (import.meta.env.PUBLIC_WOOCOMMERCE_URL || "").replace(/\/$/, "");

export type FiscalDocumentMode = "boleta" | "boleta_factura" | "factura";

export const DEFAULT_SHIPPING_TEXT =
  "Los tiempos y costos de despacho dependen de la dirección de entrega y se informan durante el proceso de compra. Una vez confirmado el pedido, recibirás las actualizaciones correspondientes por correo electrónico.";

function normalizeFiscalDocumentMode(value: unknown): FiscalDocumentMode {
  return value === "boleta" || value === "factura" || value === "boleta_factura"
    ? value
    : "boleta_factura";
}

export async function getStoreSettings() {
  if (!base) {
    return {
      recommendations_enabled: true,
      coupons_enabled: true,
      fiscal_document_mode: "boleta_factura" as FiscalDocumentMode,
      shipping_text: DEFAULT_SHIPPING_TEXT,
    };
  }

  try {
    const response = await fetch(`${base}/wp-json/astro/v1/store/settings`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        recommendations_enabled: true,
        coupons_enabled: true,
        fiscal_document_mode: "boleta_factura" as FiscalDocumentMode,
        shipping_text: DEFAULT_SHIPPING_TEXT,
      };
    }

    const data = await response.json();

    return {
      // Solo ocultamos cupones si WordPress confirma explícitamente false.
      recommendations_enabled: data?.recommendations_enabled !== false,
      coupons_enabled: data?.coupons_enabled !== false,
      fiscal_document_mode: normalizeFiscalDocumentMode(
        data?.fiscal_document_mode,
      ),
      shipping_text:
        typeof data?.shipping_text === "string"
          ? data.shipping_text
          : DEFAULT_SHIPPING_TEXT,
    };
  } catch {
    return {
      recommendations_enabled: true,
      coupons_enabled: true,
      fiscal_document_mode: "boleta_factura" as FiscalDocumentMode,
      shipping_text: DEFAULT_SHIPPING_TEXT,
    };
  }
}
