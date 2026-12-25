export function formatMoney(
  value: string | number | null | undefined,
  monetary: {
    currency_symbol?: string;
    currency_minor_unit?: number;
  } = {}
) {
  const raw = Number(value ?? 0);
  const minorUnit = Number.isFinite(Number(monetary.currency_minor_unit))
    ? Math.max(0, Number(monetary.currency_minor_unit))
    : 0;

  const amount = Number.isFinite(raw) ? raw / (10 ** minorUnit) : 0;
  const formatted = new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: minorUnit,
    maximumFractionDigits: minorUnit
  }).format(amount);

  return `${monetary.currency_symbol || '$'}${formatted}`;
}
