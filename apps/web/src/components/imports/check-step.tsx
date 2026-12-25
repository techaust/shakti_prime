'use client';

import type { ImportCheckAsRead, ImportReconciliationDto, ImportRowPage } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { leadFormOptions } from '../../actions/crm';
import { commitImportJob, getImportJob, previewImportJob } from '../../actions/imports';
import { formatCount } from '../../screens/format';
import { jobHref } from '../../screens/import-file';
import { isPartlyAdded, rowParts, type RowView } from '../../screens/import-wizard';
import { useFailureWords } from '../procurement/failure-words';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { Page } from '../shell/page';
import { hasCorrections, useCorrectionsDownload } from './download-corrections';
import { ImportSteps, IMPORTS_PATH } from './import-steps';
import { LookOnly, PrivacyNotes, useJobLine, useReadAgain, type StepProps } from './job-frame';
import { JobMore } from './job-more';
import { useMappingFacts, type RowNames } from './mapping-facts';
import { RowList, RowTabs } from './row-parts';
import { SentBackBand, useAdded, useSentBack } from './sent-back';

/** The columns are matched but the rows were not checked, as when checking them failed. */
export function CheckRowsStep({ job, kind, company, may }: StepProps) {
  const t = useTranslations('imports');
  const line = useJobLine();
  const { run, pending, failure } = useCommand(previewImportJob);
  const { refresh, pending: reading } = useReadAgain();
  return (
    <Page
      title={t('check.title', { kind })}
      description={t('check.nothingYet', { about: line(job, company) })}
      back={{ href: IMPORTS_PATH, label: t('back') }}
      width="detail"
      primary={
        <Button
          pending={pending || reading}
          onClick={() => {
            run({ entityId: job.entityId, jobId: job.id }, refresh);
          }}
        >
          {t('check.check')}
        </Button>
      }
      more={
        <JobMore
          job={job}
          kind={kind}
          may={may}
          items={[
            { id: 'remap', label: t('check.remap'), href: `${jobHref(job)}?step=columns` },
            'discard',
          ]}
        />
      }
    >
      <ImportSteps state="mapped" />
      <FailureMessage failure={failure} />
      <p>{t('check.mapped')}</p>
      <PrivacyNotes job={job} />
    </Page>
  );
}

/** An import before its rows are checked, for a person who may only look at it. */
export function WaitingStep({ job, kind, company, may }: StepProps) {
  const t = useTranslations('imports');
  const line = useJobLine();
  return (
    <Page
      title={t('check.title', { kind })}
      description={t('check.nothingYet', { about: line(job, company) })}
      back={{ href: IMPORTS_PATH, label: t('back') }}
      width="detail"
    >
      <ImportSteps state={job.state === 'mapped' ? 'mapped' : 'uploaded'} />
      <LookOnly may={may} />
      <PrivacyNotes job={job} />
    </Page>
  );
}

/**
 * Step three: every row of the file by what has to happen with it. The rows that need a person
 * come first, and the button says how many rows it adds; the question behind it says what stays
 * out, and which of them may already be on the list.
 */
export function CheckStep({
  job,
  kind,
  company,
  may,
  reconciliation,
  view,
  rows,
}: StepProps & { reconciliation: ImportReconciliationDto; view: RowView; rows: ImportRowPage }) {
  const t = useTranslations('imports');
  const line = useJobLine();
  const corrections = useCorrectionsDownload(job);
  const [adding, setAdding] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { leftBehind } = useSentBack();
  useEffect(() => {
    if (leftBehind.current && document.activeElement === document.body) button.current?.focus();
  }, [leftBehind]);
  const correctable = hasCorrections(job);
  // Rows adding left out come back here with the others added: those are undone, never thrown away,
  // and the columns they were read by stay.
  const partly = isPartlyAdded(job);
  const ready = job.validRows - job.committedRows;
  const none = ready === 0;
  const correct = (
    <Button variant="secondary" size="sm" pending={corrections.pending} onClick={corrections.save}>
      <DownloadIcon aria-hidden />
      {t('check.correctRows')}
    </Button>
  );
  return (
    <Page
      title={t('check.title', { kind })}
      description={
        partly ? line(job, company) : t('check.nothingYet', { about: line(job, company) })
      }
      back={
        may === 'yes' && !partly
          ? { href: `${jobHref(job)}?step=columns`, label: t('steps.map') }
          : { href: IMPORTS_PATH, label: t('back') }
      }
      width="detail"
      primary={
        may !== 'yes' ? undefined : none ? (
          <Button asChild>
            <Link href={`/imports/new?kind=${kind}`}>{t('privacy.uploadAgain')}</Link>
          </Button>
        ) : (
          <Button
            ref={button}
            onClick={() => {
              setAdding(true);
            }}
          >
            {t('check.add', { kind, count: ready, shown: formatCount(ready) })}
          </Button>
        )
      }
      more={
        <JobMore
          job={job}
          kind={kind}
          may={may}
          items={[
            ...(may === 'yes' && !partly
              ? [{ id: 'remap', label: t('check.remap'), href: `${jobHref(job)}?step=columns` }]
              : []),
            ...(correctable
              ? [{ id: 'correct', label: t('check.correctRows'), onSelect: corrections.save }]
              : []),
            partly ? 'undo' : 'discard',
          ]}
        />
      }
    >
      <ImportSteps state="previewed" />
      <LookOnly may={may} />
      <SentBackBand job={job} />
      {none ? (
        <NoticeBand tone="failed" title={t('check.none')} detail={t('check.noneNote')} />
      ) : null}
      <div className="flex min-w-0 flex-col gap-4">
        <RowTabs job={job} parts={rowParts(job, reconciliation)} view={view} />
        <PartNote view={view} opening={kind === 'opening_stock'} />
        {view === 'attention' && correctable ? <div className="flex">{correct}</div> : null}
        <FailureMessage failure={corrections.failure} />
        <RowList key={view} job={job} kind={kind} view={view} first={rows} />
      </div>
      <PrivacyNotes job={job} />
      {adding ? (
        <AddQuestion
          job={job}
          kind={kind}
          suggested={reconciliation.suggested}
          onClose={() => {
            setAdding(false);
          }}
          returnFocusTo={() => [button.current]}
        />
      ) : null}
    </Page>
  );
}

