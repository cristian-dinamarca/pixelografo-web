function humanizeAttribute(value: unknown) {
  return String(value || "")
    .replace(/^attribute_/, "")
    .replace(/^pa_/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(
      /(^|\s)(\p{L})/gu,
      (_, space, char) => space + char.toLocaleUpperCase("es-CL"),
    );
}

export function getCartItemAttributes(item: any) {
  const rows: { label: string; value: string }[] = [];
  const seen = new Set<string>();

  const push = (label: unknown, value: unknown) => {
    const cleanLabel = humanizeAttribute(label);
    const cleanValue = humanizeAttribute(value);
    if (!cleanLabel || !cleanValue) return;

    const key = `${cleanLabel.toLowerCase()}::${cleanValue.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ label: cleanLabel, value: cleanValue });
  };

  (Array.isArray(item?.variation) ? item.variation : []).forEach(
    (attribute: any) => {
      push(
        attribute?.attribute || attribute?.name,
        attribute?.value || attribute?.option,
      );
    },
  );

  (Array.isArray(item?.item_data) ? item.item_data : []).forEach(
    (attribute: any) => {
      push(
        attribute?.name || attribute?.key,
        attribute?.display || attribute?.value,
      );
    },
  );

  return rows;
}
