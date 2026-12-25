import {
  IMPORT_LIMITS,
  type ImplementedImportKind,
  type ImportJobDto,
  type ImportReconciliationDto,
  type ImportRowPage,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { leadFormOptions } from '../../../../../actions/crm';
import {
  getImportJob,
  getImportReconciliation,
  listImportKinds,
  listImportRows,
  listImportTemplates,
} from '../../../../../actions/imports';
import type { ActionResult } from '../../../../../actions/result';
import { AddingStep } from '../../../../../components/imports/adding-step';
import {
  CheckRowsStep,
  CheckStep,
  WaitingStep,
} from '../../../../../components/imports/check-step';
import {
  AddedStep,
  DiscardedStep,
  LeftStep,
  StoppedStep,
  TakenBackStep,
} from '../../../../../components/imports/end-step';
import { MatchStep } from '../../../../../components/imports/match-step';
import { SentBackMemory } from '../../../../../components/imports/sent-back';
import { ReadAgain } from '../../../../../components/procurement/read-again';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { addressValue } from '../../../../../screens/buying-list';
import { addedScreen } from '../../../../../screens/import-added';
import { mayChange } from '../../../../../screens/import-file';
import {
  isPartlyAdded,
  rowFilterOf,
  rowParts,
  screenKind,
  type RowView,
} from '../../../../../screens/import-wizard';
import { pipelinesFor } from '../../../../../screens/lead-form';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPORTS = '/imports';
const NO_ROWS: ImportRowPage = { rows: [], nextAfter: null, customers: {}, vendors: {} };

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('imports'), (await getTranslations('buying.imports'))('title'));
}

/**
 * One import, at the step it waits at (docs/03-roadmap-appendix/backend-weeks-3-5.md §8): matching
 * the columns, checking the rows, adding them and, once added, undoing them. The page reads what
 * the step needs; after each change the screen asks for the page again. `?step=columns` goes back
 * to the matching while nothing is added, and `?rows=` opens one part of the rows.
 */
export default async function ImportJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ entityId: string; jobId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, can } = await screenAccess(navRequires('imports'));
  const [{ entityId: rawEntityId, jobId }, query] = await Promise.all([params, searchParams]);
  const entityId = Number(rawEntityId);
  if (!Number.isInteger(entityId) || entityId < 1 || entityId > 32_767 || !UUID.test(jobId)) {
    notFound();
  }
  const [found, kinds] = await Promise.all([getImportJob({ entityId, jobId }), listImportKinds()]);
  if (!found.ok) {
    const failure = firstFailure(found);
    // Another company's job, or one that never existed, reads the same (docs/07-security.md §3).
    const missing = ['import_job_missing', 'not_found', 'forbidden', 'validation_failed'].includes(
      found.error,
    );
    return missing || failure === undefined ? <MissingImport /> : <Unread failure={failure} />;
  }
  if (!kinds.ok) {
    const failure = firstFailure(kinds);
    return failure === undefined ? <MissingImport /> : <Unread failure={failure} />;
  }
  return (
    <SentBackMemory key={found.data.id}>
      {await jobStep(found.data, kinds.data, access, can, query)}
    </SentBackMemory>
  );
}

