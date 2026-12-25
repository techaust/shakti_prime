import type { TallyReleaseDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { momentValues } from '../date-time';

/** The versions of the program that reads Tally, newest first. */
export function ReleaseList({ releases }: { releases: readonly TallyReleaseDto[] }) {
  const t = useTranslations('tallyReleases');
  return (
    <Section title={t('listLabel')}>
      {releases.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <ul className="divide-border flex flex-col divide-y" aria-label={t('listLabel')}>
          {releases.map((r, index) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="flex flex-col">
                <span className="font-semibold" data-dynamic>
                  {t('version', { version: r.version })}
                </span>
                <span className="text-text-muted">
                  {t.rich('publishedOn', {
                    ...momentValues(r.publishedAt),
                    who: r.publishedBy ?? t('someone'),
                  })}
                </span>
              </span>
              {index === 0 ? <StatusBadge tone="success">{t('latest')}</StatusBadge> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
