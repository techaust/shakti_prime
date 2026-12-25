'use client';

import type { DispositionDto, DispositionNextAction } from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { listDispositions, setDispositions } from '../../actions/crm-settings';
import { DISPOSITION_NEXT_ACTIONS } from '../../screens/contract-values';
import {
  dispositionsInput,
  nextFreeKey,
  outcomeDrafts,
  scopeOf,
  type OutcomeDraft,
} from '../../screens/pipeline-settings';
import { FailureMessage } from '../screens/failure';
import { ListWait } from '../screens/list-wait';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import type { CompanyChoice } from './pipeline-settings-screen';
import { ScopePicker } from './scope-picker';
import { useEditedScope } from './use-edited-scope';

const KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * The call outcomes of one scope, edited as a list and saved as a set (`crm.disposition.set`):
 * each with its number key, its name and what the queue does next. While a scope's list is read,
 * and when it does not load, nothing is shown or saved. Choosing another scope, or leaving the
 * page, with changes not saved asks first.
 */
export function OutcomesEditor({
  companies,
  initial,
}: {
  companies: CompanyChoice[];
  initial: DispositionDto[];
}) {
  const t = useTranslations('pipelineSettings');
  const list = useEditedScope<OutcomeDraft>(
    () => outcomeDrafts(initial),
    async (next) => {
      const read = await settle(() => listDispositions(scopeOf(next.company, next.segment)));
      return read.ok ? { ok: true, data: outcomeDrafts(read.data.dispositions) } : read;
    },
  );
  const { scope, rows: drafts, edit: setDrafts } = list;
  const save = useCommand(setDispositions, `${scope.company}/${scope.segment}`);
  const free = nextFreeKey(drafts ?? []);

  function change(rowId: string, patch: Partial<OutcomeDraft>) {
    setDrafts((all) => all.map((d) => (d.rowId === rowId ? { ...d, ...patch } : d)));
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (save.pending || drafts === undefined) return;
    save.run(dispositionsInput(scopeOf(scope.company, scope.segment), drafts), (saved) => {
      list.saved(drafts, outcomeDrafts(saved.dispositions));
      toast.success(t('outcomesSaved'));
    });
  }

  return (
    <>
      <form
        onSubmit={submit}
        noValidate
        className="border-border bg-surface flex flex-col gap-4 rounded-xl border p-4 sm:p-5"
      >
        <ScopePicker
          idPrefix="outcomes"
          companies={companies}
          value={scope}
          onChange={list.choose}
        />
        {drafts === undefined ? (
          <ListWait failure={list.failure} boxId="outcomes-company" onRetry={list.retry} />
        ) : drafts.length === 0 ? (
          <EmptyState message={t('outcomesEmpty')} />
        ) : (
          <ul className="flex flex-col gap-3">
            {drafts.map((d, i) => (
              <li
                key={d.rowId}
                className="border-border grid gap-3 rounded-lg border p-3 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-start"
              >
                <Field id={`outcome-${d.rowId}-key`} label={t('outcomeKey')}>
                  <Select
                    value={String(d.key)}
                    onChange={(e) => {
                      change(d.rowId, { key: Number(e.currentTarget.value) });
                    }}
                  >
                    {KEYS.map((key) => (
                      <option key={key} value={String(key)}>
                        {key}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id={`outcome-${d.rowId}-label`} label={t('outcomeLabel')}>
                  <Input
                    value={d.label}
                    required
                    minLength={2}
                    maxLength={40}
                    autoComplete="off"
                    onChange={(e) => {
                      change(d.rowId, { label: e.currentTarget.value });
                    }}
                  />
                </Field>
                <Field
                  id={`outcome-${d.rowId}-next`}
                  label={t('outcomeNext')}
                  actions={
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={
                        d.label.trim() === ''
                          ? t('removeUnnamed')
                          : t('removeLabel', { name: d.label.trim() })
                      }
                      onClick={() => {
                        setDrafts((all) => all.filter((x) => x.rowId !== d.rowId));
                        // Focus stays in the list: on the row that takes this one's place.
                        setTimeout(() => {
                          const next = drafts[i + 1] ?? drafts[i - 1];
                          document
                            .getElementById(
                              next === undefined ? 'outcomes-add' : `outcome-${next.rowId}-key`,
                            )
                            ?.focus();
                        });
                      }}
                    >
                      {t('remove')}
                    </Button>
                  }
                >
                  <Select
                    value={d.nextAction}
                    onChange={(e) => {
                      change(d.rowId, {
                        nextAction: e.currentTarget.value as DispositionNextAction,
                      });
                    }}
                  >
                    {DISPOSITION_NEXT_ACTIONS.map((action) => (
                      <option key={action} value={action}>
                        {t(`nextAction.${action}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </li>
            ))}
          </ul>
        )}
        <FailureMessage failure={save.failure} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <Button
              id="outcomes-add"
              type="button"
              variant="secondary"
              disabled={free === undefined || drafts === undefined}
              onClick={() => {
                if (free === undefined) return;
                const rowId = crypto.randomUUID();
                setDrafts((all) => [
                  ...all,
                  { rowId, key: free, label: '', nextAction: 'callback' },
                ]);
                setTimeout(() => {
                  document.getElementById(`outcome-${rowId}-label`)?.focus();
                });
              }}
            >
              {t('addOutcome')}
            </Button>
            {free === undefined ? <p className="text-text-muted text-sm">{t('keysFull')}</p> : null}
          </div>
          <Button type="submit" pending={save.pending} disabled={drafts === undefined}>
            {t('saveOutcomes')}
          </Button>
        </div>
      </form>
      {list.question}
    </>
  );
}
