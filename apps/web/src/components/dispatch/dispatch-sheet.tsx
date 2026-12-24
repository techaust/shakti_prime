import type {
  ArrivalRecordDto,
  DispatchLineDto,
  DispatchSheetDto,
  PickBinsDto,
} from '@shakti/contracts';
import type { CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { StepLine, type StepState } from '@shakti/ui/step-line';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { plainQty } from '../../screens/dispatch';
import { formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { PhotoPlace } from '../files/photo-place';
import { linesLeft } from './dispatch-band';
import { DispatchGates } from './dispatch-gates';
import { dayWords } from './dispatch-words';

/** This many serial numbers stand under a line; more are behind their count. */
const SERIALS_SHOWN = 6;

type TripFact =
  | 'order'
  | 'from'
  | 'to'
  | 'value'
  | 'vehicle'
  | 'driver'
  | 'challan'
  | 'ewayNeeded'
  | 'made'
  | 'arrival';

const muted = 'text-text-muted text-body-dense';

/**
 * The steps of a dispatch, with the times the record holds: when it left and when it arrived. Who
 * picked it and when is not recorded, so that step says neither.
 */
export async function DispatchSteps({
  dispatch,
  held,
  now,
}: {
  dispatch: DispatchSheetDto;
  /** Something still keeps the ready dispatch from leaving. */
  held: boolean;
  now: Date;
}) {
  const t = await getTranslations('dispatch.steps');
  const day = await dayWords(now);
  const { state } = dispatch;
  if (state === 'cancelled') return null;
  // How many steps are behind it: picked, cleared to leave, on the road, delivered.
  const done = { draft: 0, ready: held ? 1 : 2, in_transit: 3, delivered: 4 }[state];
  const left = linesLeft(dispatch);
  const details: (string | undefined)[] = [
    done === 0 ? (left === 0 ? t('allPicked') : t('left', { count: left })) : undefined,
    done === 1 ? t('waits') : undefined,
    dispatch.departedAt === null ? undefined : day(dispatch.departedAt),
    dispatch.deliveredAt === null ? undefined : day(dispatch.deliveredAt),
  ];
  const names = [
    t('picked'),
    t('cleared'),
    dispatch.kind === 'collect' ? t('handedOver') : t('onTheRoad'),
    t('delivered'),
  ];
  const stateOf = (i: number): StepState => (i < done ? 'done' : i === done ? 'now' : 'next');
  const at = Math.min(done, names.length - 1);
  const next = names[done + 1];
  return (
    <StepLine
      label={t('label')}
      steps={names.map((name, i) => {
        const detail = details[i];
        return {
          id: String(i),
          name,
          state: stateOf(i),
          stateText: t(`state.${stateOf(i)}`),
          ...(detail === undefined ? {} : { detail }),
        };
      })}
      progressText={t('progress', {
        step: at + 1,
        steps: names.length,
        name: names[at] ?? '',
      })}
      {...(next === undefined ? {} : { nextText: t('next', { name: next }) })}
      allLabel={t('all')}
    />
  );
}

/** What a dispatch carries: each line with its serial numbers, and how much of it is picked. */
export async function Carries({
  dispatch,
  bins,
}: {
  dispatch: DispatchSheetDto;
  /** Where each line is picked from, while it is being picked. */
  bins: PickBinsDto | undefined;
}) {
  const t = await getTranslations('dispatch.sheet');
  const picking = dispatch.state === 'draft';
  const valued = dispatch.lines.some((line) => line.value !== null);
  const shelfOf = (line: DispatchLineDto) => bins?.lines.find((entry) => entry.lineId === line.id);
  return (
    <Section title={t('linesCaption')} note={String(dispatch.lines.length)}>
      <PlainTable
        caption={t('linesCaption')}
        rows={dispatch.lines}
        rowKey={(line) => line.id}
        columns={[
          {
            id: 'item',
            header: t('item'),
            primary: true,
            cell: (line) => (
              <span className="flex flex-col">
                <span className="font-semibold">{line.itemName}</span>
                <span className={muted}>
                  {line.kitName === null
                    ? line.sku
                    : t('partOf', { kit: line.kitName, sku: line.sku })}
                  {line.hsn === null ? null : `, ${t('hsnOf', { code: line.hsn })}`}
                </span>
                {line.serials.length === 0 ? null : line.serials.length <= SERIALS_SHOWN ? (
                  <span className={muted}>{line.serials.join(', ')}</span>
                ) : (
                  <Fold
                    title={
                      <span className={muted}>
                        {t('serialCount', { count: line.serials.length })}
                      </span>
                    }
                  >
                    <span className={muted}>{line.serials.join(', ')}</span>
                  </Fold>
                )}
              </span>
            ),
          },
          ...(picking && bins !== undefined
            ? [
                {
                  id: 'bin',
                  header: t('bin'),
                  cell: (line: DispatchLineDto) => {
                    const shelf = shelfOf(line);
                    const from = shelf?.bins.map((bin) => bin.code).join(', ') ?? '';
                    if (from !== '') return from;
                    return (
                      <span className="text-text-muted">
                        {shelf?.counted === true ? t('beingCounted') : t('noBin')}
                      </span>
                    );
                  },
                },
              ]
            : []),
          ...(valued
            ? [
                {
                  id: 'value',
                  header: t('lineValue'),
                  align: 'end' as const,
                  numeric: true,
                  cell: (line: DispatchLineDto) =>
                    line.value === null ? '' : formatRupees(line.value),
                },
              ]
            : []),
          {
            id: 'qty',
            header: picking ? t('picked') : t('qty'),
            align: 'end',
            numeric: true,
            cell: (line) =>
              picking || Number(line.qtyPicked) < Number(line.qty)
                ? t('pickedOf', { picked: plainQty(line.qtyPicked), qty: plainQty(line.qty) })
                : plainQty(line.qty),
          },
        ]}
      />
    </Section>
  );
}

/**
 * What is said beside the challan's number: that it is being printed, or, once its dispatch is
 * cancelled, that it is printed again with that mark and that a driver may hold the first.
 */
function challanNoteOf({
  challan,
  state,
}: DispatchSheetDto):
  'challanPrinting' | 'cancelledChallanPrinting' | 'challanPrintedBefore' | undefined {
  if (challan === null) return undefined;
  if (state !== 'cancelled') return challan.pdfFileId === null ? 'challanPrinting' : undefined;
  if (challan.cancelledPdfFileId === null) return 'cancelledChallanPrinting';
  return challan.pdfFileId === null ? undefined : 'challanPrintedBefore';
}

/**
 * A dispatch's facts (docs/03-roadmap-appendix/phase3.md §8.1), rendered on the server: what it
 * carries, what is checked before it leaves, the trip, its e-way bills and packages. A delivery's
 * values are the order's prices with GST, each line's only for whoever reads an order's amounts; a
 * transfer's consignment value arrives only for a holder of `finance.cost.read`, its lines never
 * with one.
 */
export async function DispatchSheet({
  dispatch,
  arrival,
  bins,
  opensOrder,
  now,
  children,
}: {
  dispatch: DispatchSheetDto;
  /** F3: the arrival, when the engineer recorded it in the field app. */
  arrival: ArrivalRecordDto | null;
  bins: PickBinsDto | undefined;
  /** Whether the reader opens the dispatch's order. */
  opensOrder: boolean;
  now: Date;
  /** What stands under the lines: leftover stock to use. */
  children?: ReactNode;
}) {
  const t = await getTranslations('dispatch');
  const day = await dayWords(now);
  const { challan } = dispatch;
  const challanNote = challanNoteOf(dispatch);
  const order = dispatch.soNo ?? t('orderHidden');
  const goesTo = [dispatch.customerName, ...dispatch.addressLines]
    .filter((part) => part !== null)
    .join(', ');
  const fact = (id: TripFact, value: ReactNode, numeric = false): CardField => ({
    id,
    label: t(`trip.${id}`),
    value,
    ...(numeric ? { numeric } : {}),
  });
  const trip: CardField[] = [
    ...(dispatch.kind === 'transfer'
      ? []
      : [
          fact(
            'order',
            opensOrder && dispatch.salesOrderId !== null && dispatch.soNo !== null ? (
              <Link
                href={orderHref(dispatch.entityId, dispatch.salesOrderId)}
                className="text-accent-text hover:underline"
              >
                {order}
              </Link>
            ) : (
              order
            ),
            true,
          ),
        ]),
    fact('from', dispatch.fromHubName),
    fact(
      'to',
      dispatch.kind === 'transfer'
        ? (dispatch.toHubName ?? '')
        : dispatch.kind === 'collect'
          ? t('work.collects')
          : goesTo || t('orderHidden'),
    ),
    ...(dispatch.consignmentValue === null
      ? []
      : [fact('value', formatRupees(dispatch.consignmentValue), true)]),
    fact('vehicle', dispatch.vehicleNo ?? t('trip.notRecorded'), true),
    ...(dispatch.driverName === null && dispatch.driverPhone === null
      ? []
      : [
          fact(
            'driver',
            [dispatch.driverName, dispatch.driverPhone].filter((p) => p !== null).join(', '),
          ),
        ]),
    ...(challan === null
      ? []
      : [
          fact(
            'challan',
            <>
              <span className="tabular-nums">{challan.challanNo}</span>
              {challanNote === undefined ? null : (
                <span role="status" className={`${muted} block font-normal`}>
                  {t(`trip.${challanNote}`)}
                </span>
              )}
            </>,
          ),
        ]),
    ...(dispatch.needsEwayBill === null
      ? []
      : [fact('ewayNeeded', dispatch.needsEwayBill ? t('trip.yes') : t('trip.no'))]),
    fact('made', <time dateTime={dispatch.createdAt}>{day(dispatch.createdAt)}</time>, true),
    // F3: who recorded the arrival in the field app, and where and when the photo was taken.
    ...(arrival?.recordedInApp === true
      ? [
          fact(
            'arrival',
            <span className="flex flex-col gap-0.5">
              <span>{arrival.recordedByName ?? t('trip.someone')}</span>
              <PhotoPlace capture={arrival.capture} />
            </span>,
          ),
        ]
      : []),
  ];
  return (
    <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-8">
        <Carries dispatch={dispatch} bins={bins} />
        {children}
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        {/* J8: the bill, payment, loan and panel checks before it leaves. */}
        <DispatchGates dispatch={dispatch} />
        <Section title={t('trip.title')}>
          <Facts items={trip} />
        </Section>
        {dispatch.ewayBills.length === 0 ? null : (
          <Section title={t('sheet.ewayBills')}>
            <Facts
              items={dispatch.ewayBills.map((bill, i) => ({
                id: bill.id,
                label: (
                  <>
                    <span className="tabular-nums">{bill.ewbNo}</span>
                    <span className="text-body-dense block">
                      {[
                        ...(i === 0 ? [t('sheet.latest')] : []),
                        ...(bill.vehicleNo === null ? [] : [bill.vehicleNo]),
                      ].join(', ')}
                    </span>
                  </>
                ),
                value: (
                  <time dateTime={bill.validUntil}>
                    {t('sheet.until', { when: day(bill.validUntil) })}
                  </time>
                ),
              }))}
            />
          </Section>
        )}
        {dispatch.packages.length === 0 ? null : (
          <Section title={t('sheet.packages')}>
            <ul className="flex flex-col gap-1.5">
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
          </Section>
        )}
      </div>
    </div>
  );
}
