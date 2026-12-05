import type { ReturnRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { plainQty } from '../../screens/dispatch';
import { RETURN_STATE_TONE, returnHref } from '../../screens/returns';
import { Time } from '../dispatch/dispatch-table';
import { ScrollTable } from '../home/scroll-table';

/**
 * A list of returns (docs/03-roadmap-appendix/phase3.md §9.1), rendered on the server: each
 * return's number and kind, what it came from, its hub, how much, its state and when it was made.
 * No value or cost.
 */
export async function ReturnTable({
  rows,
  caption,
  empty,
}: {
  rows: readonly ReturnRowDto[];
  caption: string;
  empty: string;
}) {
  const t = await getTranslations('returns');
  if (rows.length === 0) return <p className="text-text-muted text-sm">{empty}</p>;
  return (
    <ScrollTable label={caption}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-2 text-text-muted text-left">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.return')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.from')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.hub')}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t('columns.qty')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.state')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('columns.made')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-border border-t">
              <td className="px-3 py-2">
                <Link
                  href={returnHref(row.id)}
                  className="text-accent-text font-medium hover:underline"
                >
                  {t('number', { number: row.returnNo })}
                </Link>
                <span className="text-text-muted block text-xs">{t(`kinds.${row.kind}`)}</span>
              </td>
              <td className="px-3 py-2 tabular-nums">
                {row.kind === 'customer'
                  ? t('fromDispatch', { number: row.sourceNo })
                  : t('fromReceipt', { number: row.sourceNo })}
              </td>
              <td className="px-3 py-2">{row.hubName}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {t('lineQty', { qty: plainQty(row.qty), lines: row.lineCount })}
              </td>
              <td className="px-3 py-2">
                <StatusBadge tone={RETURN_STATE_TONE[row.state]}>
                  {t(`states.${row.state}`)}
                </StatusBadge>
              </td>
              <td className="px-3 py-2 tabular-nums">
                <Time value={row.createdAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