/** What the rows of a part mean, and what to do about them. */
function PartNote({ view, opening }: { view: RowView; opening: boolean }) {
  const t = useTranslations('imports.check.notes');
  if (view === 'committed' || view === 'taken_back') return null;
  return (
    <p className="max-w-form">{t(view === 'attention' && opening ? 'attentionOpening' : view)}</p>
  );
}

/** What the question says of the rows, read again once a colleague changed them. */
interface RowsNow {
  left: number;
  names: RowNames;
}

const NO_NAMES: RowNames = { pipelines: [], sources: [] };

/**
 * Asks before the rows go in, and says which check it is asked about: one a colleague changed after
 * the question was opened is told, and the next press is of the rows as they are now.
 */
function AddQuestion({
  job,
  kind,
  suggested,
  onClose,
  returnFocusTo,
}: Pick<StepProps, 'job' | 'kind'> & {
  suggested: number;
  onClose: () => void;
  returnFocusTo: () => readonly (HTMLElement | null)[];
}) {
  const t = useTranslations('imports.addQuestion');
  const check = useTranslations('imports.check');
  const common = useTranslations('common');
  const words = useFailureWords();
  const { run, pending, failure } = useCommand(commitImportJob);
  const { refresh, pending: reading } = useReadAgain();
  const added = useAdded(job, refresh);
  const { leftBehind } = useSentBack();
  const [opened] = useState<ImportCheckAsRead>(() => ({
    readyRows: job.validRows - job.committedRows,
    mapping: job.mapping,
    suggested,
  }));
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    readyRows: { label: t('ready'), show: formatCount },
    mapping: { label: t('ready'), show: () => null },
    suggested: { label: t('maybe'), show: formatCount },
  });
  const [moved, setMoved] = useState<{
    was: ImportCheckAsRead['mapping'];
    now: ImportCheckAsRead['mapping'];
  }>();
  const again = useQuery<RowsNow>();
  const [left, setLeft] = useState<number | undefined>(job.invalidRows + job.skippedRows);
  const [names, setNames] = useState(NO_NAMES);
  const mappingFacts = useMappingFacts(names);
  const ref = { entityId: job.entityId, jobId: job.id };
  const readRows = () => {
    setLeft(undefined);
    again.load(
      async () => {
        const [now, options] = await Promise.all([getImportJob(ref), leadFormOptions()]);
        if (!now.ok) return now;
        return {
          ok: true,
          data: {
            left: now.data.invalidRows + now.data.skippedRows,
            names: options.ok ? options.data : NO_NAMES,
          },
        };
      },
      (now) => {
        setNames(now.names);
        setLeft(now.left);
      },
    );
  };
  const ready = seen.readyRows;
  const count = { kind, count: ready, shown: formatCount(ready) };
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (open) return;
        onClose();
        if (failure === undefined) return;
        // The rows behind the question are those of before what refused it.
        leftBehind.current = true;
        refresh();
      }}
      title={t('title', count)}
      detail={
        <>
          {seen.suggested > 0 ? (
            <span className="mb-2 block">
              {t('suggested', {
                count: seen.suggested,
                shown: formatCount(seen.suggested),
                all: formatCount(ready),
              })}
            </span>
          ) : null}
          {left === undefined ? null : (
            <span className="block">{t('detail', { left, leftShown: formatCount(left) })}</span>
          )}
          {kind === 'opening_stock' && left !== 0 ? (
            <span className="mt-2 block">{t('opening')}</span>
          ) : null}
        </>
      }
      confirmLabel={check('add', count)}
      keepLabel={t('keep')}
      pending={pending || reading || again.pending}
      changed={
        changed === undefined || moved === undefined
          ? undefined
          : {
              ...changed,
              facts: [
                ...changed.facts.filter(({ id }) => id !== 'mapping'),
                ...mappingFacts(moved.was, moved.now),
              ],
            }
      }
      error={words(otherFailure)}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ ...ref, seen }, added, {
          onFailed: ({ asRead }) => {
            if (asRead === undefined) return;
            setMoved({
              was: seen.mapping,
              now: (asRead.now as ImportCheckAsRead).mapping,
            });
            readRows();
          },
        });
      }}
    />
  );
}
