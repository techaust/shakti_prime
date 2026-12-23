import { OpenIcon, ICON_SIZE } from '@shakti/ui/icons';
import type { Route } from 'next';
import Link from 'next/link';
import { formatCount } from '../../screens/format';

/** One figure of the overview: how many there are, what they are, and the list that holds them. */
export interface HomeFigure {
  key: string;
  label: string;
  count: number;
  href: Route;
}

/**
 * Figures of the Inventory home (H4), each a line that opens the list it counts. Those of zero come
 * after them in one line, so that what waits stands out. Drawn alike on the server and, for the
 * stock health read after the page, in the browser.
 */
export function HomeFigures({
  figures,
  label,
}: {
  figures: readonly HomeFigure[];
  /** What the figures are about, for the list's name. */
  label: string;
}) {
  return (
    <ul
      aria-label={label}
      className="grid gap-x-9 sm:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]"
    >
      {figures.map((figure) => (
        <li key={figure.key} className="border-border border-b">
          <Link
            href={figure.href}
            className="hover:bg-surface-2 flex min-h-13 items-center gap-3 py-2"
          >
            <span className="text-h3 min-w-9 text-right tabular-nums">
              {formatCount(figure.count)}
            </span>
            <span className="min-w-0 flex-1">{figure.label}</span>
            <OpenIcon aria-hidden className={`${ICON_SIZE.inline} text-text-muted shrink-0`} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The figures of zero, in one line. Each still opens its list. */
export function HomeNothing({
  figures,
  label,
}: {
  figures: readonly HomeFigure[];
  label: string;
}) {
  if (figures.length === 0) return null;
  return (
    <p className="text-text-muted">
      {label}{' '}
      {figures.map((figure, i) => (
        <span key={figure.key}>
          <Link href={figure.href} className="underline-offset-4 hover:underline">
            {figure.label}
          </Link>
          {i < figures.length - 1 ? ', ' : '.'}
        </span>
      ))}
    </p>
  );
}
