'use client';

import type { ImportRowDto, ImportRowPage } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { listImportRows } from '../../actions/imports';
import { formatCount } from '../../screens/format-count';
import { jobHref } from '../../screens/import-file';
import {
  ROW_NAMING,
  rowFilterOf,
  rowFindings,
  rowValue,
  shownRowState,
  type RowPart,
  type RowView,
} from '../../screens/import-wizard';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import type { StepProps } from './job-frame';
import { useRowSentences } from './row-sentences';

const PAGE = 50;

/** The parts of the file's rows, each at an address of its own. */
export function RowTabs({
  job,
  parts,
  view,
}: Pick<StepProps, 'job'> & { parts: readonly RowPart[]; view: RowView }) {
  const t = useTranslations('imports.check');
  return (
    <PageTabs label={t('parts')}>
      {parts.map((part) => (
        <PageTab
          key={part.view}
          asChild
          current={part.view === view}
          count={formatCount(part.count)}
          {...(part.view === 'attention' && job.state === 'previewed'
            ? { urgentText: t('needYou', { count: part.count, shown: formatCount(part.count) }) }
            : {})}
        >
          <Link href={`${jobHref(job)}?rows=${part.view}`} scroll={false}>
            {t(`views.${part.view}`)}
          </Link>
        </PageTab>
      ))}
    </PageTabs>
  );
}

/**
 * The rows of one part, in the file's order: each by the two fields that name its kind
 * (`ROW_NAMING`) and its place in the file, with the sentence for everything found on it.
 */
export function RowList({
  job,
  kind,
  view,
  first,
}: Pick<StepProps, 'job' | 'kind'> & {
  view: RowView;
  /** The first page, read with the screen. */
  first: ImportRowPage;
}) {
  const t = useTranslations('imports.check');
  const common = useTranslations('common');
  const [shown, setShown] = useState(first);
  const { load, pending, failure } = useQuery<ImportRowPage>();
  const { finding } = useRowSentences(kind, job.mapping);
  const naming = ROW_NAMING[kind];
  const value = (row: ImportRowDto, field: (typeof naming)['first' | 'second']) =>
    rowValue(row, job.mapping, field) || (
      <span className="text-text-muted font-normal">{t('notRecorded')}</span>
    );
  /** An undo leaves some records and some changes as they are, and its rows say so. */
  const left = (row: ImportRowDto): { text: string; wrong: boolean }[] => {
    const reads = shownRowState(row, kind);
    if (reads === 'kept') return [{ text: t('kept'), wrong: false }];
    return row.state === 'rolled_back' && reads !== row.state
      ? [{ text: t('stays'), wrong: false }]
      : [];
  };
  const found = (row: ImportRowDto): { text: string; wrong: boolean }[] => [
    ...left(row),
    ...rowFindings(row, shown.customers, shown.vendors).map((f) => ({
      text: finding(f, row),
      wrong: f.kind === 'error',
    })),
  ];

  const columns: PlainTableColumn<ImportRowDto>[] = [
    {
      id: 'name',
      header: t(`columns.${naming.firstHeader}`),
      primary: true,
      cell: (row) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold break-words">{value(row, naming.first)}</span>
          <span className="text-text-muted text-body-dense font-normal">
            {t('row', { row: formatCount(row.rowNo) })}
          </span>
        </span>
      ),
    },
    {
      id: 'second',
      header: t(`columns.${naming.secondHeader}`),
      cell: (row) => <span className="tabular-nums">{value(row, naming.second)}</span>,
    },
    // Rows with nothing to say about them need no column that says so.
    ...(shown.rows.every((row) => found(row).length === 0)
      ? []
      : ([
          {
            id: 'findings',
            header: t('columns.findings'),
            cell: (row) => (
              <ul className="max-w-form flex flex-col gap-1">
                {found(row).map((f, i) => (
                  <li key={i} className={f.wrong ? 'text-danger' : undefined}>
                    {f.text}
                  </li>
                ))}
              </ul>
            ),
          },
        ] satisfies PlainTableColumn<ImportRowDto>[])),
  ];

  if (shown.rows.length === 0) return <p className="text-text-muted">{t('empty')}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PlainTable
        caption={t(`views.${view}`)}
        columns={columns}
        rows={shown.rows}
        rowKey={(row) => String(row.rowNo)}
      />
      <FailureMessage failure={failure} />
      {shown.nextAfter === null ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          pending={pending}
          onClick={() => {
            load(
              () =>
                listImportRows({
                  entityId: job.entityId,
                  jobId: job.id,
                  limit: PAGE,
                  ...rowFilterOf(view),
                  after: shown.nextAfter,
                }),
              (page) => {
                setShown((all) => ({
                  rows: [...all.rows, ...page.rows],
                  customers: { ...all.customers, ...page.customers },
                  vendors: { ...all.vendors, ...page.vendors },
                  nextAfter: page.nextAfter,
                }));
              },
            );
          }}
        >
          {common('loadMore')}
        </Button>
      )}
    </div>
  );
}
