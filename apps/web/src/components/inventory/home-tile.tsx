import { Fold } from '@shakti/ui/fold';
import { OpenIcon, ICON_SIZE } from '@shakti/ui/icons';
import type { Route } from 'next';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';

/** One figure of the overview: how many there are, what they are, and the list that holds them. */
export interface HomeFigure {
  key: string;
  label: string;
  count: number;
  href: Route;
}

/**
 * Figures of the Inventory home (H4) with something in them, each a line that opens the list it
 * counts; those of zero are `FoldedFigures`. Drawn alike on the server and, for the stock health
 * read after the page, in the browser.
 */
export function HomeFigures({
  figures,
  label,
}: {
  figures: readonly HomeFigure[];
  /** What the figures are about, for the list's name. */
  label: string;
}) {
  const waiting = figures.filter((figure) => figure.count !== 0);
  return waiting.length === 0 ? null : <FigureLines figures={waiting} label={label} />;
}

/** The figures of zero, in one line that opens to them, so that what waits stands out. */
export function FoldedFigures({
  figures,
  names,
}: {
  figures: readonly HomeFigure[];
  /** What the line says of one figure, of two, and so on: the words come from the server. */
  names: readonly string[];
}) {
  const empty = figures.filter((figure) => figure.count === 0);
  if (empty.length === 0) return null;
  const words = names[empty.length - 1] ?? '';
  return (
    <Fold title={<span className="text-text-muted font-normal">{words}</span>}>
      <FigureLines figures={empty} label={words} />
    </Fold>
  );
}

function FigureLines({ figures, label }: { figures: readonly HomeFigure[]; label: string }) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-1 gap-x-9 sm:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]"
    >
      {figures.map((figure) => (
        <li key={figure.key} className="border-border border-b">
          <Link
            href={figure.href}
            className={`hover:bg-surface-2 flex min-h-13 items-center gap-3 py-2 ${figure.count === 0 ? 'text-text-muted' : ''}`}
          >
            <span
              className={`min-w-9 text-right tabular-nums ${figure.count === 0 ? '' : 'text-h3'}`}
            >
              {formatCount(figure.count)}
            </span>
            <span className="min-w-0 flex-1 break-words">{figure.label}</span>
            <OpenIcon aria-hidden className={`${ICON_SIZE.inline} text-text-muted shrink-0`} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
