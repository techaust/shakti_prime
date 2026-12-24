import type { CardField } from './phone-rows';
import { join, roomForLinks } from './join';
import { keepDates } from './keep-dates';

/**
 * A list of labels with their values (docs/08-design-system.md §6). In a `line` the label stands at
 * the left and its value at the right, for figures and short words; `stacked` puts the value under
 * its label, for addresses and sentences. A value that is not known is said in words by the
 * caller, never left empty.
 */
export function Facts({
  items,
  layout = 'line',
}: {
  items: readonly CardField[];
  layout?: 'line' | 'stacked';
}) {
  const line = layout === 'line';
  return (
    <dl className="grid grid-cols-1 gap-3">
      {items.map((item) => (
        <div
          key={item.id}
          className={
            line ? 'flex flex-wrap justify-between gap-x-4 gap-y-0.5' : 'flex flex-col gap-0.5'
          }
        >
          <dt className={join('text-text-muted', !line && 'text-body-dense')}>{item.label}</dt>
          <dd
            className={join(
              'min-w-0 break-words',
              line && 'ml-auto text-right font-medium',
              item.numeric === true && 'tabular-nums',
              roomForLinks,
              // Two links, one under the other, never share a place.
              'max-md:has-[a]:py-1',
            )}
          >
            {keepDates(item.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
