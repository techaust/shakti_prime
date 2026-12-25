import type { PriceListOverviewDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { istToday } from '../../screens/ist';
import { listNameOf } from '../../screens/price-words';
import { priceListHref } from '../../screens/prices';

type ListWithCount = PriceListOverviewDto['lists'][number];

/** The drafts that can still be approved, the one that starts first before the others. */
export const draftsWaiting = (lists: readonly ListWithCount[]): ListWithCount[] =>
  lists
    .filter((l) => l.state === 'draft' && l.effectiveFrom >= istToday(new Date()))
    .toSorted((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));

/** What waits for whoever approves price lists: a draft, from when, and what it leaves out. */
export async function DraftBand({
  drafts,
  companies,
}: {
  drafts: readonly ListWithCount[];
  companies: Readonly<Record<number, string>>;
}) {
  const [first] = drafts;
  if (first === undefined) return null;
  const t = await getTranslations('priceMaster');
  const more = drafts.length - 1;
  return (
    <WaitBand
      tone="you"
      title={t('waiting.title', { list: listNameOf(t, first, companies) })}
      detail={
        <>
          {t('waiting.one', {
            from: formatDate(first.effectiveFrom),
            count: first.notPriced ?? 0,
          })}
          {more === 0 ? null : ` ${t('waiting.more', { count: more })}`}
        </>
      }
      action={
        <Button asChild>
          <Link href={priceListHref(first.id)}>{t('waiting.review')}</Link>
        </Button>
      }
    />
  );
}
