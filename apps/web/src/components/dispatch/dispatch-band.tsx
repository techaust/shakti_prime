import type { DispatchHold, DispatchSheetDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { pickHref, type DispatchActions } from '../../screens/dispatch';
import { TaskButton } from './dispatch-tasks';
import { dayWords, EWAY_HOLDS } from './dispatch-words';

/** How many lines are still to be picked. */
export const linesLeft = (dispatch: Pick<DispatchSheetDto, 'lines'>) =>
  dispatch.lines.filter((line) => Number(line.qtyPicked) < Number(line.qty)).length;

/**
 * The one thing a dispatch waits for (docs/03-roadmap-appendix/phase3.md §8.1), with its button for
 * a person who may do it, or who does: what is still to pick, that it can be marked ready, each
 * thing a ready one may not leave without, its bill that runs out on the road, its arrival. A
 * delivered one waits for nothing.
 */
export async function DispatchBand({
  dispatch,
  holds,
  allowed,
  billEnds,
  now,
}: {
  dispatch: DispatchSheetDto;
  holds: readonly DispatchHold[];
  allowed: DispatchActions;
  /** On the road, its e-way bill has run out or is about to. */
  billEnds: boolean;
  now: Date;
}) {
  const t = await getTranslations('dispatch.band');
  const day = await dayWords(now);
  const [bill] = dispatch.ewayBills;
  const band = (
    title: string,
    detail: string,
    action: ReactNode | undefined,
    who: string,
  ): ReactNode => (
    <WaitBand
      tone={action === undefined ? 'others' : 'you'}
      title={title}
      detail={detail}
      {...(action === undefined ? { who } : { action })}
    />
  );
  switch (dispatch.state) {
    case 'draft': {
      const left = linesLeft(dispatch);
      const started = dispatch.lines.some((line) => Number(line.qtyPicked) > 0);
      if (left > 0) {
        return band(
          t('toPick', { count: left }),
          t('toPickNote', { hub: dispatch.fromHubName }),
          allowed.pick ? (
            <Button asChild>
              <Link href={pickHref(dispatch.id)}>{started ? t('goOnPicking') : t('pick')}</Link>
            </Button>
          ) : undefined,
          t('storePicks'),
        );
      }
      return band(
        t('picked'),
        t('pickedNote'),
        allowed.ready ? <TaskButton task="ready">{t('markReady')}</TaskButton> : undefined,
        t('storeReadies'),
      );
    }
    case 'ready': {
      const [hold, ...more] = holds;
      if (hold === undefined) {
        return band(
          t('inPlace'),
          bill === undefined
            ? t('inPlaceNote')
            : t('billValid', { when: day(bill.validUntil), vehicle: bill.vehicleNo ?? 'none' }),
          allowed.depart ? <TaskButton task="depart">{t('sendOff')}</TaskButton> : undefined,
          t('storeSends'),
        );
      }
      return band(
        t(`holds.${hold}.title`),
        [
          t(`holds.${hold}.detail`),
          ...(more.length === 0 ? [] : [t('moreHolds', { count: more.length })]),
        ].join(' '),
        EWAY_HOLDS.has(hold) && allowed.eway ? (
          <TaskButton task="eway">{t('recordBill')}</TaskButton>
        ) : undefined,
        t(`holds.${hold}.who`),
      );
    }
    case 'in_transit': {
      if (billEnds && bill !== undefined) {
        const over = Date.parse(bill.validUntil) <= now.getTime();
        return band(
          over ? t('billOver') : t('billEnds'),
          t('billEndsNote', { when: day(bill.validUntil) }),
          allowed.eway ? (
            <TaskButton task="eway">{t('recordNewBill')}</TaskButton>
          ) : allowed.deliver ? (
            <TaskButton task="deliver">{t('recordArrival')}</TaskButton>
          ) : undefined,
          t('billWho'),
        );
      }
      const to = dispatch.kind === 'transfer' ? dispatch.toHubName : dispatch.place;
      return band(
        dispatch.kind === 'collect'
          ? t('handedOver')
          : to === null
            ? t('onTheWay')
            : t('onTheWayTo', { place: to }),
        dispatch.driverName === null
          ? t('arrivalNote')
          : t('arrivalNoteDriver', { driver: dispatch.driverName }),
        allowed.deliver ? (
          <TaskButton task="deliver">{t('recordArrival')}</TaskButton>
        ) : undefined,
        t('storeArrival'),
      );
    }
    case 'cancelled':
      return (
        <NoticeBand
          tone="plain"
          title={t('cancelled')}
          {...(dispatch.cancelReason === null ? {} : { detail: dispatch.cancelReason })}
        />
      );
    case 'delivered':
      return null;
  }
}
