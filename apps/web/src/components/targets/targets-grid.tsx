'use client';

import type { TargetMetric, TargetsGridDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { setTarget } from '../../actions/targets';
import type { ErrorKey } from '../../i18n/types';
import { formatCount, formatDate } from '../../screens/format';
import type { TargetsChosen } from '../../screens/target-address';
import {
  changesIn,
  copiedEdits,
  type GridEdits,
  type TargetChange,
} from '../../screens/target-edits';
import { settle } from '../screens/settle';
import { leaveIfSignedOut } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { Page } from '../shell/page';
import { TargetChoices } from './target-choices';
import { boxId, TargetRow, type RefusedBoxes } from './target-row';

type Asked = 'copy' | 'remove';

/** The change and the first day it holds from, which name its key: a second try acts once. */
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
  changedLately,
}: {
  data: TargetsGridDto;
  chosen: TargetsChosen;
  companies: readonly { value: string; label: string }[];
  /** The company's name. */
  company: string;
  tabs: ReactNode;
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
  /** The box to put the cursor in once it is drawn as refused. */
  const [first, setFirst] = useState<{ id: string }>();
  const { rows, period, startsOn, lastStartsOn, gone } = data;

  // Saved boxes keep what was typed until the page has read the grid again; then they are its own.
  const { changes, wrong } = changesIn(rows, edits);
  const left = changes.length + wrong.length;
  const { question } = useLeaveGuard(left > 0);
  const removed = changes.filter((change) => change.value === null);

  useEffect(() => {
    if (first !== undefined) document.getElementById(first.id)?.focus();
  }, [first]);

  const type = useCallback((rowId: string, metric: TargetMetric, text: string) => {
    setEdits((all) => ({ ...all, [rowId]: { ...all[rowId], [metric]: text } }));
    // What was wrong is being mended.
    setRefused((all) => {
      if (all[rowId]?.[metric] === undefined) return all;
      return { ...all, [rowId]: { ...all[rowId], [metric]: undefined } };
    });
  }, []);

  const send = () => {
    setAsked(undefined);
    startSaving(async () => {
      const reasons: Record<string, Partial<Record<TargetMetric, ErrorKey | 'wrong'>>> = {};
      const refuse = (rowId: string, metric: TargetMetric, why: ErrorKey | 'wrong') => {
        reasons[rowId] = { ...reasons[rowId], [metric]: why };
      };
      for (const { row, metric } of wrong) refuse(row.id, metric, 'wrong');
      let saved = 0;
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
          saved += 1;
          keys.current.delete(name);
          continue;
        }
        leaveIfSignedOut(answer.error);
        refuse(row.id, metric, answer.error);
      }
      setRefused(reasons);
      const stopped = left - saved;
      if (stopped === 0) {
        toast.success(t('saved', { count: saved, shown: formatCount(saved) }));
      } else {
        toast.error(t('someLeft', { saved, left: stopped }));
        const box = rows.flatMap((row) =>
          row.cells
            .filter((c) => reasons[row.id]?.[c.metric] !== undefined)
            .map((c) => ({
              id: boxId(row.id, c.metric),
            })),
        )[0];
        if (box !== undefined) setFirst(box);
      }
      // The grid as it stands now, with the new targets in it: a saved box is no change any more.
      if (saved > 0) router.refresh();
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
    <Page
      title={t('title')}
      description={t('about', { company, days: daysWords(t, data) })}
      stays
      {...(left === 0
        ? {}
        : {
            badge: (
              <StatusBadge tone="warning">
                {t('unsaved', { count: left, shown: formatCount(left) })}
              </StatusBadge>
            ),
            primary: (
              <Button
                pending={saving}
                onClick={() => {
                  if (removed.length > 0) setAsked('remove');
                  else send();
                }}
              >
                {t('save', { count: left, shown: formatCount(left) })}
              </Button>
            ),
          })}
      {...(rows.length === 0
        ? {}
        : {
            secondary: (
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
        <EmptyState message={t('empty')} />
      ) : (
        <div className="flex min-w-0 flex-col gap-2">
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
            className="border-border text-text-muted text-caption hidden gap-x-5 border-b py-2 font-medium md:grid md:grid-cols-[minmax(8rem,1fr)_repeat(4,minmax(0,1.25fr))]"
          >
            <span>{t('for')}</span>
            {rows[0]?.cells.map(({ metric }) => (
              <span key={metric}>{t(`metric.${metric}`)}</span>
            ))}
          </div>
          <ul aria-label={t('grid')} className="flex flex-col">
            {rows.map((row) => (
              <TargetRow
                key={row.id}
                row={row}
                under={underName(row)}
                gone={gone}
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
    </Page>
  );
}

type Words = ReturnType<typeof useTranslations<'targets'>>;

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
