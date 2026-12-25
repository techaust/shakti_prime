import type { BoardKindsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { boardHref } from '../../screens/lead-board';

/** The kinds of work as the board's views, each with how many leads it holds under the filters. */
export async function BoardTabs({
  kinds,
  current,
  query,
}: {
  kinds: BoardKindsDto;
  current: string | undefined;
  query: Parameters<typeof boardHref>[0];
}) {
  const t = await getTranslations('leadBoard');
  return (
    <PageTabs label={t('kindsLabel')}>
      {kinds.map((kind) => (
        <PageTab
          key={kind.key}
          asChild
          current={kind.key === current}
          count={formatCount(kind.count)}
        >
          <Link href={boardHref(query, kind.key)}>{kind.name}</Link>
        </PageTab>
      ))}
    </PageTabs>
  );
}
