import type { ArrivalRecordDto, DispatchSheetDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { screenAccess } from '../../screens/access';
import { DISPATCH_STATE_TONE, plainQty } from '../../screens/dispatch';
import { formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { PhotoPlace } from '../files/photo-place';
import { ScrollTable } from '../home/scroll-table';
import { DispatchGates } from './dispatch-gates';
import { Time } from './dispatch-table';

/**
 * The dispatch sheet's details, lines, packages and e-way bills (docs/03-roadmap-appendix/phase3.md
 * §8.1), rendered on the server. A delivery's values are the order's prices with GST, each line's
 * only for whoever reads an order's amounts; a transfer's
 * consignment value arrives only for a holder of `finance.cost.read`, its lines never with one.
 */
export async function DispatchSheet({
  dispatch,
  arrival = null,
}: {
  dispatch: DispatchSheetDto;
  /** F3: the arrival, when the engineer recorded it in the field app. */
  arrival?: ArrivalRecordDto | null;
}) {
  const t = await getTranslations('dispatch');
  const { can } = await screenAccess();
  // Whoever sends goods opens every order of the company, in full or without its prices.
  const opensOrder = can('inventory.dispatch.write', 'entity') && can('crm.account.read', 'own');
  const details: [string, ReactNode][] = [
    [t('sheet.kind'), t(`kinds.${dispatch.kind}`)],
    [
      dispatch.kind === 'transfer' ? t('sheet.route') : t('sheet.from'),
      dispatch.kind === 'transfer'
        ? t('transferTo', { from: dispatch.fromHubName, to: dispatch.toHubName ?? '' })
        : dispatch.fromHubName,
    ],
    ...(dispatch.kind === 'transfer'
      ? []
      : ([
          [
            t('sheet.order'),
            dispatch.soNo === null ? (
              t('orderHidden')
            ) : opensOrder && dispatch.salesOrderId !== null ? (
              <Link
                key="order"
                href={orderHref(dispatch.entityId, dispatch.salesOrderId)}
                className="text-accent-text tabular-nums hover:underline"
              >
                {dispatch.soNo}
              </Link>
            ) : (
              dispatch.soNo
            ),
          ],
          [
            t('sheet.goesTo'),
            [dispatch.customerName, ...dispatch.addressLines]
              .filter((p) => p !== null)
              .join(', ') || t('orderHidden'),
          ],
        ] as [string, ReactNode][])),
    [t('sheet.challan'), dispatch.challan?.challanNo ?? t('noChallan')],
    [t('sheet.vehicle'), dispatch.vehicleNo ?? t('sheet.noVehicle')],
    ...(dispatch.driverName === null
      ? []
      : ([
          [
            t('sheet.driver'),
            [dispatch.driverName, dispatch.driverPhone].filter((p) => p !== null).join(' · '),
          ],
        ] as [string, ReactNode][])),
    ...(dispatch.consignmentValue === null
      ? []
      : ([[t('sheet.value'), formatRupees(dispatch.consignmentValue)]] as [string, ReactNode][])),
    ...(dispatch.needsEwayBill === null
      ? []
      : ([[t('sheet.ewayNeeded'), dispatch.needsEwayBill ? t('sheet.yes') : t('sheet.no')]] as [
          string,
          ReactNode,
        ][])),
    [t('sheet.created'), <Time key="created" value={dispatch.createdAt} />],
    ...(dispatch.departedAt === null
      ? []
      : ([[t('sheet.departed'), <Time key="departed" value={dispatch.departedAt} />]] as [
          string,
          ReactNode,
        ][])),
    ...(dispatch.deliveredAt === null
      ? []
      : ([[t('sheet.delivered'), <Time key="delivered" value={dispatch.deliveredAt} />]] as [
          string,
          ReactNode,
        ][])),
    // F3: who recorded the arrival in the field app, and where and when the photo was taken.
    ...(arrival?.recordedInApp === true
      ? ([
          [
            t('sheet.arrivalInApp'),
            <span key="arrival" className="flex flex-col gap-0.5">
              <span>{arrival.recordedByName ?? t('sheet.arrivalSomeone')}</span>
              <PhotoPlace capture={arrival.capture} />
            </span>,
          ],
        ] as [string, ReactNode][])
      : []),
    ...(dispatch.cancelReason === null
      ? []
      : ([[t('sheet.cancelReason'), dispatch.cancelReason]] as [string, ReactNode][])),
  ];
  const valued = dispatch.lines.some((l) => l.value !== null);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={DISPATCH_STATE_TONE[dispatch.state]}>
          {t(`states.${dispatch.state}`)}
        </StatusBadge>
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-text-muted text-sm">{label}</dt>
            <dd className="text-text">{value}</dd>
          </div>
        ))}
      </dl>
      {/* J8: the loan and panel checks before it leaves. */}
      <DispatchGates dispatch={dispatch} />
      <ScrollTable label={t('sheet.linesCaption')}>
        <table className="w-full text-sm">
          <caption className="sr-only">{t('sheet.linesCaption')}</caption>
          <thead className="bg-surface-2 text-text-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('sheet.item')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('sheet.hsn')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sheet.toSend')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sheet.picked')}
              </th>
              {valued ? (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('sheet.lineValue')}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {dispatch.lines.map((line) => (
              <tr key={line.id} className="border-border border-t">
                <td className="px-3 py-2">
                  <span className="font-medium">{line.itemName}</span>
                  <span className="text-text-muted block text-xs">
                    {line.kitName === null
                      ? line.sku
                      : t('sheet.partOf', { kit: line.kitName, sku: line.sku })}
                  </span>
                  {line.serials.length > 0 ? (
                    <span className="text-text-muted block text-xs">
                      {t('sheet.serials', { serials: line.serials.join(', ') })}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 tabular-nums">{line.hsn ?? ''}</td>
                <td className="px-3 py-2 text-right tabular-nums">{plainQty(line.qty)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{plainQty(line.qtyPicked)}</td>
                {valued ? (
                  <td className="px-3 py-2 text-right tabular-nums">
                    {line.value === null ? '' : formatRupees(line.value)}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {dispatch.packages.length > 0 ? (
        <section aria-labelledby="dispatch-packages" className="flex flex-col gap-2">
          <h2 id="dispatch-packages" className="text-h3">
            {t('sheet.packages')}
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {dispatch.packages.map((p) => (
              <li key={p.packageNo}>
                {t('sheet.package', {
                  number: p.packageNo,
                  lines: p.lines.length,
                  weight: p.weightKg === null ? '' : plainQty(p.weightKg),
                  hasWeight: p.weightKg === null ? 'no' : 'yes',
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="dispatch-eway" className="flex flex-col gap-2">
        <h2 id="dispatch-eway" className="text-h3">
          {t('sheet.ewayBills')}
        </h2>
        {dispatch.ewayBills.length === 0 ? (
          <p className="text-text-muted text-sm">{t('sheet.noEwayBills')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {dispatch.ewayBills.map((b, index) => (
              <li key={b.id}>
                <span className="font-medium tabular-nums">{b.ewbNo}</span>
                {index === 0 ? (
                  <span className="text-text-muted"> · {t('sheet.latest')}</span>
                ) : null}
                <span className="text-text-muted block text-xs">
                  {t('sheet.validUntil')} <Time value={b.validUntil} />
                  {b.vehicleNo === null ? '' : ` · ${b.vehicleNo}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
