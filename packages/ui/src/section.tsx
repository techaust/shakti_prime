import { useId, type ReactNode } from 'react';
import { join, roomForLinks } from './join';

/**
 * A part of a page under its heading (docs/08-design-system.md §6): the heading, a short note
 * beside it when the content needs one, and one link at the end of the line ("See all").
 */
export function Section({
  title,
  note,
  link,
  level = 2,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  /** One link, such as the list this part is taken from. */
  link?: ReactNode;
  /** The heading's level: 3 inside another section. */
  level?: 2 | 3;
  children: ReactNode;
}) {
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Heading id={id} className="text-h3">
          {title}
        </Heading>
        {note === undefined ? null : (
          <p className="text-text-muted text-body-dense min-w-0">{note}</p>
        )}
        {link === undefined ? null : (
          <div
            className={join(
              'text-accent-text text-body-dense ml-auto font-medium [&_a]:underline-offset-4 [&_a:hover]:underline',
              roomForLinks,
            )}
          >
            {link}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}
