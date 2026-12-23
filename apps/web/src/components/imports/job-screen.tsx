'use client';

import type {
  ImportJobDto,
  ImportReconciliationDto,
  ImportRowPage,
  ImportTemplateDto,
  LeadSourceDto,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useCallback, useState, useTransition, type ComponentProps } from 'react';
import { formatDateTime } from '../../screens/format';
import {
  formatCount,
  isCommitting,
  isPartlyAdded,
  JOB_STATE_TONE,
  type RowView,
} from '../../screens/import-wizard';
import { CheckPanel, CommitPanel, OutcomePanel, ProgressPanel } from './job-panels';
import { ImportSteps } from './import-steps';
import { MapStep, type PipelineChoice } from './map-step';
import { PrivacyNotes, PurgedPanel } from './privacy-notes';
import { ReconciliationPanel } from './reconciliation';
import { RowsGrid } from './rows-grid';

/**
 * One import at the step it waits at. Every change is a command; after it the page is read again
 * and the step starts afresh from the job's new state. What has to outlast that is kept here: that
 * adding sent the rows back to be looked at with none added.
 */
export function JobScreen(props: Omit<ComponentProps<typeof JobStep>, 'sentBack' | 'onSentBack'>) {
  const [sentBack, setSentBack] = useState(false);
  return (
    <JobStep
      key={`${props.job.state}-${props.job.updatedAt}`}
      {...props}
      sentBack={sentBack}
      onSentBack={setSentBack}
    />
  );
}

function JobStep({
  job,
  company,
  templates,
  topRow,
  pipelines,
  sources,
  initialRows,
  initialView,
  batchSize,
  reconciliation,
  seeAdded,
  sentBack,
  onSentBack,
}: {
  job: ImportJobDto;
  company: string;
  templates: ImportTemplateDto[];
  topRow: Record<string, string>;
  pipelines: PipelineChoice[];
  sources: LeadSourceDto[];
  initialRows: ImportRowPage;
  initialView: RowView;
  batchSize: number;
  /** What became of every row, once the rows are checked; undefined before. */
  reconciliation?: ImportReconciliationDto | undefined;
  /** Where what the import added is seen, for a person who may open it. */
  seeAdded?: Route | undefined;
  sentBack: boolean;
  onSentBack: (sentBack: boolean) => void;
}) {
  const t = useTranslations('imports');
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [remapping, setRemapping] = useState(false);
  const refresh = useCallback(() => {
    startRefresh(() => {
      router.refresh();
    });
  }, [router]);

  /** What a look at the progress found once adding ended: added, stopped, or back at the check. */
  const moved = useCallback(
    (next: ImportJobDto) => {
      onSentBack(next.state === 'previewed');
      refresh();
    },
    [onSentBack, refresh],
  );

  // An import left before adding whose rows were cleared has nothing left to match, check or add.
  const partlyAdded = isPartlyAdded(job);
  const purgedOpen =
    job.purgedAt !== null &&
    !partlyAdded &&
    (job.state === 'uploaded' || job.state === 'mapped' || job.state === 'previewed');
  const suggested = reconciliation?.suggested ?? 0;
  // Nothing has happened to a row until adding starts: the check step shows its counts only.
  const happened = partlyAdded || (job.state !== 'previewed' && !isCommitting(job.state));
  const mapping = !purgedOpen && (job.state === 'uploaded' || remapping);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge tone={JOB_STATE_TONE[job.state]}>{t(`state.${job.state}`)}</StatusBadge>
          <p className="text-text-muted text-sm">
            {t('job.meta', {
              company,
              count: job.totalRows,
              shown: formatCount(job.totalRows),
              date: formatDateTime(job.createdAt),
            })}
          </p>
        </div>
        <ImportSteps state={mapping ? 'uploaded' : job.state} />
      </div>

      <PrivacyNotes job={job} />

      {purgedOpen ? (
        <PurgedPanel />
      ) : mapping ? (
        <MapStep
          job={job}
          templates={templates}
          topRow={topRow}
          pipelines={pipelines}
          sources={sources}
          refreshing={refreshing}
          onCancel={
            job.state === 'uploaded'
              ? undefined
              : () => {
                  setRemapping(false);
                }
          }
          onDone={() => {
            onSentBack(false);
            refresh();
          }}
        />
      ) : job.state === 'mapped' ? (
        <CheckPanel
          job={job}
          refreshing={refreshing}
          onRemap={() => {
            setRemapping(true);
          }}
          onDone={refresh}
        />
      ) : (
        <>
          {job.state === 'previewed' && job.purgedAt === null ? (
            <CommitPanel
              job={job}
              suggested={suggested}
              sentBack={sentBack}
              refreshing={refreshing}
              onRemap={() => {
                setRemapping(true);
              }}
              onDone={moved}
              onUndone={refresh}
            />
          ) : isCommitting(job.state) ? (
            <ProgressPanel job={job} refreshing={refreshing} onChanged={moved} />
          ) : (
            <OutcomePanel job={job} batchSize={batchSize} seeAdded={seeAdded} onDone={refresh} />
          )}
          {reconciliation === undefined || !happened ? null : (
            <ReconciliationPanel reconciliation={reconciliation} job={job} />
          )}
          {isCommitting(job.state) || job.purgedAt !== null ? null : (
            <RowsGrid
              job={job}
              initial={initialRows}
              initialView={initialView}
              suggested={suggested}
            />
          )}
        </>
      )}
    </div>
  );
}
