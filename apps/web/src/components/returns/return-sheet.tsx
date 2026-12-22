import type { ReturnSheetDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { plainQty } from '../../screens/dispatch';
import { formatRupees } from '../../screens/format';
import { RETURN_STATE_TONE } from '../../screens/returns';
import { Time } from '../dispatch/dispatch-table';
import { ScrollTable } from '../home/scroll-table';

/**
 * The return sheet's details and lines (docs/03-roadmap-appendix/phase3.md §9.1), rendered on the
 * server: what it came from, its hub, why, its stamps, and each line with its serials and what was
 * decided of it. A supplier return's value at the receipt's rate arrives only for a holder of
 * `procurement.rate.read`; a customer's name only to a person who reads stock.
 */
export async function ReturnSheet({ ret }: { ret: ReturnSheetDto }) {
  const t = await getTranslations('returns');
  const at = (label: string, value: string | null): [string, ReactNode][] =>
    value === null ? [] : [[label, <Time key={label} value={value} />]];
  const details: [string, ReactNode][] = [
    [t('sheet.kind'), t(`kinds.${ret.kind}`)],
    [
      t('sheet.from'),
      ret.kind === 'customer'
        ? t('fromDispatch', { number: ret.sourceNo })
        : t('fromReceipt', { number: ret.sourceNo }),
    ],
    ...(ret.kind === 'customer'
      ? ([
          [t('sheet.order'), ret.soNo ?? t('sheet.hidden')],
          [
            t('sheet.customer'),
            [ret.customerName, ret.place].filter((p) => p !== null).join(', ') || t('sheet.hidden'),
          ],
        ] as [string, ReactNode][])
      : ([
          [t('sheet.purchaseOrder'), ret.poNo ?? t('sheet.hidden')],
          [t('sheet.vendor'), ret.vendorName ?? t('sheet.hidden')],
        ] as [string, ReactNode][])),
    [t('sheet.hub'), ret.hubName],
    [t('sheet.reason'), ret.reason],
    ...(ret.value === null
      ? []
      : ([[t('sheet.value'), formatRupees(ret.value)]] as [string, ReactNode][])),
    ...(ret.vehicleNo === null
      ? []
      : ([[t('sheet.vehicle'), ret.vehicleNo]] as [string, ReactNode][])),
    ...(ret.ewbNo === null ? [] : ([[t('sheet.ewayBill'), ret.ewbNo]] as [string, ReactNode][])),
    [t('sheet.made'), <Time key="made" value={ret.createdAt} />],
    ...at(t('sheet.received'), ret.receivedAt),
    ...at(t('sheet.closed'), ret.closedAt),
    ...at(t('sheet.sent'), ret.sentAt),
    ...(ret.cancelReason === null
      ? []
      : ([[t('sheet.cancelReason'), ret.cancelReason]] as [string, ReactNode][])),
  ];
  const decided = ret.kind === 'customer' && ret.state !== 'draft';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={RETURN_STATE_TONE[ret.state]}>{t(`states.${ret.state}`)}</StatusBadge>
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-text-muted text-sm">{label}</dt>
            <dd className="text-text">{value}</dd>
          </div>
        ))}
      </dl>
      <ScrollTable label={t('sheet.linesCaption')}>
        <table className="w-full text-sm">
          <caption className="sr-only">{t('sheet.linesCaption')}</caption>
          <thead className="bg-surface-2 text-text-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('sheet.item')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sheet.qty')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('sheet.bin')}
              </th>
              {decided ? (
                <th scope="col" className="px-3 py-2 font-medium">
                  {t('sheet.decided')}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {ret.lines.map((line) => (
              <tr key={line.id} className="border-border border-t">
                <td className="px-3 py-2">
                  <span className="font-medium">{line.itemName}</span>
                  <span className="text-text-muted block text-xs">{line.sku}</span>
                  {line.serials.length > 0 ? (
                    <span className="text-text-muted block text-xs">
                      {t('sheet.serials', {
                        serials: line.serials
                          .map((s) =>
                            s.decision === null
                              ? s.serialNo
                              : `${s.serialNo} (${t(`decisions.${s.decision}`)})`,
                          )
                          .join(', '),
                      })}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{plainQty(line.qty)}</td>
                <td className="px-3 py-2">{line.binCode ?? t('sheet.noBin')}</td>
                {decided ? (
                  <td className="px-3 py-2">
                    {t('sheet.decisions', {
                      storage: plainQty(line.qtyToStorage),
                      surplus: plainQty(line.qtyToSurplus),
                      scrapped: plainQty(line.qtyScrapped),
                    })}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </div>
  );
}
