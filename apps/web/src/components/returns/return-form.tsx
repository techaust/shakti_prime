'use client';

import type { ReturnLineInput, ReturnSourceDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { createReturn } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { returnHref, typedQty } from '../../screens/returns';
import { ScanField } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * A new return (docs/03-roadmap-appendix/phase3.md §9.1): from a delivered dispatch, the goods the
 * customer sends back; from a posted receipt, the goods going back to the supplier. Each line takes
 * a quantity, or its serials by U2's scan field (a handheld scanner, the camera, or typed), only
 * those that may come back; a supplier line of an untracked item names the bin it leaves from. The
 * return is made as a draft; its sheet then receives or sends it.
 */
export function ReturnForm({ source }: { source: ReturnSourceDto }) {
  const t = useTranslations('returns.form');
  const router = useRouter();
  const create = useCommand(createReturn);
  const [codes, setCodes] = useState<Record<string, string[]>>({});
  const [missing, setMissing] = useState(false);

  function resolver(allowed: readonly string[]) {
    return (code: string): ScanResolution => {
      const found = allowed.find((s) => s.toLowerCase() === code.trim().toLowerCase());
      return found === undefined ? { verdict: 'unknown' } : { verdict: 'known', value: found };
    };
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const lines = source.lines.flatMap((l): ReturnLineInput[] => {
      if (l.tracked) {
        const serialNos = codes[l.sourceLineId] ?? [];
        return serialNos.length === 0 ? [] : [{ sourceLineId: l.sourceLineId, serialNos }];
      }
      const qty = typedQty(formText(data, `qty-${l.sourceLineId}`));
      if (qty === undefined) return [];
      const binId = formText(data, `bin-${l.sourceLineId}`);
      return [{ sourceLineId: l.sourceLineId, qty, ...(binId === '' ? {} : { binId }) }];
    });
    setMissing(lines.length === 0);
    if (lines.length === 0) return;
    const reason = formText(data, 'reason');
    const input =
      source.kind === 'customer'
        ? {
            entityId: source.entityId,
            kind: 'customer',
            dispatchId: source.sourceId,
            reason,
            lines,
          }
        : {
            entityId: source.entityId,
            kind: 'supplier',
            goodsReceiptId: source.sourceId,
            reason,
            lines,
          };
    create.run(input, (answer) => {
      router.push(returnHref(answer.returnId));
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-5" noValidate>
      {source.lines.map((l) => (
        <fieldset
          key={l.sourceLineId}
          className="border-border flex flex-col gap-3 rounded-lg border p-4"
        >
          <legend className="px-1 font-medium">
            {l.itemName} <span className="text-text-muted text-sm">{l.sku}</span>
          </legend>
          <p className="text-text-muted text-sm">
            {t('available', { qty: plainQty(l.available) })}
          </p>
          {l.tracked ? (
            <ScanField
              id={`return-scan-${l.sourceLineId}`}
              label={t('serials')}
              helper={t('serialsHelper')}
              codes={codes[l.sourceLineId] ?? []}
              onCodesChange={(next) => {
                setCodes((current) => ({ ...current, [l.sourceLineId]: next }));
              }}
              resolve={resolver(l.serials)}
              expected={l.serials.length}
              disabled={l.serials.length === 0}
            />
          ) : (
            <Field id={`return-qty-${l.sourceLineId}`} label={t('qty')} helper={t('qtyHelper')}>
              <Input
                name={`qty-${l.sourceLineId}`}
                inputMode="decimal"
                autoComplete="off"
                disabled={Number(l.available) <= 0}
              />
            </Field>
          )}
          {source.kind === 'supplier' && !l.tracked ? (
            <Field id={`return-bin-${l.sourceLineId}`} label={t('bin')}>
              <Select name={`bin-${l.sourceLineId}`} defaultValue={l.binId ?? ''}>
                {source.bins.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </fieldset>
      ))}
      <Field id="return-reason" label={t('reason')} helper={t('reasonHelper')}>
        <Textarea name="reason" required maxLength={300} rows={3} />
      </Field>
      {missing ? (
        <p role="alert" className="text-danger text-sm">
          {t('nothing')}
        </p>
      ) : null}
      {create.failure === undefined ? null : <FailureMessage failure={create.failure} />}
      <div>
        <Button type="submit" pending={create.pending}>
          {source.kind === 'customer' ? t('createCustomer') : t('createSupplier')}
        </Button>
      </div>
    </form>
  );
}
