'use client';

import type { SurplusSuggestionsDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { unholdSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { AskedForm } from '../inventory/asked-form';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

/** The dialog loads on first use, so the picking screen carries none of its code until then. */
const loadDialog = () => import('./use-leftovers-dialog');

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
  const [using, setUsing] = useState<LeftoverLine | undefined>();
  const close = () => {
    setUsing(undefined);
  };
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
              <Taken
                entityId={entityId}
                dispatchId={dispatchId}
                line={l}
                qty={held?.qty}
                canUse={canUse}
              >
                {here(l.itemId) !== undefined && l.open > 0 ? (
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
              </Taken>
            </li>
          );
        })}
      </ul>
      {using === undefined || usingHere === undefined ? null : (
        <AskedForm
          load={loadDialog}
          coming={t('useLabel', { item: using.itemName })}
          failed={t('notOpened')}
          onClose={close}
        >
          {({ UseLeftoversDialog }) => (
            <UseLeftoversDialog
              entityId={entityId}
              dispatchId={dispatchId}
              line={using}
              lots={usingHere.lots}
              onClose={close}
            />
          )}
        </AskedForm>
      )}
    </section>
  );
}

/**
 * What a line holds of the leftovers, with the button that puts it back: as much as is said here,
 * and when a colleague took more or less since, that is said first. `children` is the line's other
 * button.
 */
function Taken({
  entityId,
  dispatchId,
  line,
  qty,
  canUse,
  children,
}: {
  entityId: number;
  dispatchId: string;
  line: LeftoverLine;
  /** Nothing when the line holds none. */
  qty: string | undefined;
  canUse: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('returns.leftovers');
  const router = useRouter();
  const unhold = useCommand(unholdSurplus);
  const said = (held: string) => t('held', { qty: plainQty(held) });
  const { seen, changed, otherFailure } = useAsRead({ qty: qty ?? '0.000' }, unhold.failure, {
    qty: { label: line.itemName, show: said },
  });
  return (
    <>
      {qty === undefined ? null : <span>{said(seen.qty)}</span>}
      {canUse ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {children}
          {qty === undefined ? null : (
            <Button
              size="sm"
              variant="secondary"
              pending={unhold.pending}
              aria-label={t('putBackLabel', { item: line.itemName })}
              onClick={() => {
                unhold.run({ entityId, dispatchId, lineId: line.id, seen }, () => {
                  toast.success(t('putBackDone', { item: line.itemName }));
                  router.refresh();
                });
              }}
            >
              {t('putBack')}
            </Button>
          )}
        </div>
      ) : null}
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      {otherFailure === undefined ? null : (
        <p role="alert" className="text-danger text-sm">
          {t('putBackFailed')}
        </p>
      )}
    </>
  );
}
