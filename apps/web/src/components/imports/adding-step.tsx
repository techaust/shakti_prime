'use client';

import type { ImportJobDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { commitImportJob, getImportJob } from '../../actions/imports';
import { formatCount } from '../../screens/format';
import { commitProgress, isStalled } from '../../screens/import-wizard';
import { useFailureWords } from '../procurement/failure-words';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { Page } from '../shell/page';
import { ImportSteps, IMPORTS_PATH } from './import-steps';
import { PrivacyNotes, useJobLine, useReadAgain, type StepProps } from './job-frame';
import { checkProgress } from './progress-check';
import { useAdded } from './sent-back';

/** How often the screen asks how far adding has come. */
const POLL_MS = 3000;

/** How far adding has come, as a bar and in words. */
export function Progress({ job }: { job: ImportJobDto }) {
  const t = useTranslations('imports.progress');
  const { done, total, percent } = commitProgress(job);
  const words = t('count', { done: formatCount(done), total: formatCount(total) });
  return (
    <div className="max-w-form flex flex-col gap-2">
      <div
        role="progressbar"
        aria-label={t('label')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={words}
        className="bg-surface-2 h-2 w-full overflow-hidden rounded-full"
      >
        <div
          className="bg-accent h-full rounded-full transition-[width] duration-(--motion-panel) ease-out"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      <p aria-live="polite" className="tabular-nums">
        {words}
      </p>
    </div>
  );
}

/**
 * Step four while rows are going in: the progress, asked for every few seconds until the job is
 * added or stops. When nothing moves for longer than a batch takes, the person may carry on,
 * which starts the worker again without changing anything else.
 */
export function AddingStep({ job, kind, company, may }: StepProps) {
  const t = useTranslations('imports.progress');
  const imports = useTranslations('imports');
  const line = useJobLine();
  const words = useFailureWords();
  const { refresh, pending: reading } = useReadAgain();
  const added = useAdded(job, refresh);
  const [current, setCurrent] = useState(job);
  const [stalled, setStalled] = useState(false);
  // When the rows added last changed; set when the first check starts, not while rendering.
  const lastChange = useRef<{ rows: number; at: number } | undefined>(undefined);
  const resume = useCommand(commitImportJob);
  // A check that failed or never answered: shown, and the checks stop until the page is read again.
  const [checkFailure, setCheckFailure] = useState<CommandFailure | undefined>();
  const [round, setRound] = useState(0);

  useEffect(() => {
    let stopped = false;
    lastChange.current ??= { rows: job.committedRows, at: Date.now() };
    const timer = window.setInterval(() => {
      void checkProgress(() => getImportJob({ entityId: job.entityId, jobId: job.id })).then(
        (check) => {
          if (stopped) return;
          if (check.kind !== 'moving') {
            stopped = true;
            window.clearInterval(timer);
            if (check.kind === 'finished') {
              added(check.job);
              return;
            }
            setCheckFailure((previous) => ({
              error: check.error,
              reference: check.reference,
              attempt: (previous?.attempt ?? 0) + 1,
            }));
            return;
          }
          const next = check.job;
          const now = Date.now();
          const last = lastChange.current ?? { rows: next.committedRows, at: now };
          lastChange.current =
            next.committedRows === last.rows ? last : { rows: next.committedRows, at: now };
          setCurrent(next);
          setStalled(isStalled(lastChange.current.at, now));
        },
      );
    }, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [job.entityId, job.id, job.committedRows, added, round]);

  return (
    <Page
      title={t('title', { kind, count: job.validRows, shown: formatCount(job.validRows) })}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: imports('back') }}
      width="detail"
      {...(stalled && may === 'yes'
        ? {
            primary: (
              <Button
                pending={resume.pending || reading}
                onClick={() => {
                  resume.run(
                    {
                      entityId: job.entityId,
                      jobId: job.id,
                      seen: {
                        readyRows: current.validRows - current.committedRows,
                        mapping: current.mapping,
                        // Rows that are being added are past that question here; an import sent back
                        // to it is told, and the page then asks.
                        suggested: 0,
                      },
                    },
                    (next) => {
                      lastChange.current = { rows: next.committedRows, at: Date.now() };
                      setStalled(false);
                      added(next);
                    },
                    {
                      // It has gone on, or ended, meanwhile: the page says how.
                      onFailed: ({ asRead }) => {
                        if (asRead !== undefined) refresh();
                      },
                    },
                  );
                }}
              >
                {t('resume')}
              </Button>
            ),
          }
        : {})}
    >
      <ImportSteps state="committing" />
      <FailureMessage failure={resume.failure} />
      {checkFailure === undefined ? null : (
        <NoticeBand
          tone="failed"
          title={t('unread')}
          detail={words(checkFailure)}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setCheckFailure(undefined);
                setRound((n) => n + 1);
              }}
            >
              {t('tryAgain')}
            </Button>
          }
        />
      )}
      {stalled && may === 'yes' ? (
        <NoticeBand tone="plain" title={t('stalled')} detail={t('stalledNote')} />
      ) : null}
      <Progress job={current} />
      <p className="text-text-muted">{t('intro')}</p>
      <PrivacyNotes job={job} />
    </Page>
  );
}
