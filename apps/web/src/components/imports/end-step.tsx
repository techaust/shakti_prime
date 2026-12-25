'use client';

import type { ImportReconciliationDto, ImportRowPage } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures } from '@shakti/ui/figure';
import { DoneIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { formatCount } from '../../screens/format';
import {
  commitProgress,
  failedBatchRange,
  isPartlyAdded,
  rowParts,
  type RowView,
} from '../../screens/import-wizard';
import { reconciliationCsv } from '../../screens/import-reconciliation';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { PageLayout } from '../shell/page-layout';
import { Progress } from './adding-step';
import { hasCorrections, useCorrectionsDownload } from './download-corrections';
import { ImportSteps, IMPORTS_PATH } from './import-steps';
import { LookOnly, PrivacyNotes, useJobLine, type StepProps } from './job-frame';
import { JobMore, UndoQuestion, type JobMoreItem } from './job-more';
import { RowList, RowTabs } from './row-parts';

/** The way to the next file, which is all that is left of an import that ended without a list. */
function NewImport({ main = false }: { main?: boolean }) {
  const t = useTranslations('imports.done');
  return (
    <Button asChild {...(main ? {} : { variant: 'secondary' as const })}>
      <Link href="/imports/new">{t('another')}</Link>
    </Button>
  );
}

/** An import thrown away before anything was added: what went, and what did not change. */
export function DiscardedStep({ job, company }: StepProps) {
  const t = useTranslations('imports');
  const line = useJobLine();
  return (
    <PageLayout
      title={t('done.discardedTitle')}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: t('back') }}
      width="detail"
      primary={<NewImport main />}
    >
      <p className="max-w-form">{t('done.discardedIntro')}</p>
      <PrivacyNotes job={job} />
    </PageLayout>
  );
}

/**
 * An import left unfinished until its rows were cleared: only a new one can add them. Rows it added
 * before that stay on the list, and can still be undone.
 */
export function LeftStep({ job, kind, company, may }: StepProps) {
  const t = useTranslations('imports');
  const line = useJobLine();
  const partly = isPartlyAdded(job);
  return (
    <PageLayout
      title={t('privacy.purgedTitle')}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: t('back') }}
      width="detail"
      primary={
        <Button asChild>
          <Link href={`/imports/new?kind=${kind}`}>{t('privacy.uploadAgain')}</Link>
        </Button>
      }
      more={<JobMore job={job} kind={kind} may={may} items={[partly ? 'undo' : 'discard']} />}
    >
      <p className="max-w-form">
        {partly
          ? t('privacy.purgedPart', {
              count: job.committedRows,
              shown: formatCount(job.committedRows),
            })
          : t('privacy.purgedIntro')}
      </p>
      <PrivacyNotes job={job} />
    </PageLayout>
  );
}

type EndProps = StepProps & {
  reconciliation: ImportReconciliationDto;
  view: RowView | undefined;
  rows: ImportRowPage;
};

/** What the counts of a finished import can be taken away as: the figures, and the rows to correct. */
function useDownloads({ job, reconciliation }: Pick<EndProps, 'job' | 'reconciliation'>) {
  const t = useTranslations('imports.reconcile');
  const imports = useTranslations('imports');
  const corrections = useCorrectionsDownload(job);
  const saveCounts = () => {
    saveFile(
      t('csvFileName', { file: job.file.name.replace(/\.[^.]+$/, '') }),
      reconciliationCsv(reconciliation, {
        heading: { line: t('csvLine'), rows: t('csvRows') },
        line: (key) => t(`lines.${key}`),
        reason: (reason) => t(`reasons.${reason}`),
      }),
    );
  };
  // A company takes one opening, so its other rows can't be added from a file later.
  const again = job.state === 'committed' && job.kind !== 'opening_stock' && hasCorrections(job);
  const items: JobMoreItem[] = [
    ...(again
      ? [{ id: 'correct', label: imports('check.correctRows'), onSelect: corrections.save }]
      : []),
    { id: 'counts', label: imports('done.counts'), onSelect: saveCounts },
  ];
  return { items, failure: corrections.failure };
}

/** Why rows stayed out, by how many of them did. */
function WhyLeft({ job, reconciliation }: Pick<EndProps, 'job' | 'reconciliation'>) {
  const t = useTranslations('imports');
  const reasons: { id: string; label: string; value: string; numeric: boolean }[] =
    reconciliation.refusedByReason.map((x) => ({
      id: x.reason,
      label: t(`reconcile.reasons.${x.reason}`),
      value: formatCount(x.rows),
      numeric: true,
    }));
  if (job.skippedRows > 0) {
    reasons.push({
      id: 'repeated',
      label: t('done.repeated'),
      value: formatCount(job.skippedRows),
      numeric: true,
    });
  }
  if (reasons.length === 0) return null;
  return (
    <Section title={t('done.whyLeft')}>
      <div className="max-w-form">
        <Facts items={reasons} />
      </div>
    </Section>
  );
}

/** The rows of a finished import, while what they said is kept. */
function EndRows({ job, kind, reconciliation, view, rows }: EndProps) {
  const t = useTranslations('imports.done');
  if (job.purgedAt !== null || view === undefined) return null;
  return (
    <Section title={t('rows')}>
      <RowTabs job={job} parts={rowParts(job, reconciliation)} view={view} />
      <RowList key={view} job={job} kind={kind} view={view} first={rows} />
    </Section>
  );
}

