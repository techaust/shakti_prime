import type { DispatchRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { DISPATCH_STATE_TONE, dispatchHref } from '../../screens/dispatch';
import { formatDateTime } from '../../screens/format';
import { ScrollTable } from '../home/scroll-table';

/** A time as a `<time>` element, in India's time. */
export function Time({ value }: { value: string }) {
  return <time dateTime={value}>{formatDateTime(value)}</time>;
}

/**
 * A list of dispatches (docs/03-roadmap-appendix/phase3.md §8.1), rendered on the server: each
 * dispatch's number, where it goes, its state, challan and e-way bill, and a link to its sheet. No
 * value or cost.
 */
export async function DispatchTable({
  rows,
  caption,
  empty,
}: {
  rows: readonly DispatchRowDto[];
  caption: string;
  empty: string;
}) {
  const t = await getTranslations('dispatch');
  if (rows.length === 0) return <p className="text-text-muted text-sm">{empty}</p>;
  return (
    <ScrollTable label={caption}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-2 text-text-muted text-left">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.dispatch')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.goesTo')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.state')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.challan')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.ewayUntil')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-border border-t">
              <td className="px-3 py-2">
                <Link
                  href={dispatchHref(row.id)}
                  className="text-accent-text font-medium hover:underline"
                >
                  {t('number', { number: row.dispatchNo })}
                </Link>
                <span className="text-text-muted block text-xs">{t(`kinds.${row.kind}`)}</span>
              </td>
              <td className="px-3 py-2">
                {row.kind === 'transfer' ? (
                  t('transferTo', { from: row.fromHubName, to: row.toHubName ?? '' })
                ) : (
                  <>
                    <span>{row.customerName ?? row.soNo ?? t('orderHidden')}</span>
                    <span className="text-text-muted block text-xs">
                      {[row.soNo, row.place].filter((p) => p !== null).join(' · ')}
                    </span>
                  </>
                )}
              </td>
              <td className="px-3 py-2">
                <StatusBadge tone={DISPATCH_STATE_TONE[row.state]}>
                  {t(`states.${row.state}`)}
                </StatusBadge>
              </td>
              <td className="px-3 py-2 tabular-nums">{row.challanNo ?? t('noChallan')}</td>
              <td className="px-3 py-2 tabular-nums">
                {row.ewayValidUntil === null ? t('noEway') : <Time value={row.ewayValidUntil} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
