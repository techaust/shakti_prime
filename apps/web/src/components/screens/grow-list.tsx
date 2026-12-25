import { getTranslations } from 'next-intl/server';
import { LIST_STEPS_MAX } from '../../screens/grown-list';
import { MoreLink } from './more-link';

/**
 * The foot of a list that grows (`screens/grown-list.ts`): how many rows stand above, and Load
 * more. A list as long as it gets says how to find the rest.
 */
export async function GrowList({
  shown,
  steps,
  more,
  href,
}: {
  shown: number;
  steps: number;
  /** Whether the list holds more than is shown. */
  more: boolean;
  /** The address with one step more. */
  href: string;
}) {
  if (!more) return null;
  const t = await getTranslations('common');
  const longest = steps >= LIST_STEPS_MAX;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-text-muted text-body-dense">
        {longest ? t('firstShown', { count: shown }) : t('shown', { count: shown })}
      </p>
      {longest ? null : <MoreLink href={href}>{t('loadMore')}</MoreLink>}
    </div>
  );
}
