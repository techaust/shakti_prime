'use client';

import type { PriceChangeDto, PriceChangePageDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { listPriceChanges } from '../../actions/pricing';
import { formatDate, formatRupees } from '../../screens/format';
import { listNameOf } from '../../screens/price-words';
import { PagedRows } from '../sales-lists/paged-rows';

/** Every change of one item's or kit's price, newest first: on which list, by whom and why. */
export function PriceChanges({
  first,
  target,
  companies,
}: {
  first: PriceChangePageDto;
  target: { itemId: string } | { kitId: string };
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('priceMaster');
  return (
    <PagedRows<PriceChangeDto>
      first={first}
      more={(cursor) => listPriceChanges({ ...target, cursor })}
    >
      {(changes) => (
        <ul className="border-border border-t">
          {changes.map((c) => (
            <li
              key={c.id}
              className="border-border flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b py-2.5"
            >
              <time dateTime={c.createdAt} className="text-text-muted w-28 shrink-0 tabular-nums">
                {formatDate(c.createdAt)}
              </time>
              <span className="min-w-0 grow basis-64 break-words">
                <span className="tabular-nums">
                  {c.oldPrice === null
                    ? t('changes.first', {
                        list: listNameOf(t, c, companies),
                        to: formatRupees(c.newPrice),
                      })
                    : t('changes.change', {
                        list: listNameOf(t, c, companies),
                        from: formatRupees(c.oldPrice),
                        to: formatRupees(c.newPrice),
                      })}
                </span>
                {c.changedByName === null && c.reason === null ? null : (
                  <span className="text-text-muted text-body-dense block">
                    {[
                      ...(c.changedByName === null
                        ? []
                        : [t('changes.by', { name: c.changedByName })]),
                      ...(c.reason === null ? [] : [t('changes.reason', { reason: c.reason })]),
                    ].join('. ')}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </PagedRows>
  );
}
