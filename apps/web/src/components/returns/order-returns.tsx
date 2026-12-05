import type { DispatchRowDto, SurplusSuggestionsDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { plainQty } from '../../screens/dispatch';
import { customerReturnHref } from '../../screens/returns';

/**
 * Returns and leftover stock on the order page (docs/03-roadmap-appendix/phase3.md §9.1): for a
 * holder of `inventory.stock.adjust`, Record a return from each delivered dispatch of the order;
 * for a reader of stock, the leftover stock of the order's items by hub, which a dispatch of the
 * order may take in place of reserved stock. Nothing when neither applies.
 */
export async function OrderReturns({
  entityId,
  dispatches,
  canReturn,
  suggestions,
  itemNames,
}: {
  entityId: number;
  dispatches: readonly DispatchRowDto[];
  canReturn: boolean;
  suggestions: SurplusSuggestionsDto | undefined;
  itemNames: Readonly<Record<string, string>>;
}) {
  const t = await getTranslations('returns');
  const delivered = canReturn
    ? dispatches.filter((d) => d.state === 'delivered' && d.kind !== 'transfer')
    : [];
  const leftovers = suggestions?.items ?? [];
  if (delivered.length === 0 && leftovers.length === 0) return null;
  return (
    <section aria-labelledby="order-returns" className="flex flex-col gap-3">
      <h2 id="order-returns" className="text-h3">
        {t('order.heading')}
      </h2>
      {delivered.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {delivered.map((d) => (
            <Button key={d.id} asChild variant="secondary" size="sm">
              <Link href={customerReturnHref(entityId, d.id)}>
                {t('order.returnFrom', { number: d.dispatchNo })}
              </Link>
            </Button>
          ))}
        </div>
      ) : null}
      {leftovers.length > 0 ? (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-text-muted">{t('order.leftoversIntro')}</p>
          <ul className="flex flex-col gap-1">
            {leftovers.map((s) => (
              <li key={`${s.itemId}-${s.hubId}`}>
                {t('order.leftover', {
                  item: itemNames[s.itemId] ?? '',
                  qty: plainQty(s.qty),
                  hub: s.hubName,
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
