import type { ReactNode } from 'react';
import { join, roomForButtons } from './join';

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
  place?: PhonePlace;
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
    ...(phonePlace === undefined ? {} : { place: phonePlace }),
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

/**
 * What is pressed is 44 px high (docs/08-design-system.md §9): the name's link reaches into the
 * space of the row above and below it, and one among the values makes its line that high. The
 * kit's own buttons, which are `inline-flex`, have the height already.
 */
const nameRoom =
  '[&_:is(a,button):not(.inline-flex)]:-my-3 [&_:is(a,button):not(.inline-flex)]:inline-block [&_:is(a,button):not(.inline-flex)]:max-w-full [&_:is(a,button):not(.inline-flex)]:py-3 [&_:is(a,button):not(.inline-flex)]:text-left';
const valueRoom =
  '[&_:is(a,button):not(.inline-flex)]:inline-block [&_:is(a,button):not(.inline-flex)]:max-w-full [&_:is(a,button):not(.inline-flex)]:py-3 [&_:is(a,button):not(.inline-flex)]:text-left';

/** A name and its value in the line under the row's own name; under each other where they do not fit. */
function Value({ field }: { field: CardField }) {
  return (
    <div
      className={join(
        // In the line as a word is, so that the values flow beside the figure's name.
        'mr-3 inline-flex max-w-full min-w-0 flex-wrap items-baseline gap-x-1.5 align-baseline has-[dd:empty]:hidden',
        // A box to fill in has the line to itself.
        'has-[select,textarea,input:not([type=checkbox],[type=radio],[type=hidden])]:w-full',
        field.place === 'own' && 'w-full',
      )}
    >
      <dt className={field.labelHidden === true ? 'sr-only' : 'text-text-muted'}>{field.label}</dt>
      <dd
        className={join(
          'max-w-full min-w-0 break-words',
          'has-[select,textarea,input:not([type=checkbox],[type=radio],[type=hidden])]:grow',
          field.numeric === true && 'tabular-nums',
          field.labelHidden === true && 'text-text-muted',
          valueRoom,
        )}
      >
        {field.value}
      </dd>
    </div>
  );
}

/**
 * A table's row on a phone, as drawn (docs/08-design-system.md §6): the name, a line under it, the
 * figure or the state at the right, and the row's button at its right, or under it at full width
 * where there is a figure or the button does not fit. With large text what does not fit beside
 * something stands under it.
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
  return (
    <li
      className={join(
        '@container border-border group flex flex-wrap items-start gap-x-3 gap-y-2.5 border-b py-3',
        // The tint reaches past the words, which keep their place.
        chosen && 'bg-accent-soft -mx-2 px-2',
        total && 'font-semibold',
      )}
    >
      <div className="flex min-w-0 grow-999 basis-48 items-start gap-3">
        {tick}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start gap-x-3">
            {nothing(title) ? null : (
              <div
                className={join(
                  'min-w-0 grow basis-32 font-semibold break-words',
                  nameRoom,
                  // Two things to press never share a place.
                  'group-has-[dl_:is(a,button)]:mb-3',
                )}
              >
                {title}
              </div>
            )}
            {end === undefined ? null : (
              <dl className="ml-auto max-w-full min-w-0 text-right">
                <dt className="sr-only">{end.label}</dt>
                {/* An amount broken between its digits reads as another one, so it gets smaller. */}
                <dd
                  className={join(
                    'max-w-full break-words',
                    end.numeric === true && 'tabular-nums',
                    valueRoom,
                  )}
                  style={{ fontSize: 'min(var(--font-body-size), 10cqi)' }}
                >
                  {end.value}
                </dd>
              </dl>
            )}
          </div>
          <div className="text-body-dense flow-root font-normal">
            {end === undefined || end.labelHidden === true ? null : (
              // Its name under the figure, where the eye looks for it; the values flow beside it.
              <span aria-hidden className="text-text-muted float-right ml-3">
                {end.label}
              </span>
            )}
            {line.length === 0 ? null : (
              <dl>
                {line.map((field) => (
                  <Value key={field.id} field={field} />
                ))}
              </dl>
            )}
          </div>
        </div>
      </div>
      {nothing(actions) ? null : (
        <div
          className={join(
            'flex max-w-full grow flex-wrap gap-2 empty:hidden',
            '[&>*]:grow [&>div]:flex [&>div]:flex-wrap [&>div]:gap-2 [&>div>*]:grow',
            end !== undefined && 'basis-full',
            // A sign alone, such as More, stands at the right all the same.
            'has-[.size-control:only-child]:grow-0 has-[.size-control:only-child]:basis-auto',
            roomForButtons,
          )}
        >
          {actions}
        </div>
      )}
    </li>
  );
}