/** A figure of the end, with what it counts under it. */
function EndFigure({ label, count, note }: { label: string; count: number; note: ReactNode }) {
  return (
    <Figure label={label} value={formatCount(count)} comparison={{ text: note, sense: 'same' }} />
  );
}

/** Step four when every ready row is in: what was new, what was there already and what stayed out. */
export function AddedStep(props: EndProps & { seeAdded: Route | undefined }) {
  const { job, kind, company, may, reconciliation, seeAdded } = props;
  const t = useTranslations('imports.done');
  const imports = useTranslations('imports');
  const line = useJobLine();
  const downloads = useDownloads(props);
  const left = job.invalidRows + job.skippedRows;
  const count = { kind, count: job.committedRows, shown: formatCount(job.committedRows) };
  return (
    <PageLayout
      title={
        job.committedRows === 0
          ? t('nothing')
          : t(reconciliation.attached > 0 ? 'titleBoth' : 'title', count)
      }
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: imports('back') }}
      width="detail"
      primary={
        seeAdded === undefined ? (
          <NewImport main />
        ) : (
          <Button asChild>
            <Link href={seeAdded}>{t('viewAdded', { kind })}</Link>
          </Button>
        )
      }
      {...(seeAdded === undefined ? {} : { secondary: <NewImport /> })}
      more={<JobMore job={job} kind={kind} may={may} items={[...downloads.items, 'undo']} />}
    >
      <ImportSteps state="committed" />
      <FailureMessage failure={downloads.failure} />
      <Figures>
        <EndFigure
          label={t('figures.created')}
          count={reconciliation.created}
          note={t('figures.createdNote')}
        />
        {reconciliation.attached === 0 ? null : (
          <EndFigure
            label={t('figures.attached')}
            count={reconciliation.attached}
            note={t('figures.attachedNote')}
          />
        )}
        {left === 0 ? null : (
          <EndFigure label={t('figures.left')} count={left} note={t('figures.leftNote')} />
        )}
      </Figures>
      {left === 0 ? (
        <p className="flex items-center gap-2">
          <DoneIcon aria-hidden className="text-success size-4 shrink-0" />
          {t('whole')}
        </p>
      ) : null}
      <WhyLeft job={job} reconciliation={reconciliation} />
      <EndRows {...props} />
      <PrivacyNotes job={job} />
    </PageLayout>
  );
}

/** An import whose rows were taken back: what left the list again, and what stays changed. */
export function TakenBackStep(props: EndProps) {
  const { job, kind, company, may, reconciliation } = props;
  const t = useTranslations('imports.done');
  const imports = useTranslations('imports');
  const line = useJobLine();
  const downloads = useDownloads(props);
  return (
    <PageLayout
      title={t('rolledBackTitle')}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: imports('back') }}
      width="detail"
      primary={<NewImport main />}
      more={<JobMore job={job} kind={kind} may={may} items={downloads.items} />}
    >
      <p className="max-w-form">{t('rolledBackIntro', { kind })}</p>
      <Figures>
        <EndFigure
          label={t('figures.undone')}
          count={reconciliation.undone}
          note={t('figures.undoneNote')}
        />
        {reconciliation.kept === 0 ? null : (
          <EndFigure
            label={t('figures.kept')}
            count={reconciliation.kept}
            note={t('figures.keptNote')}
          />
        )}
        {reconciliation.attached === 0 ? null : (
          <EndFigure
            label={t('figures.stayed')}
            count={reconciliation.attached}
            note={t('figures.stayedNote')}
          />
        )}
      </Figures>
      <EndRows {...props} />
      <PrivacyNotes job={job} />
    </PageLayout>
  );
}

/** Adding stopped at a row: how far it came, where to look, and the undo that starts it over. */
export function StoppedStep({ batchSize, ...props }: EndProps & { batchSize: number }) {
  const { job, kind, company, may } = props;
  const t = useTranslations('imports');
  const line = useJobLine();
  const downloads = useDownloads(props);
  const [undoing, setUndoing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { done, total } = commitProgress(job);
  const range = failedBatchRange(job.failedBatch ?? 1, batchSize);
  return (
    <PageLayout
      title={t('failed.title')}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: t('back') }}
      width="detail"
      primary={
        may !== 'yes' ? undefined : (
          <Button
            ref={button}
            variant="danger"
            onClick={() => {
              setUndoing(true);
            }}
          >
            {t('done.rollback')}
          </Button>
        )
      }
      more={<JobMore job={job} kind={kind} may={may} items={downloads.items} />}
    >
      <ImportSteps state="failed" />
      <LookOnly may={may} />
      <NoticeBand
        tone="failed"
        title={t('failed.intro', {
          done: formatCount(done),
          total: formatCount(total),
          from: formatCount(range.from),
          to: formatCount(range.to),
        })}
        {...(may === 'yes' ? { detail: t('failed.next') } : {})}
      />
      <Progress job={job} />
      <EndRows {...props} />
      <PrivacyNotes job={job} />
      {undoing ? (
        <UndoQuestion
          job={job}
          kind={kind}
          onClose={() => {
            setUndoing(false);
          }}
          returnFocusTo={() => [button.current]}
        />
      ) : null}
    </PageLayout>
  );
}
