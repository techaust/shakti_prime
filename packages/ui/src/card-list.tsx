import { cn } from './cn';
import { PhoneRow, type CardListItem } from './phone-rows';

export type { CardField, CardListItem } from './phone-rows';

/**
 * A table's rows below `md` (docs/08-design-system.md §6), where a table does not fit: compact rows
 * with lines between them, drawn as `DataGrid` draws its own. The caller keeps its table for wider
 * screens inside `hidden md:block` and renders this beside it, so every amount stays on screen
 * without a sideways scroll. Plain markup, so a server component can render it too.
 */
export function CardList({
  label,
  items,
  className,
}: {
  /** What the list holds, for screen readers: the table's caption. */
  label: string;
  items: readonly CardListItem[];
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-col md:hidden', className)} aria-label={label}>
      {items.map(({ key, ...row }) => (
        <PhoneRow key={key} {...row} />
      ))}
    </ul>
  );
}
