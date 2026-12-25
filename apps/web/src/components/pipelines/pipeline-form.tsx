'use client';

import type { PipelineSettingsViewDto } from '@shakti/contracts';
import { Button, Field, Input, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { savePipeline } from '../../actions/crm-settings';
import { isQualified, queueChange } from '../../screens/caller-queue';
import {
  moveItem,
  pipelineForm,
  pipelineFormChanges,
  pipelineProblems,
  savedPipelineForm,
  savePipelineInput,
  stageStays,
  typedOntoPipeline,
  withoutStage,
  withStageBack,
  type PipelineForm as Form,
  type PipelineProblem,
  type StageDraft,
} from '../../screens/pipeline-settings';
import { listed, namesOf } from '../../screens/settings-words';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { MovableRows, rowPlace } from '../settings-work/movable-rows';
import { PageLink } from '../settings-work/page-link';
import { useFocusNext } from '../settings-work/use-focus-next';
import { stillWrong } from '../settings-work/still-wrong';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';
import { useQueueWords } from './queue-words';

/** The tick boxes of a stage's needs, fetched when they are first opened. */
const NeedsDialog = dynamic(() => import('./needs-dialog').then((m) => m.NeedsDialog), {
  loading: () => null,
});

const FORM = 'pipeline-form';
const ADD = 'stage-add';
const BOXES = ['name', 'lockHours', 'firstContactSlaMinutes'] as const;
const BOX_LABEL = { name: 'name', lockHours: 'lockHours', firstContactSlaMinutes: 'sla' } as const;
const NONE: ReadonlyMap<string, PipelineProblem> = new Map();

/**
 * A pipeline changed as a whole (`crm.pipeline.save`): its stages' names, needs and order, new
 * stages and removed ones, its times and its name. Nothing changes before Save; what another
 * person saved meanwhile is never overwritten, and what was typed here stays.
 */
export function PipelineForm({
  initial,
  label,
  who,
  leads,
  openLeads,
  back,
}: {
  initial: PipelineSettingsViewDto;
  /** The pipeline as its tab names it. */
  label: string;
  /** Which companies use it, in a sentence. */
  who: string;
  /** Leads by stage id, the ones to follow up later too; null when they cannot be read. */
  leads: Readonly<Record<string, number>> | null;
  /** The open ones alone, which are the ones that enter and leave the callers' queue. */
  openLeads: Readonly<Record<string, number>> | null;
  /** The page the pipeline is read on. */
  back: Route;
}) {
  const t = useTranslations('pipelineSettings');
  const shared = useTranslations('settingsWork');
  const fieldName = useTranslations('pipelineSettings.stageField');
  // The pipeline as it was read, or last saved: what the save is compared with.
  const [view, setView] = useState(initial);
  const [opened] = useState(() => pipelineForm(initial));
  const { form, change, changes, question, saved } = useSettingForm<Form>({
    opened,
    changesOf: pipelineFormChanges,
    back,
  });
  const focusNext = useFocusNext();
  const save = useCommand(savePipeline);
  const [said, setSaid] = useState(NONE);
  const problems = stillWrong(said, pipelineProblems(form));
  /** The row of each place of the list that was sent, for a refusal about one of them. */
  const [sentRows, setSentRows] = useState<readonly string[]>([]);
  const places = sentRows.map((_, i) => `stages.${String(i)}`);
  const { fieldError, formFailure } = useFieldFailure(save.failure, [...BOXES, ...places]);
  const [asking, setAsking] = useState(false);
  const [needsOf, setNeedsOf] = useState<StageDraft>();
  const buttons = useFocusTargets<string>();
  const newRows = useRef(0);

  const queueWords = useQueueWords();
  // Against the pipeline as it is stored, whatever was saved from this page since it was opened.
  const queue = queueChange(pipelineForm(view), form, openLeads);
  const queueSays = queue === undefined ? [] : queueWords(queue);

  const wrong = (name: string): ReactNode => {
    const problem = problems.get(name);
    if (problem !== undefined) return <span role="alert">{t(problem)}</span>;
    const at = sentRows.indexOf(name);
    return fieldError(at === -1 ? name : `stages.${String(at)}`);
  };

  const editRow = (rowId: string, patch: Partial<StageDraft>) => {
    const edit = (list: StageDraft[]) =>
      list.map((s) => (s.rowId === rowId ? { ...s, ...patch } : s));
    change((f) => ({ ...f, stages: edit(f.stages), closing: edit(f.closing) }));
  };

  function send() {
    const { input, rows } = savePipelineInput(view, form);
    setSentRows(rows);
    save.run(
      input,
      (answer) => {
        const stored = savedPipelineForm(form, answer);
        setAsking(false);
        setView(answer);
        saved(form, stored, t('pipelineSaved', { name: label }), {
          onto: (typed) => typedOntoPipeline(typed, stored),
        });
      },
      {
        onFailed: () => {
          setAsking(false);
        },
      },
    );
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (changes === 0) {
      toast(t('nothingToSave'));
      return;
    }
    const found = pipelineProblems(form);
    setSaid(found);
    const [first] = found.keys();
    if (first !== undefined) {
      focusNext(isBox(first) ? boxId(first) : rowPlace('stage', first, 'box'));
      return;
    }
    if (form.removed.length > 0 || queue !== undefined) setAsking(true);
    else send();
  }

  const nameBox = (stage: StageDraft, words: string) => (
    <Field
      id={rowPlace('stage', stage.rowId, 'box')}
      label={words}
      className="[&>label]:sr-only"
      error={wrong(stage.rowId)}
    >
      <Input
        value={stage.name}
        maxLength={60}
        autoComplete="off"
        onChange={(event) => {
          editRow(stage.rowId, { name: event.target.value });
        }}
      />
    </Field>
  );
  const removedNames = form.removed.map((s) => s.name);

  return (
    <FormPage
      title={label}
      description={who}
      back={{ href: back, label: t('title') }}
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back}>{shared('cancel')}</PageLink>
        </Button>
      }
      failure={
        <FormFailure
          failure={formFailure}
          setting="pipeline"
          fieldName={(field) => t(BOX_LABEL[field as (typeof BOXES)[number]])}
        />
      }
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('savePipeline')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-8">
        <Section title={t('stages')} note={t('closingNote')}>
          <MovableRows
            prefix="stage"
            label={t('stagesOf', { name: label })}
            rows={form.stages}
            addId={ADD}
            box={(stage, index) => nameBox(stage, t('stageNumber', { number: index + 1 }))}
            fixed={(stage, index) => stageStays(stage, index, leads) !== undefined}
            under={(stage) => (
              <p className="text-text-muted text-body-dense flex flex-wrap items-center gap-x-2">
                <span className="min-w-0">
                  {stage.requiredFields.length === 0
                    ? t('needsNone')
                    : t('needsList', {
                        fields: listed(stage.requiredFields.map((f) => fieldName(f))),
                      })}
                </span>
                <button
                  ref={buttons.ref(stage.rowId)}
                  type="button"
                  aria-label={t('changeNeedsOf', { name: stage.name })}
                  className="text-accent-text max-md:min-h-control-phone rounded-sm font-medium underline-offset-4 hover:underline max-md:min-w-11 max-md:text-left"
                  onClick={() => {
                    setNeedsOf(stage);
                  }}
                >
                  {t('changeNeeds')}
                </button>
              </p>
            )}
            note={(stage, index) => {
              const stays = stageStays(stage, index, leads);
              if (stays === undefined) return null;
              const reason =
                stays.because === 'leads'
                  ? t('stays.leads', { count: stays.count })
                  : t(`stays.${stays.because}`);
              if (!isQualified(stage)) return reason;
              return (
                <>
                  {reason} {t('queue.rule')}
                  <span role="status" className="text-warning block font-medium empty:hidden">
                    {queueSays.join(' ')}
                  </span>
                </>
              );
            }}
            onMove={(index, by) => {
              change((f) => ({ ...f, stages: moveItem(f.stages, index, by) }));
            }}
            onRemove={(index) => {
              change((f) => withoutStage(f, index));
            }}
          />
          <div>
            <Button
              id={ADD}
              variant="secondary"
              onClick={() => {
                newRows.current += 1;
                const rowId = `new-${String(newRows.current)}`;
                change((f) => ({
                  ...f,
                  stages: [
                    ...f.stages,
                    { rowId, id: null, key: null, kind: 'open', name: '', requiredFields: [] },
                  ],
                }));
                focusNext(rowPlace('stage', rowId, 'box'));
              }}
            >
              <AddIcon aria-hidden />
              {t('addStage')}
            </Button>
          </div>
          {form.removed.length === 0 ? null : (
            <div className="bg-surface-2 border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
              <p className="font-medium">{t('goes')}</p>
              <ul aria-label={t('goes')} className="flex flex-col">
                {form.removed.map((stage) => {
                  const id = rowPlace('stage', stage.rowId, 'box');
                  const refused = wrong(stage.rowId);
                  return (
                    <li key={stage.rowId} className="flex flex-col">
                      <span className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">{stage.name}</span>
                        <Button
                          id={id}
                          variant="link"
                          aria-label={t('keepStage', { name: stage.name })}
                          onClick={() => {
                            change((f) => withStageBack(opened, f, stage.rowId));
                            focusNext(id);
                          }}
                        >
                          {t('keep')}
                        </Button>
                      </span>
                      {refused === undefined ? null : (
                        <p id={`${id}-error`} className="text-danger pb-1">
                          {refused}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {/* In the same columns as the rows above, with nothing to move or remove. */}
          <ul aria-label={t('closingStages')} className="border-border flex flex-col border-t">
            {form.closing.map((stage) => (
              <li
                key={stage.rowId}
                className="border-border grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 border-b py-2.5 sm:gap-x-3 md:grid-cols-[1.25rem_minmax(0,1fr)_6.75rem]"
              >
                <span aria-hidden />
                <div className="flex min-w-0 flex-col gap-1">
                  {nameBox(stage, t(stage.kind === 'won' ? 'wonName' : 'lostName'))}
                  <span className="text-text-muted text-body-dense">{t('closing')}</span>
                </div>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={t('times')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id={boxId('firstContactSlaMinutes')}
              label={t('sla')}
              helper={t('slaHelper')}
              error={wrong('firstContactSlaMinutes')}
            >
              <Input
                value={form.firstContactSlaMinutes}
                inputMode="numeric"
                autoComplete="off"
                className="tabular-nums"
                onChange={(event) => {
                  const { value } = event.target;
                  change((f) => ({ ...f, firstContactSlaMinutes: value }));
                }}
              />
            </Field>
            <Field
              id={boxId('lockHours')}
              label={t('lockHours')}
              helper={t('lockHoursHelper')}
              error={wrong('lockHours')}
            >
              <Input
                value={form.lockHours}
                inputMode="numeric"
                autoComplete="off"
                className="tabular-nums"
                onChange={(event) => {
                  const { value } = event.target;
                  change((f) => ({ ...f, lockHours: value }));
                }}
              />
            </Field>
          </div>
          <Field
            id={boxId('name')}
            label={t('name')}
            helper={t('nameHelper')}
            error={wrong('name')}
          >
            <Input
              value={form.name}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => {
                const { value } = event.target;
                change((f) => ({ ...f, name: value }));
              }}
            />
          </Field>
        </Section>
      </form>
      {needsOf === undefined ? null : (
        <NeedsDialog
          stage={needsOf.name.trim() === '' ? shared('thisRow') : needsOf.name}
          needs={needsOf.requiredFields}
          returnFocusTo={() => [buttons.get(needsOf.rowId)]}
          onDone={(requiredFields) => {
            editRow(needsOf.rowId, { requiredFields });
            setNeedsOf(undefined);
          }}
          onClose={() => {
            setNeedsOf(undefined);
          }}
        />
      )}
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={
          removedNames.length === 0
            ? t('queue.title')
            : t('removeTitle', { count: removedNames.length, name: removedNames[0] ?? '' })
        }
        detail={[
          ...(removedNames.length === 0
            ? []
            : [t('removeBody', { count: removedNames.length, names: namesOf(removedNames) })]),
          ...queueSays,
          ...(removedNames.length > 0 && changes > removedNames.length ? [t('removeAlso')] : []),
        ].join(' ')}
        confirmLabel={removedNames.length === 0 ? t('savePipeline') : t('removeConfirm')}
        keepLabel={shared('keepEditing')}
        serious={removedNames.length > 0}
        pending={save.pending}
        failed={shared('questionFailed')}
        onConfirm={() => {
          if (!save.pending) send();
        }}
      />
      {question}
    </FormPage>
  );
}

const isBox = (name: string): name is (typeof BOXES)[number] =>
  (BOXES as readonly string[]).includes(name);
const boxId = (name: (typeof BOXES)[number]) => `pipeline-${name}`;
