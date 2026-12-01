'use client';

import type { DispatchLineDto } from '@shakti/contracts';
import { Button, Field, Input, StatusBadge, toast } from '@shakti/ui';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { pickDispatch, resolveDispatchScan } from '../../actions/dispatch';
import { dispatchHref, linePicked, plainQty } from '../../screens/dispatch';
import { ScanField } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';

/** Three decimals, as the ledger keeps a quantity. */
function stockQty(value: string): string | undefined {
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(value)) return undefined;
  const [whole = '0', part = ''] = value.split('.');
  return `${whole}.${part.padEnd(3, '0')}`;
}

/**
 * The picking screen (docs/03-roadmap-appendix/phase3.md §8.1, question 8 (a)), made for a phone
 * held in one hand: the dispatch's lines as large rows, one chosen at a time. A line of an item
 * tracked by serial takes its serials by U2's scan field (a handheld scanner, the camera, or typed),
 * each read as Q1's label or as the maker's number (`resolveDispatchScan`); another line takes a
 * quantity. Pick moves them into the hub's dispatch bin; only a serial held for the order line is
 * taken, which the pick itself checks.
 */
export function PickingScreen({
  entityId,
  dispatchId,
  lines,
}: {
  entityId: number;
  dispatchId: string;
  lines: DispatchLineDto[];
}) {
  const t = useTranslations('dispatch.picking');
  const router = useRouter();
  const open = lines.filter((l) => !linePicked(l));
  const [chosen, setChosen] = useState<string | undefined>(open[0]?.id);
  const [codes, setCodes] = useState<string[]>([]);
  const pick = useCommand(pickDispatch);
  // The chosen line while it is still open, else the first open one; once every line is picked,
  // none is chosen and the screen says so.
  const line = lines.find((l) => l.id === chosen && !linePicked(l)) ?? open[0];
  const left = line === undefined ? 0 : Number(line.qty) - Number(line.qtyPicked);

  async function resolve(code: string): Promise<ScanResolution> {
    if (line === undefined) return { verdict: 'unknown' };
    const answer = await settle(() =>
      resolveDispatchScan({ entityId, dispatchId, lineId: line.id, code }),
    );
    if (!answer.ok) return { verdict: 'unknown' };
    return answer.data.verdict === 'known'
      ? { verdict: 'known', value: answer.data.value }
      : { verdict: answer.data.verdict };
  }

  function picked(qty: string) {
    toast.success(t('picked', { qty: plainQty(qty), item: line?.itemName ?? '' }));
    setCodes([]);
    router.refresh();
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (line === undefined) return;
    if (line.tracked) {
      if (codes.length === 0) return;
      pick.run({ entityId, dispatchId, lineId: line.id, serialNos: codes }, (answer) => {
        picked(answer.qtyPicked);
      });
      return;
    }
    const qty = stockQty(formText(new FormData(e.currentTarget), 'qty'));
    pick.run({ entityId, dispatchId, lineId: line.id, qty: qty ?? '' }, (answer) => {
      picked(answer.qtyPicked);
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <ul className="flex flex-col gap-2" aria-label={t('lines')}>
        {lines.map((l) => {
          const done = linePicked(l);
          return (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={l.id === line?.id}
                disabled={done}
                onClick={() => {
                  setChosen(l.id);
                  setCodes([]);
                }}
                className={
                  l.id === line?.id
                    ? 'border-accent bg-surface-2 flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border-2 px-4 py-3 text-left'
                    : 'border-border flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left disabled:opacity-60'
                }
              >
                <span className="flex flex-col">
                  <span className="font-medium">{l.itemName}</span>
                  <span className="text-text-muted text-xs">{l.sku}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="tabular-nums">
                    {t('progress', { picked: plainQty(l.qtyPicked), qty: plainQty(l.qty) })}
                  </span>
                  {done ? <StatusBadge tone="success">{t('done')}</StatusBadge> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {line === undefined ? (
        <p role="status" className="text-text-muted">
          {t('allPicked')}
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <h2 className="text-h3">{t('picking', { item: line.itemName })}</h2>
          {line.tracked ? (
            <ScanField
              id={`pick-scan-${line.id}`}
              label={t('scan')}
              helper={t('scanHelper', { left: plainQty(String(left)) })}
              codes={codes}
              onCodesChange={setCodes}
              resolve={resolve}
              expected={left}
            />
          ) : (
            <Field
              id={`pick-qty-${line.id}`}
              label={t('qty')}
              helper={t('qtyHelper', { left: plainQty(String(left)) })}
            >
              <Input
                name="qty"
                inputMode="decimal"
                defaultValue={plainQty(String(left))}
                required
              />
            </Field>
          )}
          {pick.failure === undefined ? null : <FailureMessage failure={pick.failure} />}
          <Button
            type="submit"
            pending={pick.pending}
            disabled={line.tracked && codes.length === 0}
          >
            {line.tracked ? t('pickSerials', { count: codes.length }) : t('pickQty')}
          </Button>
        </form>
      )}
      <Button asChild variant="secondary">
        <Link href={dispatchHref(dispatchId)}>{t('back')}</Link>
      </Button>
    </div>
  );
}
