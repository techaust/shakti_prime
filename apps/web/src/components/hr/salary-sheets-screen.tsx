'use client';

import type { SalarySheetMonthDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Select,
  StatusBadge,
  toast,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { formatCount, formatDate } from '../../screens/format';
import { salarySheetMonthHref, salarySheetsHref } from '../../screens/salary-sheets';
import { formText } from '../screens/form-data';

const MakeSheetDialog = dynamic(() =>
  import('./salary-sheet-dialog').then((m) => m.MakeSheetDialog),
);

/** A month of the list, with its name as the reader reads it. */
export interface SalarySheetMonthRow extends SalarySheetMonthDto {
  label: string;
}

/**
 * `/hr/salary-sheets` (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12): a company's months
 * over in India, newest first, 12 at a time, each with its current version, who made it and when,
 * the people on it and whether its file is stored. A month without a sheet offers Make the sheet,
 * the same confirmation as its page; a month opens its page, where it is checked and its later
 * versions made. Every figure is the server's.
 */
export function SalarySheetsScreen({
  entityId,
  companies,
  months,
  nextCursor,
  firstPage,
}: {
  entityId: number;
  /** The companies the caller may choose between. */
  companies: { id: number; name: string }[];
  months: readonly SalarySheetMonthRow[];
  /** Where the earlier months begin, or null when there are none. */
  nextCursor: string | null;
  /** False on a page of earlier months, which offers the way back to the newest. */
  firstPage: boolean;
}) {
  const t = useTranslations('hr.salarySheets');
  const router = useRouter();
  const [making, setMaking] = useState<
    { month: string; label: string; returnFocusTo: ReturnFocusTo } | undefined
  >();

  function choose(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const company = Number(formText(new FormData(e.currentTarget), 'company') || entityId);
    router.push(salarySheetsHref(company));
  }

  const columns: DataGridColumn<SalarySheetMonthRow>[] = [
    {
      id: 'month',
      header: t('columns.month'),
      primary: true,
      cell: (m) => (
        <Link
          className="text-accent-text hover:underline"
          href={salarySheetMonthHref(entityId, m.month)}
        >
          {m.label}
        </Link>
      ),
    },
    {
      id: 'version',
      header: t('columns.version'),
      cell: (m) =>
        m.current === null ? (
          <span className="text-text-muted">{t('notMade')}</span>
        ) : (
          t('versionNumber', { version: m.current.version })
        ),
    },
    {
      id: 'madeBy',
      header: t('columns.madeBy'),
      cell: (m) => m.current?.madeByName ?? '',
    },
    {
      id: 'madeOn',
      header: t('columns.madeOn'),
      cell: (m) => (m.current === null ? '' : formatDate(m.current.madeAt)),
    },
    {
      id: 'people',
      header: t('columns.people'),
      numeric: true,
      cell: (m) => (m.current === null ? '' : formatCount(m.current.peopleCount)),
    },
    {
      id: 'file',
      header: t('columns.file'),
      cell: (m) =>
        m.current === null ? null : m.current.fileStored ? (
          <StatusBadge tone="success">{t('fileStored')}</StatusBadge>
        ) : (
          <StatusBadge tone="warning">{t('fileMissing')}</StatusBadge>
        ),
    },
    {
      id: 'make',
      header: <span className="sr-only">{t('columns.make')}</span>,
      align: 'end',
      cell: (m) =>
        m.current === null ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('makeLabel', { month: m.label })}
            onClick={(e) => {
              const button = e.currentTarget;
              setMaking({ month: m.month, label: m.label, returnFocusTo: () => [button] });
            }}
          >
            {t('make')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {companies.length > 1 ? (
        <form onSubmit={choose} className="flex flex-col gap-3" aria-label={t('choose')}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field id="salary-sheets-company" label={t('company')}>
              <Select name="company" defaultValue={String(entityId)}>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div>
            <Button type="submit">{t('show')}</Button>
          </div>
        </form>
      ) : null}

      <section className="flex flex-col gap-3" aria-labelledby="salary-sheets-months">
        <h2 id="salary-sheets-months" className="text-lg font-semibold">
          {t('monthsHeading')}
        </h2>
        <DataGrid
          caption={t('monthsCaption')}
          columns={columns}
          rows={months}
          rowKey={(m) => m.month}
          empty={<EmptyState message={t('noMonths')} />}
        />
        <div className="flex flex-wrap gap-3">
          {firstPage ? null : (
            <Link className="text-accent-text hover:underline" href={salarySheetsHref(entityId)}>
              {t('firstPage')}
            </Link>
          )}
          {nextCursor === null ? null : (
            <Link
              className="text-accent-text hover:underline"
              href={salarySheetsHref(entityId, nextCursor)}
            >
              {t('showEarlier')}
            </Link>
          )}
        </div>
      </section>

      {making === undefined ? null : (
        <MakeSheetDialog
          entityId={entityId}
          month={making.month}
          monthLabel={making.label}
          seenVersion={0}
          returnFocusTo={making.returnFocusTo}
          onClose={() => {
            setMaking(undefined);
          }}
          onDone={(made) => {
            const month = making.month;
            setMaking(undefined);
            if (made.fileStored) toast.success(t('made', { version: made.sheet.version }));
            else toast.error(t('madeNoFile', { version: made.sheet.version }));
            router.push(salarySheetMonthHref(entityId, month));
          }}
        />
      )}
    </div>
  );
}
