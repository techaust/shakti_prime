import type { Route } from 'next';
import Link from 'next/link';
import { formatCount } from '../../screens/format';

/**
 * One figure of the Inventory home (H4): its count and its name, a link to the list it counts
 * where that list opens for the reader.
 * Drawn alike on the server and, for the stock health read after the page, in the browser.
 */
export function HomeTile({
  label,
  count,
  href,
}: {
  label: string;
  count: number;
  href: Route | undefined;
}) {
  const words = (
    <>
      <span className="text-h2 tabular-nums">{formatCount(count)}</span>
      <span className="text-text-muted text-sm">{label}</span>
    </>
  );
  return (
    <li>
      {href === undefined ? (
        <div className={TILE}>{words}</div>
      ) : (
        <Link
          href={href}
          className={`${TILE} hover:border-border-strong hover:bg-surface-2 transition-colors duration-(--motion-fast) ease-out`}
        >
          {words}
        </Link>
      )}
    </li>
  );
}

const TILE = 'bg-surface border-border flex h-full flex-col gap-1 rounded-lg border p-4';

export const TILE_LIST = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4';
