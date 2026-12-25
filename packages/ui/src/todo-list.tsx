import type { ReactNode } from 'react';
import { join, roomForButtons } from './join';
import { keepDates } from './keep-dates';

/**
 * Things for a person to do, one line each (docs/08-design-system.md §6): what it is, a second line
 * with why or since when, and at most one button. A late one says so in words.
 */
export function TodoList({
  label,
  children,
}: {
  /** What the list holds, for screen readers. */
  label: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {children}
    </ul>
  );
}

export function TodoItem({
  icon,
  title,
  detail,
  lateText,
  action,
}: {
  /** From the table of icons. */
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** How late it is, in words: "Late by 2 hours". */
  lateText?: ReactNode;
  /** One button or link. */
  action?: ReactNode;
}) {
  const late = lateText !== undefined;
  return (
    <li className="border-border flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3 last:border-b-0">
      <div className="flex min-w-0 grow basis-56 flex-wrap items-center gap-3">
        {icon === undefined ? null : (
          <span
            aria-hidden
            className={join(
              'grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4.5',
              late ? 'bg-danger-soft text-danger' : 'bg-surface-3 text-text-muted',
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 grow basis-0 max-md:basis-28">
          <p className="font-medium break-words">{title}</p>
          {detail === undefined && !late ? null : (
            <p className="text-text-muted text-body-dense break-words">
              {late ? <span className="text-danger font-medium">{lateText}</span> : null}
              {late && detail !== undefined ? ' · ' : null}
              {keepDates(detail)}
            </p>
          )}
        </div>
      </div>
      {action === undefined ? null : (
        // On a phone always under the words, whatever their length, so that every row's is in one place.
        <div
          className={join(
            'max-w-full shrink-0 max-md:phone-actions max-md:basis-full',
            roomForButtons,
          )}
        >
          {action}
        </div>
      )}
    </li>
  );
}
