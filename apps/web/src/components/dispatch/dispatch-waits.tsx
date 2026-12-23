import type { DispatchHold } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/**
 * What a dispatch still waits for before its next move, in place of the move itself
 * (docs/03-roadmap-appendix/phase3.md §8.1): each thing a ready dispatch may not leave without and
 * who records it, or, for one being picked, that nothing is picked yet. Nothing when nothing is
 * missing.
 */
export function DispatchWaits({
  holds,
  nothingPicked,
}: {
  holds: readonly DispatchHold[];
  nothingPicked: boolean;
}) {
  const t = useTranslations('dispatch.waits');
  if (nothingPicked) return <p className="text-text-muted text-sm">{t('nothingPicked')}</p>;
  if (holds.length === 0) return null;
  return (
    <section aria-labelledby="dispatch-waits" className="flex flex-col gap-2">
      <h2 id="dispatch-waits" className="text-h3">
        {t('title')}
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {holds.map((hold) => (
          <li key={hold}>{t(`holds.${hold}`)}</li>
        ))}
      </ul>
    </section>
  );
}
