'use client';

import type {
  StockValuationCheckDto,
  StockValuationCheckPageDto,
  StockValuationHistoryDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  listStockValuationChecks,
  recordStockValuation,
  reviseStockValuation,
} from '../../actions/stock-valuation';
import { STOCK_CHECK_NOTE_MAX, STOCK_CHECK_REASON_MAX } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import {
  MONTH_KEYS,
  monthIsOver,
  monthKey,
  monthOf,
  monthParts,
  offeredYears,
  previousMonth,
} from '../../screens/stock-valuation';
import { DateTime } from '../date-time';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

const PAGE_SIZE = 24;

/** The screen's address for a company and, when given, one of its months. */
function hrefOf(entityId: number, month?: string): Route {
  const query = `company=${String(entityId)}${month === undefined ? '' : `&month=${month}`}`;
  return `/finance/stock-valuation?${query}` as Route;
}

/** A month's name as people read it, `October 2026`. */
function useMonthLabel() {
  const t = useTranslations('stockValuation');
  return (month: string) =>
    t('monthLabel', { month: t(`months.${monthKey(month)}`), year: monthParts(month).year });
}

/**
 * `/finance/stock-valuation` (FN4, docs/03-roadmap-appendix/phase5.md §7.3): a company's months,
 * each with the stock value the BOS held at the close of its last day beside Tally's closing stock
 * value, the difference and a note. Accounts record a month once it has ended and correct it as a
 * new version with a reason; the BOS value stays as first recorded. Adjustments are made in Tally.
 */
