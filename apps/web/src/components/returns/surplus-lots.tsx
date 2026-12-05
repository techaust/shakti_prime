'use client';

import type { SurplusListDto, SurplusLotDto } from '@shakti/contracts';
import { Button, Field, Input, StatusBadge, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listSurplus, scrapSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { formatDateTime } from '../../screens/format';
import { SURPLUS_STATE_TONE, typedQty } from '../../screens/returns';
import { FormDialog } from '../dispatch/dispatch-actions';
import { ScrollTable } from '../home/scroll-table';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * A company's leftover stock in one state (docs/03-roadmap-appendix/phase3.md §9.1): each lot's
 * item and serial, its hub and bin, how much, where it came from and when. No value: leftover stock
 * is at zero. A holder of `inventory.stock.adjust` writes part or all of an available lot off, with
 * why.
 */
export function SurplusLots({
  initial,
  entityId,
  state,
  canWriteOff,
}: {
  initial: SurplusListDto;
  entityId: number;
  state: SurplusLotDto['state'];
  canWriteOff: boolean;
}) {
  const t = useTranslations('returns.surplus');
  const states = useTranslations('returns.surplusStates');
  const sources = useTranslations('returns.sources');
  const common = useTranslations('common');
  const router = useRouter();
  const [rows, setRows] = useState(initial.items);
  const [next, setNext] = useState(initial.next);
  const [writingOff, setWritingOff] = useState<SurplusLotDto | undefined>();
  const { load, pending, failure } = useQuery<SurplusListDto>();
  const scrap = useCommand(scrapSurplus);
  const offered = canWriteOff && state === 'available';

  if (rows.length === 0) return <p className="text-text-muted text-sm">{t(`empty.${state}`)}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ScrollTable label={t('caption')}>
        <table className="w-full text-sm">
          <caption className="sr-only">{t('caption')}</caption>
          <thead className="bg-surface-2 text-text-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('columns.item')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('columns.hub')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('columns.qty')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('columns.source')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('columns.state')}
              </th>
              {offered ? (
                <th scope="col" className="px-3 py-2 font-medium">
                  <span className="sr-only">{t('columns.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((lot) => (
              <tr key={lot.id} className="border-border border-t">
                <td className="px-3 py-2">
                  <span className="font-medium">{lot.itemName}</span>
                  <span className="text-text-muted block text-xs">
                    {lot.serialNo === null ? lot.sku : `${lot.sku} · ${lot.serialNo}`}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {lot.hubName}
                  <span className="text-text-muted block text-xs">{lot.binCode}</span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{plainQty(lot.qty)}</td>
                <td className="px-3 py-2">
                  {sources(lot.sourceKind)}
                  <span className="text-text-muted block text-xs">
                    <time dateTime={lot.createdAt}>{formatDateTime(lot.createdAt)}</time>
                  </span>
                </td>
                <td className="px-3 py-2">
                  <StatusBadge tone={SURPLUS_STATE_TONE[lot.state]}>
                    {states(lot.state)}
                  </StatusBadge>
                </td>
                {offered ? (
                  <td className="px-3 py-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={t('writeOffLabel', { item: lot.itemName })}
                      onClick={() => {
                        setWritingOff(lot);
                      }}
                    >
                      {t('writeOff')}
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {failure === undefined ? null : <FailureMessage failure={failure} />}
      {next === null ? null : (
        <div>
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => {
              load(
                () => listSurplus({ entityId, state, limit: 50, after: next }),
                (page) => {
                  setRows((current) => [...current, ...page.items]);
                  setNext(page.next);
                },
              );
            }}
          >
            {common('loadMore')}
          </Button>
        </div>
      )}
      {writingOff === undefined ? null : (
        <FormDialog
          id="surplus-write-off"
          title={t('writeOffTitle', { item: writingOff.itemName })}
          intro={t('writeOffIntro', { qty: plainQty(writingOff.qty), hub: writingOff.hubName })}
          confirm={t('writeOffConfirm')}
          danger
          pending={scrap.pending}
          failure={scrap.failure}
          onClose={() => {
            setWritingOff(undefined);
          }}
          onSubmit={(data) => {
            scrap.run(
              {
                entityId,
                lotId: writingOff.id,
                qty:
                  writingOff.serialNo === null
                    ? (typedQty(formText(data, 'qty')) ?? '')
                    : writingOff.qty,
                reason: formText(data, 'reason'),
              },
              () => {
                toast.success(t('writtenOff', { item: writingOff.itemName }));
                setWritingOff(undefined);
                router.refresh();
              },
            );
          }}
        >
          {writingOff.serialNo === null ? (
            <Field id="surplus-write-off-qty" label={t('qty')}>
              <Input
                name="qty"
                inputMode="decimal"
                defaultValue={plainQty(writingOff.qty)}
                required
                autoComplete="off"
              />
            </Field>
          ) : null}
          <Field id="surplus-write-off-reason" label={t('reason')}>
            <Textarea name="reason" required maxLength={300} rows={3} />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}