/** The step the import waits at, or how it ended, with what that needs read. */
async function jobStep(
  job: ImportJobDto,
  kinds: readonly ImplementedImportKind[],
  access: Access['access'],
  can: Access['can'],
  query: Record<string, string | string[] | undefined>,
): Promise<ReactNode> {
  const { id: jobId, entityId } = job;
  const kind = screenKind(job.kind);
  const step = {
    // A fresh screen for each change of the job, so every step starts from what was read.
    key: `${job.state}-${job.updatedAt}`,
    job,
    kind,
    company: companyNames(access)[job.entityId] ?? '',
    may: mayChange(kind, kinds, can),
  };
  const { key, ...props } = step;

  if (job.state === 'uploaded' || job.state === 'mapped' || job.state === 'previewed') {
    if (job.purgedAt !== null)
      return (
        <DrawnFor>
          <LeftStep key={key} {...props} />
        </DrawnFor>
      );
    if (props.may !== 'yes' && job.state !== 'previewed') {
      return (
        <DrawnFor>
          <WaitingStep key={key} {...props} />
        </DrawnFor>
      );
    }
    // Only who may change the matching goes back to it, while nothing is added.
    const rematch =
      props.may === 'yes' && !isPartlyAdded(job) && addressValue(query.step) === 'columns';
    if (job.state === 'uploaded' || rematch) {
      const [templates, top, options] = await Promise.all([
        listImportTemplates({ entityId, kind: job.kind }),
        listImportRows({ entityId, jobId, limit: 1 }),
        leadFormOptions(),
      ]);
      if (!templates.ok || !top.ok || !options.ok) {
        const failure = firstFailure(templates, top, options);
        return failure === undefined ? <MissingImport /> : <Unread failure={failure} />;
      }
      return (
        <DrawnFor>
          <MatchStep
            key={`columns-${key}`}
            {...props}
            templates={templates.data}
            firstRow={top.data.rows[0]?.raw ?? {}}
            pipelines={pipelinesFor(options.data.pipelines, job.entityId).map((p) => ({
              key: p.key,
              name: p.name,
            }))}
            sources={options.data.sources}
          />
        </DrawnFor>
      );
    }
    if (job.state === 'mapped')
      return (
        <DrawnFor>
          <CheckRowsStep key={key} {...props} />
        </DrawnFor>
      );
  }
  if (job.state === 'committing')
    return (
      <DrawnFor>
        <AddingStep key={key} {...props} />
      </DrawnFor>
    );
  if (job.state === 'discarded')
    return (
      <DrawnFor>
        <DiscardedStep key={key} {...props} />
      </DrawnFor>
    );

  const read = await checkedRows(job, addressValue(query.rows));
  if (!read.ok) {
    const failure = firstFailure(read);
    return failure === undefined ? <MissingImport /> : <Unread failure={failure} />;
  }
  const { reconciliation, view, rows } = read.data;
  const checked = { ...props, reconciliation, rows };
  switch (job.state) {
    case 'previewed':
      return (
        <DrawnFor>
          <CheckStep key={key} {...checked} view={view ?? 'valid'} />
        </DrawnFor>
      );
    case 'rolled_back':
      return (
        <DrawnFor>
          <TakenBackStep key={key} {...checked} view={view} />
        </DrawnFor>
      );
    case 'failed':
      return (
        <DrawnFor>
          <StoppedStep key={key} {...checked} view={view} batchSize={IMPORT_LIMITS.batchSize} />
        </DrawnFor>
      );
    default:
      return (
        <DrawnFor>
          <AddedStep
            key={key}
            {...checked}
            view={view}
            seeAdded={addedScreen(kind, job.entityId, can)}
          />
        </DrawnFor>
      );
  }
}

type Access = Awaited<ReturnType<typeof screenAccess>>;

/** The counts of a checked import (IMP-01, IMP-02), the part of its rows asked for and its first page. */
async function checkedRows(
  job: ImportJobDto,
  asked: string | undefined,
): Promise<
  ActionResult<{
    reconciliation: ImportReconciliationDto;
    view: RowView | undefined;
    rows: ImportRowPage;
  }>
> {
  const ref = { entityId: job.entityId, jobId: job.id };
  const reconciliation = await getImportReconciliation(ref);
  if (!reconciliation.ok) return reconciliation;
  const parts = rowParts(job, reconciliation.data);
  const view = (parts.find((part) => part.view === asked) ?? parts[0])?.view;
  const rows: ActionResult<ImportRowPage> =
    view === undefined || job.purgedAt !== null
      ? { ok: true, data: NO_ROWS }
      : await listImportRows({ ...ref, limit: 50, ...rowFilterOf(view) });
  return rows.ok
    ? { ok: true, data: { reconciliation: reconciliation.data, view, rows: rows.data } }
    : rows;
}

/** The import's own place when it is not there for this person. */
async function MissingImport() {
  const t = await getTranslations('buying.imports');
  return (
    <Page title={t('title')} back={{ href: IMPORTS, label: t('title') }} width="detail">
      <EmptyState
        title={t('missing')}
        message={t('missingNote')}
        action={
          <Button asChild variant="secondary">
            <Link href={IMPORTS}>{t('toList')}</Link>
          </Button>
        }
      />
    </Page>
  );
}

async function Unread({ failure }: { failure: NonNullable<ReturnType<typeof firstFailure>> }) {
  const t = await getTranslations('buying.imports');
  return (
    <Page title={t('title')} back={{ href: IMPORTS, label: t('title') }} width="detail">
      <ReadAgain title={t('unread')} failure={failure} />
    </Page>
  );
}