export function StockValuationScreen({
  entityId,
  companies,
  initial,
  selected,
  currentMonth,
  canRecord,
}: {
  entityId: number;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  initial: StockValuationCheckPageDto;
  /** The month the address names, with every version of its check. */
  selected: StockValuationHistoryDto | undefined;
  /** The month it is now in India, `YYYY-MM`. */
  currentMonth: string;
  /** The caller may record and correct (they read stock as well). */
  canRecord: boolean;
}) {
  const t = useTranslations('stockValuation');
  const router = useRouter();
  const label = useMonthLabel();
  const more = useQuery<StockValuationCheckPageDto>();
  const [page, setPage] = useState(initial);
  const ids = Object.keys(companies).map(Number);

  const columns: DataGridColumn<StockValuationCheckDto>[] = [
    {
      id: 'month',
      header: t('columns.month'),
      primary: true,
      cell: (r) => (
        <Link href={hrefOf(entityId, r.month)} className="text-accent-text hover:underline">
          {label(r.month)}
        </Link>
      ),
    },
    {
      id: 'bos',
      header: t('columns.bosValue'),
      numeric: true,
      align: 'end',
      cell: (r) => formatRupees(r.bosValue),
    },
    {
      id: 'tally',
      header: t('columns.tallyValue'),
      numeric: true,
      align: 'end',
      cell: (r) => formatRupees(r.tallyValue),
    },
    {
      id: 'difference',
      header: t('columns.difference'),
      numeric: true,
      align: 'end',
      cell: (r) => formatRupees(r.difference),
    },
    {
      id: 'recorded',
      header: t('columns.recorded'),
      cell: (r) => (
        <>
          <DateTime value={r.recordedAt} />
          {r.version > 1 ? (
            <span className="text-text-muted block text-sm">
              {t('corrected', { version: r.version })}
            </span>
          ) : null}
        </>
      ),
    },
  ];

  const nextCursor = page.nextCursor;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {ids.length > 1 ? (
        <Field id="stock-check-company" label={t('company')}>
          <Select
            value={String(entityId)}
            onChange={(e) => {
              router.push(hrefOf(Number(e.currentTarget.value)));
            }}
          >
            {ids.map((id) => (
              <option key={id} value={id}>
                {companies[id]}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {selected === undefined ? null : (
        <MonthPanel
          key={`${selected.month}/${String(selected.versions[0]?.version ?? 0)}`}
          history={selected}
          canRecord={canRecord}
        />
      )}
      {canRecord ? (
        <RecordForm
          entityId={entityId}
          currentMonth={currentMonth}
          checked={new Set(page.items.map((c) => c.month))}
        />
      ) : null}
      <section aria-labelledby="stock-check-months" className="flex flex-col gap-3">
        <h2 id="stock-check-months" className="text-h2">
          {t('list.title')}
        </h2>
        <DataGrid
          caption={t('caption')}
          columns={columns}
          rows={page.items}
          rowKey={(r) => r.id}
          empty={<EmptyState message={t('empty')} />}
          loadMore={
            nextCursor === null
              ? undefined
              : {
                  label: t('loadMore'),
                  pending: more.pending,
                  onLoadMore: () => {
                    more.load(
                      () =>
                        listStockValuationChecks({
                          entityId,
                          cursor: nextCursor,
                          limit: PAGE_SIZE,
                        }),
                      (next) => {
                        setPage((p) => ({
                          items: [...p.items, ...next.items],
                          nextCursor: next.nextCursor,
                        }));
                      },
                    );
                  },
                }
          }
        />
        <FailureMessage failure={more.failure} />
      </section>
    </div>
  );
}

/** Record a month that has ended: Tally's closing stock value, with a note if wanted. */
function RecordForm({
  entityId,
  currentMonth,
  checked,
}: {
  entityId: number;
  currentMonth: string;
  checked: ReadonlySet<string>;
}) {
  const t = useTranslations('stockValuation');
  const router = useRouter();
  const label = useMonthLabel();
  const { run, pending, failure } = useCommand(recordStockValuation);
  const { fieldError, formFailure } = useFieldFailure(failure, ['month', 'tallyValue', 'note']);
  const [problem, setProblem] = useState<'month' | 'checked' | 'value' | undefined>();
  const last = monthParts(previousMonth(currentMonth));

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const month = monthOf(Number(formText(form, 'year')), Number(formText(form, 'month')));
    const tallyValue = moneyFromTyped(formText(form, 'tallyValue'));
    const note = formText(form, 'note').trim();
    if (!monthIsOver(month, currentMonth)) {
      setProblem('month');
      return;
    }
    if (checked.has(month)) {
      setProblem('checked');
      return;
    }
    if (tallyValue === undefined) {
      setProblem('value');
      return;
    }
    setProblem(undefined);
    run({ entityId, month, tallyValue, ...(note === '' ? {} : { note }) }, () => {
      toast.success(t('record.done', { month: label(month) }));
      router.push(hrefOf(entityId, month));
    });
  }

  const monthError =
    problem === 'month'
      ? t('record.monthOpen')
      : problem === 'checked'
        ? t('record.monthChecked')
        : fieldError('month');
  return (
    <section aria-labelledby="stock-check-record" className="flex flex-col gap-3">
      <h2 id="stock-check-record" className="text-h2">
        {t('record.title')}
      </h2>
      <p className="text-text-muted text-sm">{t('record.intro')}</p>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="stock-check-month" label={t('record.month')} error={monthError}>
            <Select name="month" defaultValue={String(last.month)}>
              {MONTH_KEYS.map((key, i) => (
                <option key={key} value={i + 1}>
                  {t(`months.${key}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="stock-check-year" label={t('record.year')}>
            <Select name="year" defaultValue={String(last.year)}>
              {offeredYears(currentMonth).map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="stock-check-tally"
            label={t('record.tallyValue')}
            helper={t('record.tallyValueHelper')}
            error={problem === 'value' ? t('record.valueInvalid') : fieldError('tallyValue')}
            className="lg:col-span-2"
          >
            <Input name="tallyValue" inputMode="decimal" autoComplete="off" maxLength={20} />
          </Field>
        </div>
        <Field
          id="stock-check-note"
          label={t('record.note')}
          helper={t('record.noteHelper')}
          error={fieldError('note')}
        >
          <Textarea name="note" maxLength={STOCK_CHECK_NOTE_MAX} rows={2} />
        </Field>
        <FailureMessage failure={formFailure} />
        <div>
          <Button type="submit" pending={pending}>
            {t('record.record')}
          </Button>
        </div>
      </form>
    </section>
  );
}

/** A checked month: its current figures, the correction, and every version before. */
function MonthPanel({
  history,
  canRecord,
}: {
  history: StockValuationHistoryDto;
  canRecord: boolean;
}) {
  const t = useTranslations('stockValuation');
  const label = useMonthLabel();
  const id = useId();
  const [correcting, setCorrecting] = useState(false);
  const current = history.versions[0];
  return (
    <section aria-labelledby={`${id}-month`} className="flex flex-col gap-4">
      <h2 id={`${id}-month`} className="text-h2">
        {t('month.title', { month: label(history.month) })}
      </h2>
      {current === undefined ? (
        <p className="text-text-muted text-sm">{t('month.none')}</p>
      ) : (
        <>
          <Figures check={current} />
          {canRecord ? (
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setCorrecting(true);
                }}
              >
                {t('month.edit')}
              </Button>
            </div>
          ) : null}
          <h3 className="text-h3">{t('month.history')}</h3>
          <ol className="flex flex-col gap-3" aria-label={t('month.history')}>
            {history.versions.map((v) => (
              <li key={v.id} className="border-border rounded-md border p-3">
                <p className="font-semibold">{t('month.version', { version: v.version })}</p>
                <p className="text-text-muted text-sm">
                  {t.rich('month.recordedBy', {
                    when: () => <DateTime value={v.recordedAt} />,
                    name: v.recordedByName ?? t('month.someone'),
                  })}
                </p>
                <p className="text-sm">
                  {t.rich('month.versionFigures', {
                    tally: () => (
                      <span className="whitespace-nowrap">{formatRupees(v.tallyValue)}</span>
                    ),
                    difference: () => (
                      <span className="whitespace-nowrap">{formatRupees(v.difference)}</span>
                    ),
                  })}
                </p>
                {v.reviseReason === null ? null : (
                  <p className="text-sm">{t('month.reason', { reason: v.reviseReason })}</p>
                )}
                {v.note === null ? null : (
                  <p className="text-sm">{t('month.note', { note: v.note })}</p>
                )}
              </li>
            ))}
          </ol>
          {correcting ? (
            <CorrectDialog
              check={current}
              onClose={() => {
                setCorrecting(false);
              }}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

function Figure({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-text-muted text-sm">{term}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** The current version's figures, the source of Tally's figure and the note. */
function Figures({ check }: { check: StockValuationCheckDto }) {
  const t = useTranslations('stockValuation');
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      <Figure term={t('month.bosValue')}>{formatRupees(check.bosValue)}</Figure>
      <Figure term={t('month.tallyValue')}>{formatRupees(check.tallyValue)}</Figure>
      <Figure term={t('month.difference')}>{formatRupees(check.difference)}</Figure>
      <Figure term={t('month.source')}>{t(`source.${check.tallySource}`)}</Figure>
      <div className="flex flex-col gap-1 sm:col-span-2">
        <dt className="text-text-muted text-sm">{t('month.noteTerm')}</dt>
        <dd>{check.note ?? t('month.noNote')}</dd>
      </div>
    </dl>
  );
}

/** Correct Tally's figure or the note, as the next version, with the reason. */
function CorrectDialog({ check, onClose }: { check: StockValuationCheckDto; onClose: () => void }) {
  const t = useTranslations('stockValuation');
  const common = useTranslations('common');
  const router = useRouter();
  const label = useMonthLabel();
  const { run, pending, failure } = useCommand(reviseStockValuation);
  const { fieldError, formFailure } = useFieldFailure(failure, ['tallyValue', 'note', 'reason']);
  const [problem, setProblem] = useState<'value' | 'reason' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const tallyValue = moneyFromTyped(formText(form, 'tallyValue'));
    const note = formText(form, 'note').trim();
    const reason = formText(form, 'reason').trim();
    if (tallyValue === undefined) {
      setProblem('value');
      return;
    }
    if (reason === '') {
      setProblem('reason');
      return;
    }
    setProblem(undefined);
    run(
      {
        entityId: check.entityId,
        month: check.month,
        version: check.version,
        tallyValue,
        reason,
        ...(note === '' ? {} : { note }),
      },
      () => {
        toast.success(t('correct.done', { month: label(check.month) }));
        onClose();
        router.refresh();
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('correct.title', { month: label(check.month) })}</DialogTitle>
            <DialogDescription>{t('correct.intro')}</DialogDescription>
          </DialogHeader>
          <Field
            id="stock-check-correct-tally"
            label={t('record.tallyValue')}
            error={problem === 'value' ? t('record.valueInvalid') : fieldError('tallyValue')}
          >
            <Input
              name="tallyValue"
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              defaultValue={check.tallyValue}
            />
          </Field>
          <Field id="stock-check-correct-note" label={t('record.note')} error={fieldError('note')}>
            <Textarea
              name="note"
              maxLength={STOCK_CHECK_NOTE_MAX}
              rows={2}
              defaultValue={check.note ?? ''}
            />
          </Field>
          <Field
            id="stock-check-correct-reason"
            label={t('correct.reason')}
            error={problem === 'reason' ? t('correct.reasonMissing') : fieldError('reason')}
          >
            <Textarea name="reason" maxLength={STOCK_CHECK_REASON_MAX} rows={2} required />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('correct.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
