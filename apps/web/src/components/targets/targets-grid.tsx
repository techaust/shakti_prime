'use client';

import type { TargetMetric, TargetsGridDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';
import { setTarget } from '../../actions/targets';
import type { ErrorKey } from '../../i18n/types';
import { formatCount, formatDate } from '../../screens/format';
import type { TargetsChosen } from '../../screens/target-address';
import {
  changesIn,
  copiedEdits,
  typedTarget,
  withSaved,
  type GridEdits,
  type SavedTargets,
  type TargetChange,
} from '../../screens/target-edits';
import { settle } from '../screens/settle';
import { leaveIfSignedOut } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { TargetBars } from './target-bars';
import { TargetChoices } from './target-choices';
import { boxId, TargetRow, type RefusedBoxes } from './target-row';

type Asked = 'copy' | 'remove';

/** What names a change's key: the same change sent again after a lost answer acts once. */
const keyName = ({ row, metric, value }: TargetChange) => `${row.id}/${metric}/${String(value)}`;

/**
 * Targets (docs/runs/phase7/vs-insight.md point 9): people and teams down, measures across, each
 * target typed in its place with what was done beside it. Save sends one `sales.target.set` for each
 * changed box, each with a key of its own: a box that is refused stays as typed with its reason, the
 * others are saved, and the button says how many are left. An emptied box is asked about first.
 * Copy last month fills boxes and saves nothing.
 */
export function TargetsGrid({
  data,
  chosen,
  companies,
  company,
  tabs,
  bars,
  nobody,
  changedLately,
}: {
  data: TargetsGridDto;
  chosen: TargetsChosen;
  companies: readonly { value: string; label: string }[];
  /** The company's name. */
  company: string;
  tabs: ReactNode;
  /** What was done against each target, drawn on the server. */
  bars: TargetBars;
  /** What stands in the grid's place when there is nobody to set a target for. */
  nobody: ReactNode;
  /** The part under the grid, drawn on the server. */
  changedLately: ReactNode;
}) {
  const t = useTranslations('targets');
  const router = useRouter();
  const [edits, setEdits] = useState<GridEdits>({});
  const [refused, setRefused] = useState<Readonly<Record<string, RefusedBoxes>>>({});
  const [asked, setAsked] = useState<Asked>();
  const [saving, startSaving] = useTransition();
  const keys = useRef(new Map<string, string>());
  /** The boxes typed in since Save was pressed: its answers are about what was sent, not these. */
  const typedSince = useRef(new Set<string>());
  /** The box to put the cursor in once it is drawn as refused. */
  const [first, setFirst] = useState<{ id: string }>();
  // What was saved holds until the grid is read again after it: one read while the boxes were
  // still being saved may be older than the last of them.
  const [saved, setSaved] = useState<{ since: TargetsGridDto; targets: SavedTargets }>({
    since: data,
    targets: {},
  });
  const scrolled = useScrolled();
  const newest = useRef(data);
  useEffect(() => {
    newest.current = data;
  }, [data]);
  const { period, startsOn, lastStartsOn, gone } = data;
  const rows = useMemo(
    () => (saved.since === data ? withSaved(data.rows, saved.targets) : data.rows),
    [data, saved],
  );

  const { changes, wrong } = changesIn(rows, edits);
  const left = changes.length + wrong.length;
  const { question } = useLeaveGuard(left > 0);
  const removed = changes.filter((change) => change.value === null);

  useEffect(() => {
    if (first !== undefined) document.getElementById(first.id)?.focus();
  }, [first]);

  const type = useCallback((rowId: string, metric: TargetMetric, text: string) => {
    typedSince.current.add(boxId(rowId, metric));
    setEdits((all) => ({ ...all, [rowId]: { ...all[rowId], [metric]: text } }));
    // What was wrong is being mended.
    setRefused((all) => {
      if (all[rowId]?.[metric] === undefined) return all;
      return { ...all, [rowId]: { ...all[rowId], [metric]: undefined } };
    });
  }, []);

  const send = () => {
    setAsked(undefined);
    typedSince.current.clear();
    startSaving(async () => {
      const refusals: { rowId: string; metric: TargetMetric; why: ErrorKey | 'wrong' }[] =
        wrong.map(({ row, metric }) => ({ rowId: row.id, metric, why: 'wrong' }));
      const done: Record<string, Partial<Record<TargetMetric, number | null>>> = {};
      let count = 0;
      for (const change of changes) {
        const { row, metric, value } = change;
        const name = keyName(change);
        const key = keys.current.get(name) ?? crypto.randomUUID();
        keys.current.set(name, key);
        const answer = await settle(() =>
          setTarget(
            {
              entityId: data.entityId,
              scope: row.scope,
              subjectId: row.id,
              metric,
              period,
              startsOn,
              // Nought is how a target is taken away.
              value: value ?? 0,
            },
            key,
          ),
        );
        if (answer.ok) {
          count += 1;
          done[row.id] = { ...done[row.id], [metric]: value };
          keys.current.delete(name);
          continue;
        }
        leaveIfSignedOut(answer.error);
        refusals.push({ rowId: row.id, metric, why: answer.error });
      }
      const reasons: Record<string, Partial<Record<TargetMetric, ErrorKey | 'wrong'>>> = {};
      for (const { rowId, metric, why } of refusals) {
        if (typedSince.current.has(boxId(rowId, metric))) continue;
        reasons[rowId] = { ...reasons[rowId], [metric]: why };
      }
      setRefused(reasons);
      const since = newest.current;
      setSaved((last) => {
        const before = last.since === since ? last.targets : {};
        const all = Object.entries(done).map(
          ([id, own]) => [id, { ...before[id], ...own }] as const,
        );
        return { since, targets: { ...before, ...Object.fromEntries(all) } };
      });
      // A saved box shows the target itself again, unless another one was typed meanwhile.
      setEdits((all) =>
        Object.fromEntries(
          Object.entries(all).map(([id, own]) => [
            id,
            Object.fromEntries(
              Object.entries(own).filter(([metric, text]) => {
                const value = done[id]?.[metric as TargetMetric];
                return value === undefined || typedTarget(text) !== value;
              }),
            ),
          ]),
        ),
      );
      const stopped = left - count;
      if (stopped === 0) {
        toast.success(t('saved', { count, shown: formatCount(count) }));
      } else {
        toast.error(t('someLeft', { saved: count, left: stopped }));
        const box = rows.flatMap((row) =>
          row.cells
            .filter((c) => reasons[row.id]?.[c.metric] !== undefined)
            .map((c) => ({
              id: boxId(row.id, c.metric),
            })),
        )[0];
        if (box !== undefined) setFirst(box);
      }
      // The grid as it stands now: what was done against the new targets, and Changed lately.
      if (count > 0) router.refresh();
    });
  };

  /** A bar is drawn, so its mark is explained. */
  const drawn = rows.some((row) => row.cells.some((c) => c.target !== null && c.actual !== null));
  const copy = copiedEdits(rows);
  const names = (list: readonly TargetChange[]) =>
    list
      .map(({ row, metric }) =>
        t('changed.target', { name: row.name, metric: t(`metric.${metric}`) }),
      )
      .join('; ');
  const teamName = (teamId: string) =>
    rows.find((r) => r.scope === 'team' && r.id === teamId)?.name;
  const underName = (row: (typeof rows)[number]) => {
    if (row.scope === 'caller') return teamName(row.teamId) ?? t('caller');
    const count = rows.filter((r) => r.scope === 'caller' && r.teamId === row.id).length;
    return t('people', { count, shown: formatCount(count) });
  };
  return (
    <FormPage
      title={t('title')}
      description={t('about', { company, days: daysWords(t, data) })}
      width="full"
      // Under the title stand the tabs with a line of their own; once the page is scrolled the
      // header's line parts it from the rows that pass under it.
      className={scrolled ? undefined : '*:first:form-head:border-b-transparent'}
      changes={left}
      save={
        left === 0 ? null : (
          <Button
            pending={saving}
            onClick={() => {
              if (removed.length > 0) setAsked('remove');
              else send();
            }}
          >
            {t('save', { count: left, shown: formatCount(left) })}
          </Button>
        )
      }
      {...(rows.length === 0
        ? {}
        : {
            // The header's second place: it fills boxes, and leaves the rest of the form as it is.
            cancel: (
              <Button
                variant="secondary"
                aria-disabled={saving || undefined}
                onClick={() => {
                  if (saving) return;
                  if (copy.filled > 0) setAsked('copy');
                  else {
                    toast(
                      t(copy.stood === 0 ? 'copy.none' : 'copy.nothing', {
                        date: formatDate(lastStartsOn),
                      }),
                    );
                  }
                }}
              >
                {t(`copy.button.${chosen.which}.${period}`)}
              </Button>
            ),
          })}
      tabs={tabs}
    >
      <TargetChoices chosen={chosen} companies={companies} />
      {rows.length === 0 ? (
        nobody
      ) : (
        // The rows go by the room this box has, so a tablet beside its menu and large text both stack.
        <div className="@container flex min-w-0 flex-col gap-2">
          {gone === null || !drawn ? null : (
            <p className="text-text-muted flex items-center gap-2">
              <span aria-hidden className="bg-text inline-block h-4 w-0.5 shrink-0" />
              {t(`mark.${gone.rule}`)}
            </p>
          )}
          {data.truncated ? (
            <p className="text-text-muted">
              {t('truncated', {
                count: formatCount(rows.filter((r) => r.scope === 'caller').length),
              })}
            </p>
          ) : null}
          <div
            aria-hidden
            className="border-border text-text-muted text-caption hidden gap-x-5 border-b py-2 font-medium @4xl:grid @4xl:grid-cols-[minmax(8rem,1fr)_repeat(4,minmax(0,1.25fr))]"
          >
            <span>{t('for')}</span>
            {rows[0]?.cells.map(({ metric }) => (
              <span key={metric}>{t(`metric.${metric}`)}</span>
            ))}
          </div>
          {/* The first row stands as close to the headings as the others to each other. */}
          <ul aria-label={t('grid')} className="flex flex-col @4xl:-mt-2">
            {rows.map((row) => (
              <TargetRow
                key={row.id}
                row={row}
                under={underName(row)}
                bars={bars[row.id]}
                edits={edits[row.id]}
                refused={refused[row.id]}
                onType={type}
              />
            ))}
          </ul>
        </div>
      )}
      {changedLately}
      <Question
        open={asked !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsked(undefined);
        }}
        failed={t('remove.failed')}
        {...(asked === 'copy'
          ? {
              title: t(`copy.ask.${period}`, { when: lastWords(t, data) }),
              detail: t('copy.detail', {
                filled: copy.filled,
                filledText: formatCount(copy.filled),
                date: formatDate(lastStartsOn),
              }),
              confirmLabel: t('copy.confirm'),
              keepLabel: t('copy.keep'),
              onConfirm: () => {
                setAsked(undefined);
                setEdits((all) =>
                  Object.fromEntries(
                    rows.map((row) => [row.id, { ...all[row.id], ...copy.edits[row.id] }]),
                  ),
                );
                toast.success(
                  t('copy.filled', { count: copy.filled, shown: formatCount(copy.filled) }),
                );
              },
            }
          : {
              title: t('remove.ask', { count: removed.length, shown: formatCount(removed.length) }),
              detail: t('remove.detail', { names: names(removed), date: formatDate(startsOn) }),
              confirmLabel: t('remove.confirm'),
              keepLabel: t('remove.keep'),
              onConfirm: send,
            })}
      />
      {question}
    </FormPage>
  );
}

type Words = ReturnType<typeof useTranslations<'targets'>>;

const onScroll = (changed: () => void) => {
  window.addEventListener('scroll', changed, { passive: true });
  return () => {
    window.removeEventListener('scroll', changed);
  };
};
/** Whether the page has been scrolled from its top. */
const useScrolled = () =>
  useSyncExternalStore(
    onScroll,
    () => window.scrollY > 0,
    () => false,
  );

const month = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', ...options }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** The period in words: "December 2026", "the week from 21-12-2026", a day's date. */
const daysWords = (t: Words, { period, startsOn }: TargetsGridDto) =>
  period === 'month'
    ? month(startsOn, { year: 'numeric' })
    : period === 'week'
      ? t('weekOf', { date: formatDate(startsOn) })
      : formatDate(startsOn);

/** The period before, as Copy names it: "November", "the week from 14-12-2026", a day's date. */
const lastWords = (t: Words, { period, lastStartsOn }: TargetsGridDto) =>
  period === 'month'
    ? month(lastStartsOn, {})
    : period === 'week'
      ? t('weekOf', { date: formatDate(lastStartsOn) })
      : formatDate(lastStartsOn);
