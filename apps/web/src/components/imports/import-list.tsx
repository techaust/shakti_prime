import type { ImplementedImportKind, ImportJobDto, ImportJobStage } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatDateTime } from '../../screens/format';
import { isForEveryCompany, jobHref } from '../../screens/import-file';
import { importStanding, screenKind } from '../../screens/import-wizard';

/**
 * A tab of Imports: what each file holds, what it still needs or what came of it, whom it is for
 * and who started it. The row's button goes on where the file was left.
 */
export async function ImportList({
  jobs,
  stage,
  creators,
  companies,
  showCompany,
  me,
  mayGoOn,
}: {
  jobs: readonly ImportJobDto[];
  stage: ImportJobStage;
  creators: Readonly<Record<string, string>>;
  companies: Readonly<Record<number, string>>;
  /** Left out where the person works in one company. */
  showCompany: boolean;
  /** The person reading, whose own files say so. */
  me: string;
  /** The kinds the person may bring in, whose rows have the button. */
  mayGoOn: readonly ImplementedImportKind[];
}) {
  const [t, imports] = await Promise.all([
    getTranslations('buying.imports'),
    getTranslations('imports'),
  ]);
  const columns: PlainTableColumn<ImportJobDto>[] = [
    {
      id: 'holds',
      header: t('columns.holds'),
      primary: true,
      cell: (job) => (
        <span className="flex min-w-0 flex-col">
          <Link href={jobHref(job)} className="font-semibold hover:underline">
            {imports(`kinds.${screenKind(job.kind)}`)}
          </Link>
          <span className="text-text-muted text-body-dense font-normal break-words">
            {t('file', {
              file: job.file.name,
              count: job.totalRows,
              shown: formatCount(job.totalRows),
            })}
          </span>
        </span>
      ),
    },
    {
      id: 'stands',
      header: t(stage === 'ended' ? 'columns.came' : 'columns.stands'),
      phoneLabel: null,
      phonePlace: 'own',
      cell: (job) => {
        const { key, tone, count, leftOut } = importStanding(job);
        return (
          <StatusBadge tone={tone}>
            {t(`stands.${key}`, {
              count,
              shown: formatCount(count),
              left: leftOut,
              leftShown: formatCount(leftOut),
            })}
          </StatusBadge>
        );
      },
    },
    ...(showCompany
      ? ([
          {
            id: 'for',
            header: t('columns.for'),
            cell: (job) =>
              isForEveryCompany(job.kind) ? t('forAll') : (companies[job.entityId] ?? ''),
          },
        ] satisfies PlainTableColumn<ImportJobDto>[])
      : []),
    {
      id: 'started',
      header: t('columns.startedBy'),
      cell: (job) => (
        <span className="flex min-w-0 flex-col">
          <span>
            {job.createdBy === me ? t('you') : (creators[job.createdBy] ?? t('formerMember'))}
          </span>
          <span className="text-text-muted text-body-dense tabular-nums">
            {formatDateTime(job.createdAt)}
          </span>
        </span>
      ),
    },
  ];
  return (
    <PlainTable
      caption={t(`listOf.${stage}`)}
      rows={jobs}
      rowKey={(job) => job.id}
      columns={columns}
      {...(stage === 'to_finish'
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (job: ImportJobDto) =>
                mayGoOn.includes(screenKind(job.kind)) ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link href={jobHref(job)} aria-label={t('goOnOf', { file: job.file.name })}>
                      {t('goOn')}
                    </Link>
                  </Button>
                ) : null,
            },
          }
        : {})}
    />
  );
}
