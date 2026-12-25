'use client';

import type { DispositionDto, DispositionNextAction, Segment } from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, toast } from '@shakti/ui';
import { AddIcon, CloseIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { setDispositions } from '../../actions/crm-settings';
import { DISPOSITION_NEXT_ACTIONS } from '../../screens/contract-values';
import {
  dispositionsInput,
  nextFreeKey,
  outcomeDrafts,
  outcomeProblems,
  rowsChanged,
  withCodes,
  type OutcomeDraft,
  type OutcomeProblem,
} from '../../screens/pipeline-settings';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { PageLink } from '../settings-work/page-link';
import { useFocusNext } from '../settings-work/use-focus-next';
import { stillWrong } from '../settings-work/still-wrong';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

const FORM = 'outcomes-form';
const ADD = 'outcomes-add';
const KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const NONE: ReadonlyMap<string, OutcomeProblem> = new Map();
const place = (rowId: string, part: 'key' | 'label' | 'next') => `outcome-${rowId}-${part}`;

/**
 * The call results of one scope, changed as a list and saved as a set (`crm.disposition.set`): each
 * with its number key, its name and what the queue does next.
 */
export function OutcomesForm({
  scope,
  whose,
  initial,
  back,
}: {
  scope: { entityId: number | null; segment: Segment | null };
  /** The company and the business line in a sentence. */
  whose: string;
  initial: readonly DispositionDto[];
  /** The page the list is read on. */
  back: Route;
}) {
  const t = useTranslations('pipelineSettings');
  const shared = useTranslations('settingsWork');
  const [opened] = useState(() => outcomeDrafts(initial));
  const [shown, setShown] = useState(() => initial.map((d) => d.id));
  const { form, change, changes, question, saved } = useSettingForm<OutcomeDraft[]>({
    opened,
    changesOf: rowsChanged,
    back,
  });
  const focusNext = useFocusNext();
  const save = useCommand(setDispositions);
  const [said, setSaid] = useState(NONE);
  const problems = stillWrong(said, outcomeProblems(form));
  const [sentRows, setSentRows] = useState<readonly string[]>([]);
  const { fieldError, formFailure } = useFieldFailure(
    save.failure,
    sentRows.map((_, i) => `dispositions.${String(i)}`),
  );
  const free = nextFreeKey(form);

  const edit = (rowId: string, patch: Partial<OutcomeDraft>) => {
    change((all) => all.map((d) => (d.rowId === rowId ? { ...d, ...patch } : d)));
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (changes === 0) {
      toast(t('nothingToSave'));
      return;
    }
    const found = outcomeProblems(form);
    setSaid(found);
    const [first] = found;
    if (first !== undefined) {
      focusNext(place(first[0], first[1] === 'keyTwice' ? 'key' : 'label'));
      return;
    }
    setSentRows(form.map((d) => d.rowId));
    save.run(dispositionsInput(scope, shown, form), ({ dispositions }) => {
      setShown(dispositions.map((d) => d.id));
      const codes = (rows: OutcomeDraft[]) => withCodes(rows, form, dispositions);
      saved(form, codes(form), t('outcomesSaved'), { onto: codes });
    });
  }

  const addButton = (
    <Button
      id={ADD}
      variant="secondary"
      aria-disabled={free === undefined || undefined}
      onClick={() => {
        if (free === undefined) return;
        const rowId = crypto.randomUUID();
        change((all) => [...all, { rowId, key: free, label: '', nextAction: 'callback' }]);
        focusNext(place(rowId, 'label'));
      }}
    >
      <AddIcon aria-hidden />
      {t('addOutcome')}
    </Button>
  );

  return (
    <FormPage
      title={t('outcomes')}
      description={whose}
      back={{ href: back, label: t('resultsTitle') }}
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back}>{shared('cancel')}</PageLink>
        </Button>
      }
      failure={<FormFailure failure={formFailure} setting="callResults" />}
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('saveOutcomes')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="text-text-muted">{t('outcomesAtOnce')}</p>
        {form.length === 0 ? (
          <EmptyState title={t('outcomesNone')} message={t('outcomesEmpty')} action={addButton} />
        ) : (
          <ul aria-label={t('outcomes')} className="@container flex flex-col">
            {form.map((d, i) => {
              const problem = problems.get(d.rowId);
              const said =
                problem === undefined ? undefined : <span role="alert">{t(problem)}</span>;
              const at = sentRows.indexOf(d.rowId);
              const refused = at === -1 ? undefined : fieldError(`dispositions.${String(at)}`);
              const name = d.label.trim();
              return (
                <li
                  key={d.rowId}
                  // By the room there is for the words, so large text has a line for each box.
                  className="border-border grid items-start gap-3 border-b py-3.5 @3xs:grid-cols-[4.5rem_minmax(0,1fr)] @lg:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1.3fr)]"
                >
                  <Field
                    id={place(d.rowId, 'key')}
                    label={t('outcomeKey')}
                    error={problem === 'keyTwice' ? said : undefined}
                  >
                    <Select
                      value={String(d.key)}
                      onChange={(event) => {
                        edit(d.rowId, { key: Number(event.target.value) });
                      }}
                    >
                      {KEYS.map((key) => (
                        <option key={key} value={String(key)}>
                          {key}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    id={place(d.rowId, 'label')}
                    label={t('outcomeLabel')}
                    error={problem === 'keyTwice' ? refused : (said ?? refused)}
                  >
                    <Input
                      value={d.label}
                      maxLength={40}
                      autoComplete="off"
                      onChange={(event) => {
                        edit(d.rowId, { label: event.target.value });
                      }}
                    />
                  </Field>
                  <Field
                    id={place(d.rowId, 'next')}
                    label={t('outcomeNext')}
                    className="@3xs:col-span-2 @lg:col-span-1"
                    actions={
                      <Button
                        variant="ghost"
                        size="icon"
                        title={shared('removeShort')}
                        aria-label={name === '' ? t('removeUnnamed') : t('removeLabel', { name })}
                        onClick={() => {
                          const next = form[i + 1] ?? form[i - 1];
                          change((all) => all.filter((x) => x.rowId !== d.rowId));
                          // The focus stays in the list, on the row that takes this one's place.
                          focusNext(next === undefined ? ADD : place(next.rowId, 'key'));
                        }}
                      >
                        <CloseIcon aria-hidden />
                      </Button>
                    }
                  >
                    <Select
                      value={d.nextAction}
                      onChange={(event) => {
                        edit(d.rowId, { nextAction: event.target.value as DispositionNextAction });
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
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {form.length === 0 ? null : addButton}
          {free === undefined ? <p className="text-text-muted">{t('keysFull')}</p> : null}
        </div>
      </form>
      {question}
    </FormPage>
  );
}
