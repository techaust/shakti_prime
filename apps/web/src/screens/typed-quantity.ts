/** A typed quantity as the commands take it: above zero, up to three decimals; else undefined. */
export function quantityFromTyped(typed: string): string | undefined {
  const text = typed.trim().replaceAll(',', '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(text)) return undefined;
  return Number(text) > 0 ? text : undefined;
}
