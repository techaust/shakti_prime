import { useId, type ReactNode } from 'react';
import { formatDateTime } from '../../screens/format';

/**
 * What happened to a quote or an order, a dated line each. On a phone the day stands over its line.
 */
export function Happened({
  title,
  events,
}: {
  title: ReactNode;
  events: readonly { key: string; at: string; text: ReactNode }[];
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      <ol className="flex flex-col">
        {events.map((event) => (
          <li
            key={event.key}
            className="border-border flex flex-col gap-x-6 gap-y-0.5 border-b py-2.5 sm:flex-row"
          >
            <time dateTime={event.at} className="text-text-muted shrink-0 tabular-nums sm:w-36">
              {formatDateTime(event.at)}
            </time>
            <span className="min-w-0 break-words">{event.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
