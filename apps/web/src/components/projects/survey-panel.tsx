'use client';

import type { ProjectSurveyViewDto, SurveyKind } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { SURVEY_FIELDS_WEB } from '../../screens/contract-values';
import { formatDateTime } from '../../screens/format';
import { PhotoPlace } from '../files/photo-place';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';

/** The sizing form's labels and choices, which a survey's fields share (`sizing.pump`, `.rooftop`). */
const CHOICES: Readonly<Record<string, string>> = {
  pumpType: 'pumpTypes',
  drive: 'drives',
  pipeMaterial: 'pipeMaterials',
};

/**
 * F3: the project page's Survey tab (docs/03-roadmap-appendix/phase4.md §8.4), read-only on the web
 * in Phase 4: the engineer's answers as the field app sent them, the remarks, the photos with
 * where and when each was taken, and when the survey was submitted and by whom.
 */
export function SurveyPanel({ view }: { view: ProjectSurveyViewDto }) {
  const t = useTranslations('projects.survey');
  const sizing = useTranslations('sizing');
  const photo = useOpenFile();
  const { survey } = view;
  if (survey === null) return <p className="text-text-muted">{t('empty')}</p>;
  const kind: SurveyKind = survey.kind;
  const answers = survey.answers as Readonly<Record<string, string | number | undefined>>;
  const label = (field: string) => sizing(`${kind}.${field}` as Parameters<typeof sizing>[0]);
  const value = (field: string, answer: string | number) => {
    const group = CHOICES[field];
    return group === undefined
      ? String(answer)
      : sizing(`${kind}.${group}.${String(answer)}` as Parameters<typeof sizing>[0]);
  };
  const remarks = answers.remarks;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={survey.state === 'submitted' ? 'success' : 'info'}>
          {t(`states.${survey.state}`)}
        </StatusBadge>
        <span className="text-text-muted text-sm">
          {t('startedBy', { name: view.engineerName ?? t('someone') })}
        </span>
        {survey.submittedAt === null ? null : (
          <span className="text-text-muted text-sm" data-dynamic>
            {t('submittedBy', {
              date: formatDateTime(survey.submittedAt),
              name: view.submittedByName ?? t('someone'),
            })}
          </span>
        )}
      </div>
      <dl
        aria-label={t('answers')}
        className="border-border bg-surface grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
      >
        {SURVEY_FIELDS_WEB[kind].map((field) => {
          const answer = answers[field];
          return (
            <div key={field} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-text-muted text-sm">{label(field)}</dt>
              <dd className={answer === undefined ? 'text-text-muted' : 'tabular-nums'}>
                {answer === undefined ? t('notAnswered') : value(field, answer)}
              </dd>
            </div>
          );
        })}
        <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
          <dt className="text-text-muted text-sm">{t('remarks')}</dt>
          <dd className="break-words">{remarks === undefined ? t('noRemarks') : remarks}</dd>
        </div>
      </dl>
      <section aria-labelledby="survey-photos" className="flex flex-col gap-2">
        <h2 id="survey-photos" className="font-medium">
          {t('photos')}
        </h2>
        {view.photos.length === 0 ? (
          <p className="text-text-muted text-sm">{t('noPhotos')}</p>
        ) : (
          <ul className="border-border bg-surface flex flex-col rounded-lg border">
            {view.photos.map((p, i) => (
              <li
                key={p.id}
                className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span>
                    {t('photoNumber', { number: i + 1 })}
                    {p.requirementCode === 'site_photos' ? (
                      <span className="text-text-muted">{` · ${t('sitePhoto')}`}</span>
                    ) : null}
                  </span>
                  {p.canOpen ? <PhotoPlace capture={p.capture} /> : null}
                </div>
                {p.canOpen ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={photo.opening}
                    onClick={() => {
                      photo.open(p.fileId);
                    }}
                  >
                    {t('openPhoto')}
                  </Button>
                ) : (
                  <span className="text-text-muted text-sm">{t('photoNotYours')}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        <FailureMessage failure={photo.failure} />
      </section>
    </div>
  );
}
