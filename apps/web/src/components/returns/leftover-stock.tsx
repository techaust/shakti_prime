'use client';

import type { SurplusSuggestionsDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { reuseSurplus, unholdSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { typedQty } from '../../screens/returns';
import { FormDialog } from '../dispatch/dispatch-actions';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** A dispatch line as the leftover stock section reads it. */
export interface LeftoverLine {
  id: string;
  itemId: string;
  itemName: string;
  /** What is still to pick on the line. */
  open: number;
}

/**
 * Leftover stock suggested on a dispatch (docs/03-roadmap-appendix/phase3.md §9.1, point 7): for
 * each line, the leftover stock of its item by hub, and what the line holds already. On a draft
 * dispatch a holder of `inventory.dispatch.write` takes the leftovers of the dispatch's hub for a
 * line (they leave with it at zero value, and as much of the line's reservation is freed), or puts
 * them back. Nothing is shown when no line's item has leftover stock.
 */
export function LeftoverStock({
  entityId,
  dispatchId,
  lines,
  suggestions,
  canUse,
}: {
  entityId: number;
  dispatchId: string;
  lines: LeftoverLine[];
  suggestions: SurplusSuggestionsDto;
  canUse: boolean;
}) {
  const t = useTranslations('returns.leftovers');
  const router = useRouter();
  const [using, setUsing] = useState<LeftoverLine | undefined>();
  const reuse = useCommand(reuseSurplus);
  const unhold = useCommand(unholdSurplus);
  const shown = lines.filter(
    (l) =>
      suggestions.items.some((s) => s.itemId === l.itemId) ||
      suggestions.held.some((h) => h.lineId === l.id),
  );
  if (shown.length === 0) return null;
  const here = (itemId: string) =>
    suggestions.items.find((s) => s.itemId === itemId && s.hubId === suggestions.dispatchHubId);
  const usingHere = using === undefined ? undefined : here(using.itemId);
  return (
    <section aria-labelledby="leftover-stock" className="flex flex-col gap-2">
      <h2 id="leftover-stock" className="text-h3">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">{t('intro')}</p>
      <ul className="flex flex-col gap-2">
        {shown.map((l) => {
          const held = suggestions.held.find((h) => h.lineId === l.id);
          const atHub = here(l.itemId);
          return (
            <li
              key={l.id}
              className="border-border flex flex-col gap-1 rounded-md border p-3 text-sm"
            >
              <span className="font-medium">{l.itemName}</span>
              {suggestions.items
                .filter((s) => s.itemId === l.itemId)
                .map((s) => (
                  <span key={s.hubId} className="text-text-muted">
                    {t('atHub', { qty: plainQty(s.qty), hub: s.hubName })}
                  </span>
                ))}
              {held === undefined ? null : <span>{t('held', { qty: plainQty(held.qty) })}</span>}
              {canUse ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {atHub !== undefined && l.open > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={t('useLabel', { item: l.itemName })}
                      onClick={() => {
                        setUsing(l);
                      }}
                    >
                      {t('use')}
                    </Button>
                  ) : null}
                  {held === undefined ? null : (
                    <Button
                      size="sm"
                      variant="secondary"
                      pending={unhold.pending}
                      aria-label={t('putBackLabel', { item: l.itemName })}
                      onClick={() => {
                        unhold.run({ entityId, dispatchId, lineId: l.id }, () => {
                          toast.success(t('putBackDone', { item: l.itemName }));
                          router.refresh();
                        });
                      }}
                    >
                      {t('putBack')}
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {unhold.failure === undefined ? null : (
        <p role="alert" className="text-danger text-sm">
          {t('putBackFailed')}
        </p>
      )}
      {using === undefined || usingHere === undefined ? null : (
        <FormDialog
          id="leftover-use"
          title={t('useTitle', { item: using.itemName })}
          intro={t('useIntro', { open: plainQty(String(using.open)) })}
          confirm={t('useConfirm')}
          pending={reuse.pending}
          failure={reuse.failure}
          onClose={() => {
            setUsing(undefined);
          }}
          onSubmit={(data) => {
            const lots = usingHere.lots.flatMap((lot) => {
              const qty =
                lot.serialNo === null
                  ? typedQty(formText(data, `lot-${lot.lotId}`))
                  : data.get(`lot-${lot.lotId}`) === 'on'
                    ? '1'
                    : undefined;
              return qty === undefined ? [] : [{ lotId: lot.lotId, qty }];
            });
            reuse.run({ entityId, dispatchId, lineId: using.id, lots }, (answer) => {
              toast.success(t('used', { qty: plainQty(answer.qty), item: using.itemName }));
              setUsing(undefined);
              router.refresh();
            });
          }}
        >
          <div className="flex flex-col gap-3">
            {usingHere.lots.map((lot) =>
              lot.serialNo === null ? (
                <Field
                  key={lot.lotId}
                  id={`leftover-lot-${lot.lotId}`}
                  label={t('lotQty', { qty: plainQty(lot.qty) })}
                >
                  <Input name={`lot-${lot.lotId}`} inputMode="decimal" autoComplete="off" />
                </Field>
              ) : (
                <label key={lot.lotId} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`lot-${lot.lotId}`}
                    className="accent-accent size-4"
                  />
                  {lot.serialNo}
                </label>
              ),
            )}
          </div>
        </FormDialog>
      )}
    </section>
  );
}
