'use client';

import type { ReturnSourceDto } from '@shakti/contracts';
import { Button, Field, Input, Textarea } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { logSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { typedQty } from '../../screens/returns';
import { ScanField } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * Leftovers back from a delivered dispatch (docs/03-roadmap-appendix/phase3.md §9.1, question 11
 * (a)): material the job did not use, logged into the hub's bin for leftover stock at zero value.
 * Each item takes a quantity, or its serials by U2's scan field; the order's delivered quantity
 * does not change, since a leftover is not a return.
 */
export function LogLeftoversForm({ source }: { source: ReturnSourceDto }) {
  const t = useTranslations('returns.log');
  const router = useRouter();
  const log = useCommand(logSurplus);
  const [codes, setCodes] = useState<Record<string, string[]>>({});
  const [missing, setMissing] = useState(false);
  // One entry per item: the dispatch's lines of an item (a kit's part beside the item) together.
  const items = [...new Map(source.lines.map((l) => [l.itemId, l])).values()].map((l) => ({
    ...l,
    serials: source.lines.filter((x) => x.itemId === l.itemId).flatMap((x) => x.serials),
  }));

  function resolver(allowed: readonly string[]) {
    return (code: string): ScanResolution => {
      const found = allowed.find((s) => s.toLowerCase() === code.trim().toLowerCase());
      return found === undefined ? { verdict: 'unknown' } : { verdict: 'known', value: found };
    };
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const lines = items.flatMap(
      (l): ({ itemId: string; serialNos: string[] } | { itemId: string; qty: string })[] => {
        if (l.tracked) {
          const serialNos = codes[l.itemId] ?? [];
          return serialNos.length === 0 ? [] : [{ itemId: l.itemId, serialNos }];
        }
        const qty = typedQty(formText(data, `qty-${l.itemId}`));
        return qty === undefined ? [] : [{ itemId: l.itemId, qty }];
      },
    );
    setMissing(lines.length === 0);
    if (lines.length === 0) return;
    const note = formText(data, 'note');
    log.run(
      {
        entityId: source.entityId,
        source: 'dispatch',
        dispatchId: source.sourceId,
        lines,
        ...(note === '' ? {} : { note }),
      },
      () => {
        router.push(`/inventory/surplus?company=${String(source.entityId)}` as Route);
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-5" noValidate>
      {items.map((l) => (
        <fieldset
          key={l.itemId}
          className="border-border flex flex-col gap-3 rounded-lg border p-4"
        >
          <legend className="px-1 font-medium">
            {l.itemName} <span className="text-text-muted text-sm">{l.sku}</span>
          </legend>
          {l.tracked ? (
            <ScanField
              id={`leftover-scan-${l.itemId}`}
              label={t('serials')}
              helper={t('serialsHelper')}
              codes={codes[l.itemId] ?? []}
              onCodesChange={(next) => {
                setCodes((current) => ({ ...current, [l.itemId]: next }));
              }}
              resolve={resolver(l.serials)}
              expected={l.serials.length}
              disabled={l.serials.length === 0}
            />
          ) : (
            <Field
              id={`leftover-qty-${l.itemId}`}
              label={t('qty')}
              helper={t('qtyHelper', { qty: plainQty(l.available) })}
            >
              <Input name={`qty-${l.itemId}`} inputMode="decimal" autoComplete="off" />
            </Field>
          )}
        </fieldset>
      ))}
      <Field id="leftover-note" label={t('note')}>
        <Textarea name="note" maxLength={300} rows={2} />
      </Field>
      {missing ? (
        <p role="alert" className="text-danger text-sm">
          {t('nothing')}
        </p>
      ) : null}
      {log.failure === undefined ? null : <FailureMessage failure={log.failure} />}
      <div>
        <Button type="submit" pending={log.pending}>
          {t('submit')}
        </Button>
      </div>
    </form>
  );
}
