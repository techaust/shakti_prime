'use client';

import type {
  ExtendAuthority,
  HubDto,
  ReservationListDto,
  ReservationRowDto,
} from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { listReservations } from '../../actions/reservations';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { ChangeDialog, type OpenHoldChange } from './hold-change-dialog';
import { HoldsTable } from './holds-table';

/**
 * The stock held for an order (H2, docs/03-roadmap-appendix/phase3.md §7.1), item by item, as the
 * item's page shows it order by order (`HoldsTable`): with Extend (once; the Inventory Manager or
 * the General Manager), and moving it or letting it go (the Inventory Manager) for whoever holds
 * the grant. Shown only to a holder of `inventory.stock.read`, whose read it is.
 */
export function ReservationsPanel({
  entityId,
  orderId,
  initial,
  hubs,
  today,
  extendAuthority,
  canAdjust,
}: {
  entityId: number;
  orderId: string;
  initial: ReservationListDto;
  hubs: readonly HubDto[];
  /** The day in India, as `YYYY-MM-DD`. */
  today: string;
  /** The grant the viewer extends with, or null when they may not. */
  extendAuthority: ExtendAuthority | null;
  canAdjust: boolean;
}) {
  const t = useTranslations('holds.reservations');
  const [list, setList] = useState(initial);
  const [open, setOpen] = useState<OpenHoldChange | undefined>();
  const { load, failure } = useQuery<ReservationListDto>();
  const close = () => {
    setOpen(undefined);
  };
  const place = (r: ReservationRowDto) => t('place', { hub: r.hubName, bin: r.binCode });

  return (
    <section className="flex flex-col gap-2" aria-labelledby="reservations-heading">
      <h2 id="reservations-heading" className="text-h3">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">{t('orderIntro')}</p>
      <FailureMessage failure={failure} />
      {list.items.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <HoldsTable
          header={t('columns.item')}
          // Beside the order's own column there is no room for one of the places.
          place={false}
          rows={list.items.map((hold) => ({
            hold,
            // An item held in two bins has two rows, which only the place tells apart.
            who: `${hold.itemName}, ${place(hold)}`,
            first: (
              <span className="flex flex-col">
                <span className="break-words">{hold.itemName}</span>
                <span className="text-text-muted text-xs font-normal">
                  {hold.linePosition === null
                    ? hold.sku
                    : `${hold.sku} · ${t('line', { position: hold.linePosition })}`}
                </span>
                <span className="text-text-muted text-xs font-normal">{place(hold)}</span>
              </span>
            ),
          }))}
          today={today}
          rights={{ extend: extendAuthority, adjust: canAdjust }}
          onAsk={(change, row, button) => {
            setOpen({ change, row, returnFocusTo: () => [button()] });
          }}
        />
      )}
      {list.more ? <p className="text-text-muted text-sm">{t('more')}</p> : null}
      {open === undefined ? null : (
        <ChangeDialog
          open={open}
          hubs={hubs}
          extendAuthority={extendAuthority}
          onClose={close}
          onDone={(message) => {
            close();
            toast.success(message);
            load(() => listReservations({ entityId, orderId }), setList);
          }}
        />
      )}
    </section>
  );
}
