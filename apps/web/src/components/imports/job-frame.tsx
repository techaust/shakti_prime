'use client';

import type { ImplementedImportKind, ImportJobDto } from '@shakti/contracts';
import { StepLine, type Step } from '@shakti/ui/step-line';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useTransition } from 'react';
import { formatDateTime } from '../../screens/format';
import {
  formatCount,
  IMPORT_STEPS,
  isForEveryCompany,
  stepStatus,
  type ImportStepState,
  type MayChange,
} from '../../screens/import-wizard';

/** The address of the list, where every step leads back to. */
export const IMPORTS_PATH = '/imports';

/** The file of an import, its rows and whom they are for, as the line under the title. */
export function useJobLine(): (job: ImportJobDto, company: string) => string {
  const t = useTranslations('imports');
  return (job, company) =>
    t('meta', {
      file: job.file.name,
      count: job.totalRows,
      shown: formatCount(job.totalRows),
      company: isForEveryCompany(job.kind) ? t('forEvery') : t('for', { company }),
    });
}

/** Reads the page again after a command; `pending` until the new page is here. */
export function useReadAgain(): { refresh: () => void; pending: boolean } {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const refresh = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);
  return { refresh, pending };
}

const STEP_STATE = { done: 'done', current: 'now', next: 'next' } as const;

/** The four steps of an import and where this one is; `state` is absent while its file is chosen. */
export function ImportSteps({ state }: { state: ImportStepState | undefined }) {
  const t = useTranslations('imports.steps');
  const steps = IMPORT_STEPS.map((id, index): Step => {
    const at =
      state === undefined ? (index === 0 ? 'now' : 'next') : STEP_STATE[stepStatus(id, state)];
    return {
      id,
      name: t(id),
      state: at,
      stateText: t(at === 'done' ? 'done' : at === 'now' ? 'now' : 'toCome'),
    };
  });
  const now = steps.findIndex((step) => step.state === 'now');
  // Every step is behind a finished import, so the line names the last one.
  const at = now === -1 ? steps.length - 1 : now;
  const next = now === -1 ? undefined : steps[at + 1];
  return (
    <StepLine
      label={t('label')}
      steps={steps}
      progressText={t('progress', {
        step: String(at + 1),
        steps: String(steps.length),
        name: t(IMPORT_STEPS[at] ?? 'add'),
      })}
      {...(next === undefined ? {} : { nextText: t('next', { name: next.name as string }) })}
      allLabel={t('all')}
    />
  );
}

/**
 * What the import did not keep (audit SEC-1): the columns of Aadhaar numbers it left out, the
 * Aadhaar numbers it hid in other columns, the uploaded file once it was deleted, and what the
 * rows said once it was cleared. Nothing shows for an import with none of these.
 */
export function PrivacyNotes({
  job,
  columnsShown = false,
}: {
  job: ImportJobDto;
  /** The page names the columns left out itself. */
  columnsShown?: boolean;
}) {
  const t = useTranslations('imports.privacy');
  const notes: string[] = [];
  if (job.leftOutColumns.length > 0 && !columnsShown) {
    notes.push(
      t('leftOut', {
        count: job.leftOutColumns.length,
        columns: job.leftOutColumns.map((c) => `“${c}”`).join(', '),
      }),
    );
  }
  if (job.maskedValues > 0) {
    notes.push(t('masked', { count: job.maskedValues, shown: formatCount(job.maskedValues) }));
  }
  if (job.file.deletedAt !== null) {
    notes.push(t('fileDeleted', { date: formatDateTime(job.file.deletedAt) }));
  }
  if (job.purgedAt !== null) {
    notes.push(t('purged', { date: formatDateTime(job.purgedAt) }));
  }
  if (notes.length === 0) return null;
  return (
    <Section title={t('title')}>
      <ul className="max-w-form flex list-disc flex-col gap-1 pl-5">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </Section>
  );
}

/** What every step of one import is given. */
export interface StepProps {
  job: ImportJobDto;
  kind: ImplementedImportKind;
  /** The company the import belongs to. */
  company: string;
  /** Whether the person may change this import, or why not. */
  may: MayChange;
}

/** Why an import can only be looked at, in the place of the buttons; nothing for who may change it. */
export function LookOnly({ may }: Pick<StepProps, 'may'>) {
  const t = useTranslations('imports.waits');
  if (may === 'yes') return null;
  return <NoticeBand tone="plain" title={t(`${may}.title`)} detail={t(`${may}.detail`)} />;
}
