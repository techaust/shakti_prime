import type { ReportPeriodChoice } from '@shakti/contracts';
import { Skeleton } from '@shakti/ui';
import type { ChartBar } from '@shakti/ui/bar-chart';
import { Figure, Figures, type FigureComparison } from '@shakti/ui/figure';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import type { Said } from '../../screens/report-answers';
import { daysBetween, type Difference, type FigureKind } from '../../screens/report-differences';
import { firstFailure } from '../../screens/result';
import { ReportFailed } from './report-failed';

// What every report's page is made of (docs/runs/phase7/vs-insight.md, points 2 to 5): its answer in
// a sentence, its figures beside the days before, and the states while it is read or when it could
// not be. All drawn on the server, so a report sends its words and no script.

/** The report's answer: the sentences that are true of its figures. */
export async function ReportAnswer({ answer }: { answer: readonly Said[] }) {
  const t = await getTranslations('reportPages.say');
  return (
    <p className="text-h3 max-w-form font-normal text-pretty" data-report-answer>
      {answer.map(({ say, values }, i) => (
        <span key={say}>
          {i === 0 ? null : ' '}
          {t.rich(say, { ...values, b: (words) => <strong>{words}</strong> })}
        </span>
      ))}
    </p>
  );
}

/** The days a report is set beside: on their way, read, or not to be read. */
export type Earlier<T> = { state: 'reading' } | { state: 'failed' } | { state: 'read'; data: T };

/**
 * Draws `children` at once with the earlier days still on their way, and again when they are read,
 * so nobody waits for the days before to see the days they asked for. The two drawings take the
 * same room, so nothing moves.
 */
export function WithEarlier<T>({
  earlier,
  children,
}: {
  earlier: Promise<ActionResult<T>>;
  children: (earlier: Earlier<T>) => ReactNode;
}) {
  return (
    <Suspense fallback={children({ state: 'reading' })}>
      <Arrived earlier={earlier}>{children}</Arrived>
    </Suspense>
  );
}

async function Arrived<T>({
  earlier,
  children,
}: {
  earlier: Promise<ActionResult<T>>;
  children: (earlier: Earlier<T>) => ReactNode;
}) {
  const answer = await earlier;
  return children(answer.ok ? { state: 'read', data: answer.data } : { state: 'failed' });
}

/**
 * A chart's thin mark for the same figure in the days before. While those days are read it keeps
 * its place empty, so that nothing moves when it comes; days that were not read have none.
 */
export function beforeOf(
  { state }: Earlier<unknown>,
  value: number | null | undefined,
  words: (value: number) => string,
): Pick<ChartBar, 'before'> {
  if (state === 'reading') return { before: { value: 0, text: '\u00a0' } };
  return value === null || value === undefined ? {} : { before: { value, text: words(value) } };
}

/** One figure of a report: its value in words, and what it moved by, or what stands in its place. */
export interface ReportFigure {
  id: string;
  label: string;
  value: ReactNode;
  kind: FigureKind;
  /** Against the days before; null where one of the two has no such figure. */
  moved: Difference | null;
}

/**
 * Up to four figures, each beside the same one of the days before. The first says in full what it
 * is set beside; under them stand those days by date. A comparison is words and an arrow, never a
 * percentage, and days that hold nothing are said to.
 */
