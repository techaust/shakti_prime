// By itself, so a page that writes a count loads none of the other formats of `format.ts`.

/** A count as the screens write it, grouped the Indian way (1,00,000; docs/08-design-system.md §9). */
export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}
