import type { ProjectSurveyViewDto, SurveyKind } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { PhotoIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { SURVEY_FIELDS_WEB } from '../../screens/contract-values';
import { formatCount, formatDateTime } from '../../screens/format';
import { Photos } from './photos';

/** The sizing form's choices, which a survey's fields share (`sizing.pump`, `.rooftop`). */
const CHOICES: Readonly<Record<string, string>> = {
  pumpType: 'pumpTypes',
  drive: 'drives',
  pipeMaterial: 'pipeMaterials',
};

/**
 * Survey (docs/runs/phase7/vs-projects.md, point 17; phase4.md §8.4), as the engineer's phone sent
 * it: the answers and remarks, with the photos beside them.
 */
export function SurveyTab({ view }: { view: ProjectSurveyViewDto }) {
  const t = useTranslations('projects.survey');
  const sizing = useTranslations('sizing');
  const { survey } = view;
  if (survey === null) {
    return <EmptyState icon={<PhotoIcon />} title={t('emptyTitle')} message={t('empty')} />;
  }
  const kind: SurveyKind = survey.kind;
  const answers = survey.answers as Readonly<Record<string, string | number | undefined>>;
  const label = (field: string) => sizing(`${kind}.${field}` as Parameters<typeof sizing>[0]);
  const value = (field: string, answer: string | number) => {
    const group = CHOICES[field];
    return group === undefined
      ? typeof answer === 'number'
        ? formatCount(answer)
        : answer
      : sizing(`${kind}.${group}.${String(answer)}` as Parameters<typeof sizing>[0]);
  };
  const mine = view.photos.filter((photo) => photo.canOpen);
  const others = view.photos.length - mine.length;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge tone={survey.state === 'submitted' ? 'success' : 'info'}>
          {t(`states.${survey.state}`)}
        </StatusBadge>
        <span className="text-text-muted" data-dynamic>
          {survey.submittedAt === null
            ? t('startedBy', { name: view.engineerName ?? t('someone') })
            : t('submittedBy', {
                date: formatDateTime(survey.submittedAt),
                name: view.submittedByName ?? t('someone'),
              })}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Section title={t('answers')}>
            <Facts
              items={SURVEY_FIELDS_WEB[kind].map((field) => {
                const answer = answers[field];
                return {
                  id: field,
                  label: label(field),
                  value:
                    answer === undefined ? (
                      <span className="text-text-muted">{t('notAnswered')}</span>
                    ) : (
                      value(field, answer)
                    ),
                };
              })}
            />
          </Section>
          <Section title={t('remarks')}>
            <p className="break-words whitespace-pre-line">{answers.remarks ?? t('noRemarks')}</p>
          </Section>
        </div>
        <Section title={t('photos')} note={view.photos.length}>
          {view.photos.length === 0 ? (
            <p className="text-text-muted">{t('noPhotos')}</p>
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <Photos
                photos={mine.map((photo, i) => ({
                  fileId: photo.fileId,
                  alt: t('photoAlt', { number: i + 1, count: mine.length }),
                  capture: photo.capture,
                }))}
              />
              {others === 0 ? null : (
                <p className="text-text-muted">{t('photosNotYours', { count: others })}</p>
              )}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