export async function ReportFigures({
  period,
  earlier,
  nothingBefore,
  of,
  figures,
}: {
  period: ReportPeriodChoice;
  earlier: Earlier<{ from: string; to: string }>;
  /** The days before hold no record at all. */
  nothingBefore: boolean;
  /**
   * What the days hold. The earlier ones have had more time to come to something, which a reader
   * has to know before calling this month slow.
   */
  of: 'leads' | 'quotes' | 'orders' | 'projects';
  figures: readonly ReportFigure[];
}) {
  const t = await getTranslations('reportPages');
  const than =
    earlier.state === 'read'
      ? t(`than.${period}`, { days: daysBetween(earlier.data.from, earlier.data.to) })
      : '';
  const comparison = ({ kind, moved }: ReportFigure, first: boolean): FigureComparison => {
    if (earlier.state !== 'read') return { text: t(`compare.${earlier.state}`), sense: 'same' };
    if (nothingBefore) {
      return { text: t(first ? 'compare.nothing' : 'compare.nothingShort'), sense: 'same' };
    }
    if (moved === null) return { text: t('compare.noFigure'), sense: 'same' };
    if (moved.went === 'same') {
      return { text: first ? t('compare.firstSame', { than }) : t('compare.same'), sense: 'same' };
    }
    const by = kind === 'money' ? formatRupees(String(moved.by)) : moved.by.toLocaleString('en-IN');
    const words = t(`compare.${moved.went}.${kind === 'decimal' ? 'count' : kind}`, {
      by,
      n: Number(moved.by),
    });
    return {
      text: first ? t('compare.first', { moved: words, than }) : words,
      sense: moved.sense,
      went: moved.went,
    };
  };
  return (
    <div className="flex flex-col gap-3">
      <Figures>
        {figures.map((figure, i) => (
          <Figure
            key={figure.id}
            label={figure.label}
            value={figure.value}
            comparison={comparison(figure, i === 0)}
          />
        ))}
      </Figures>
      <p className="text-text-muted text-body-dense min-h-lh">
        {earlier.state === 'read'
          ? `${t('compare.named', {
              from: formatDate(earlier.data.from),
              to: formatDate(earlier.data.to),
            })}${nothingBefore ? '' : ` ${t(`compare.longer.${of}`)}`}`
          : null}
      </p>
    </div>
  );
}

/** A report whose answer has come, or why it has not: its choices stay above it either way. */
export async function ReportOf<T>({
  answer,
  title,
  children,
}: {
  answer: ActionResult<T>;
  /** What did not open, for a page that is no report. */
  title?: string;
  children: (report: T) => ReactNode;
}) {
  if (answer.ok) return children(answer.data);
  const failure = firstFailure(answer);
  const t = await getTranslations('reportPages.failed');
  const errors = await getTranslations('errors');
  const reason = answer.error;
  return (
    <ReportFailed
      title={title ?? t('title')}
      // What the person can mend is said as it is; anything else is ours.
      detail={reason === 'internal' ? t('detail') : errors(reason)}
      reference={
        failure?.reference === undefined
          ? undefined
          : t('reference', { reference: failure.reference })
      }
      retry={t('retry')}
    />
  );
}

/** While a report is read: its sentence, four figures and a table, said in words to a listener. */
export async function ReportSkeleton() {
  const t = await getTranslations('reportPages');
  return (
    <div className="flex flex-col gap-7" aria-busy>
      <p className="sr-only" role="status">
        {t('reading')}
      </p>
      <Skeleton className="h-6 w-full max-w-form" />
      <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
        {['a', 'b', 'c', 'd'].map((id) => (
          <div key={id} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-4 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

/** The rows a page draws at first: the largest, since a report puts them first. */
const FIRST_ROWS = 50;

/** The rows to draw: the first fifty, or all of them once a person has asked (`?rows=all`). */
export const rowsShown = <T,>(rows: readonly T[], all: boolean): readonly T[] =>
  all ? rows : rows.slice(0, FIRST_ROWS);

/** Under a table that holds more than it draws: how many there are, and a link that draws them all. */
export async function RestOfRows({
  count,
  all,
  href,
}: {
  count: number;
  all: boolean;
  /** This report's address with every row. */
  href: Route;
}) {
  if (all || count <= FIRST_ROWS) return null;
  const t = await getTranslations('reportPages.table');
  return (
    <p className="flex flex-wrap items-center gap-x-3">
      <span className="text-text-muted">{t('firstOnly', { count: FIRST_ROWS })}</span>
      <Link
        href={href}
        scroll={false}
        className="text-accent-text max-md:min-h-control-phone inline-flex items-center font-medium underline-offset-4 hover:underline"
      >
        {t('showAll', { count: formatCount(count) })}
      </Link>
    </p>
  );
}

/** A sentence that qualifies the figures, under them. */
export function ReportNote({ children }: { children: ReactNode }) {
  return <p className="text-text-muted text-body-dense max-w-form">{children}</p>;
}
