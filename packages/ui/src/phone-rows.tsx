import type { ReactNode } from 'react';
import { join, roomForButtons } from './join';
import { keepDates } from './keep-dates';

/**
 * Where a value stands in a phone's row: at the right of the name (`end`, the one figure or state
 * a person looks for), in the line under the name (`line`), or on a line of its own (`own`, for a
 * sentence or a box to fill in).
 */
export type PhonePlace = 'end' | 'line' | 'own';

/** What a column of a table says about a phone, where a row is not a line of cells but a few words. */
export interface PhoneColumn {
  /** Left out of the phone's row: what a person does not need there, or what the name says too. */
  hideOnPhone?: boolean;
  /** Left out, the last `numeric` column stands at the right, the rest in the line under the name. */
  phonePlace?: PhonePlace;
  /**
   * A shorter name for it there. `null` shows no name, for a value that says what it is by itself
   * ("₹2,40,000", "Delivered"): a screen reader still hears the column's own name with it.
   */
  phoneLabel?: ReactNode;
}

/** One value of a row with its column's name. */
export interface CardField {
  id: string;
  label: ReactNode;
  value: ReactNode;
  /** Tabular numerals, so digits line up from row to row. */
  numeric?: boolean;
  /** As `PhoneColumn.phonePlace`. */
  place?: PhonePlace | undefined;
  /** The name is read out and not shown, as with `phoneLabel: null`. */
  labelHidden?: boolean;
}

/** One row of a table on a phone: its name, its values and any actions. */
export interface CardListItem {
  key: string;
  title: ReactNode;
  fields: readonly CardField[];
  actions?: ReactNode;
}

/** Nothing to draw: `may && <Button/>` can be `false`. */
const nothing = (value: ReactNode) => value == null || typeof value === 'boolean' || value === '';

/** A column's name and place on a phone, for a row's `CardField`. */
export function phoneField(
  column: PhoneColumn & { id: string; header: ReactNode; numeric?: boolean },
  value: ReactNode,
): CardField {
  const { id, header, numeric = false, phoneLabel, phonePlace } = column;
  return {
    id,
    label: phoneLabel ?? header,
    value,
    numeric,
    place: phonePlace,
    labelHidden: phoneLabel === null,
  };
}

/** Which value stands at the right of the name: the one marked, else the last number. */
export function endField(fields: readonly CardField[]): CardField | undefined {
  return (
    fields.find((f) => f.place === 'end') ??
    fields.findLast((f) => f.place === undefined && f.numeric === true)
  );
}

/** A name and its value in the line under the row's own name; under each other where they do not fit. */
function Value({ field }: { field: CardField }) {
  return (
    <div className={join('phone-value', field.place === 'own' && 'w-full')}>
      <dt className={field.labelHidden === true ? 'sr-only' : 'text-text-muted'}>{field.label}</dt>
      <dd
        className={join(
          field.numeric === true && 'tabular-nums',
          field.labelHidden === true && 'text-text-muted',
        )}
      >
        {keepDates(field.value)}
      </dd>
    </div>
  );
}

/**
 * A table's row on a phone, as drawn (docs/08-design-system.md §6): the name, a line under it, the
 * figure or the state at the right, and the row's button at its right, or under it at full width
 * where there is a figure or the button does not fit. With large text what does not fit beside
 * something stands under it. How its parts look, and what they do to the links, the boxes and the
 * buttons the caller puts in them, stands in `styles.css` (`phone-row`), so that no page downloads
 * it with its script.
 */
export function PhoneRow({
  title,
  fields,
  actions,
  tick,
  chosen = false,
  total = false,
}: Omit<CardListItem, 'key'> & {
  /** The box that chooses the row. */
  tick?: ReactNode;
  chosen?: boolean;
  /** The line of totals at the foot. */
  total?: boolean;
}) {
  const shown = fields.filter((f) => !nothing(f.value));
  const end = endField(shown);
  const line = shown.filter((f) => f !== end);
  // The figure's name under it, for the eye alone. Its words are drawn by the styles, so that they
  // stand in the page once, where a screen reader and a search have them.
  const under = end?.labelHidden === true ? undefined : end?.label;
  return (
    <li
      className={join(
        'phone-row',
        // The tint reaches past the words, which keep their place.
        chosen && 'bg-accent-soft -mx-2 px-2',
        total && 'font-semibold',
      )}
    >
      <div className="flex min-w-0 grow-999 basis-48 items-start gap-3">
        {tick}
        {/* Read in the order of the columns: the figure stands beside the name for the eye alone. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3">
          {nothing(title) ? null : <div className="phone-name">{keepDates(title)}</div>}
          <div className="phone-line" data-figure={typeof under === 'string' ? under : undefined}>
            {under === undefined || typeof under === 'string' ? null : (
              <span aria-hidden>{under}</span>
            )}
            {line.length === 0 ? null : (
              <dl>
                {line.map((field) => (
                  <Value key={field.id} field={field} />
                ))}
              </dl>
            )}
          </div>
          {end === undefined ? null : (
            <dl className="phone-end" data-figure={typeof under === 'string' ? under : undefined}>
              <dt className="sr-only">{end.label}</dt>
              <dd className={end.numeric === true ? 'tabular-nums' : undefined}>
                {keepDates(end.value)}
              </dd>
            </dl>
          )}
        </div>
      </div>
      {nothing(actions) ? null : (
        <div className={join('phone-actions', end !== undefined && 'basis-full', roomForButtons)}>
          {actions}
        </div>
      )}
    </li>
  );
}
