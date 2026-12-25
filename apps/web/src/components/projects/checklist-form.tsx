'use client';

import type { ChecklistItem, ChecklistItemKind, ProjectSegment } from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { publishChecklist } from '../../actions/project-qc';
import { CHECKLIST_ITEM_KINDS, CHECKLIST_ITEMS_MAX_WEB } from '../../screens/contract-values';
import { moveItem, rowsChanged } from '../../screens/pipeline-settings';
import {
  itemDrafts,
  itemProblems,
  itemsOf,
  keysOnto,
  withKeys,
  type ItemDraft,
  type ItemProblem,
} from '../../screens/project-steps';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { MovableRows, rowPlace } from '../settings-work/movable-rows';
import { PageLink } from '../settings-work/page-link';
import { useFocusNext } from '../settings-work/use-focus-next';
import { stillWrong } from '../settings-work/still-wrong';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

const FORM = 'checklist-form';
const ADD = 'item-add';
const NONE: ReadonlyMap<string, ItemProblem> = new Map();
const lowest = (rowId: string) => `item-${rowId}-lowest`;

/**
 * The checklist of one step, changed as a list and used from then on
 * (docs/03-roadmap-appendix/phase4.md §7.3). An item kept from the version shown keeps its key; a
 * new one gets a key from its name. Saving no item takes the checklist off the step, which asks.
 */
export function ChecklistForm({
  entityId,
  company,
  segment,
  stepKey,
  step,
  title,
  items,
  version,
  back,
}: {
  entityId: number;
  company: string;
  segment: ProjectSegment;
  stepKey: string;
  /** The step's name. */
  step: string;
  title: string;
  items: readonly ChecklistItem[];
  /** The version these items are, an empty one too; 0 where the step never had a checklist. */
  version: number;
  back: Route;
}) {
  const t = useTranslations('checklists');
  const shared = useTranslations('settingsWork');
  const [opened] = useState(() => itemDrafts(items));
  const [shown, setShown] = useState(version);
  const { form, change, changes, question, saved } = useSettingForm<ItemDraft[]>({
    opened,
    changesOf: rowsChanged,
    back,
  });
  const focusNext = useFocusNext();
  const save = useCommand(publishChecklist);
  const [said, setSaid] = useState(NONE);
  const problems = stillWrong(said, itemProblems(form));
  const [asking, setAsking] = useState(false);
  const newRows = useRef(0);
  const full = form.length >= CHECKLIST_ITEMS_MAX_WEB;

  const edit = (rowId: string, patch: Partial<ItemDraft>) => {
    change((rows) => rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  function publish() {
    if (save.pending) return;
    const sent = withKeys(form);
    save.run(
      { entityId, segment, stepKey, openedVersion: shown, items: itemsOf(sent) },
      (published) => {
        setAsking(false);
        setShown(published.version);
        saved(form, sent, t(form.length === 0 ? 'takenOff' : 'published'), {
          onto: (typed) => keysOnto(typed, sent),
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
      toast(shared('nothingToSave'));
      return;
    }
    const found = itemProblems(form);
    setSaid(found);
    const [first] = found;
    if (first !== undefined) {
      const [rowId, problem] = first;
      focusNext(problem === 'boundsWrong' ? lowest(rowId) : rowPlace('item', rowId, 'box'));
      return;
    }
    if (form.length === 0) setAsking(true);
    else publish();
  }

  const addButton = (
    <Button
      id={ADD}
      variant="secondary"
      aria-disabled={full || undefined}
      onClick={() => {
        if (full) return;
        newRows.current += 1;
        const rowId = `new-${String(newRows.current)}`;
        change((rows) => [
          ...rows,
          { rowId, key: undefined, name: '', kind: 'yes_no', min: '', max: '' },
        ]);
        focusNext(rowPlace('item', rowId, 'box'));
      }}
    >
      <AddIcon aria-hidden />
      {t('addItem')}
    </Button>
  );

  return (
    <FormPage
      title={title}
      description={t('editIntro', { company })}
      back={{ href: back, label: t('title') }}
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back}>{shared('cancel')}</PageLink>
        </Button>
      }
      failure={<FormFailure failure={save.failure} setting="checklist" />}
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('publish')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {form.length === 0 ? (
          <EmptyState
            title={t('none')}
            message={t(items.length === 0 ? 'noItems' : 'noneNote')}
            action={addButton}
          />
        ) : (
          <MovableRows
            prefix="item"
            label={title}
            rows={form}
            addId={ADD}
            box={(row, index) => (
              <Field
                id={rowPlace('item', row.rowId, 'box')}
                label={t('itemLabel', { number: index + 1 })}
                className="[&>label]:sr-only"
                error={
                  problems.get(row.rowId) === 'labelMissing' ? (
                    <span role="alert">{t('labelMissing')}</span>
                  ) : undefined
                }
              >
                <Input
                  value={row.name}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(event) => {
                    edit(row.rowId, { name: event.target.value });
                  }}
                />
              </Field>
            )}
            beside={(row, index) => (
              <Select
                aria-label={t('kindOf', { number: index + 1 })}
                value={row.kind}
                onChange={(event) => {
                  edit(row.rowId, { kind: event.target.value as ChecklistItemKind });
                }}
              >
                {CHECKLIST_ITEM_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`kinds.${k}`)}
                  </option>
                ))}
              </Select>
            )}
            under={(row, index) =>
              row.kind === 'number' ? (
                <Range
                  row={row}
                  number={index + 1}
                  wrong={problems.get(row.rowId) === 'boundsWrong'}
                  onChange={(patch) => {
                    edit(row.rowId, patch);
                  }}
                />
              ) : null
            }
            onMove={(index, by) => {
              change((rows) => moveItem(rows, index, by));
            }}
            onRemove={(index) => {
              change((rows) => rows.filter((_, i) => i !== index));
            }}
          />
        )}
        <div className="flex flex-wrap items-center gap-3">
          {form.length === 0 ? null : addButton}
          {full ? <p className="text-text-muted">{t('tooMany')}</p> : null}
        </div>
      </form>
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('askTitle', { step })}
        detail={t('askBody')}
        confirmLabel={t('takeOff')}
        keepLabel={shared('keepEditing')}
        serious
        pending={save.pending}
        failed={shared('questionFailed')}
        onConfirm={publish}
      />
      {question}
    </FormPage>
  );
}

/** The lowest and the highest number an answer may be; an empty box is no limit. */
function Range({
  row,
  number,
  wrong,
  onChange,
}: {
  row: ItemDraft;
  number: number;
  wrong: boolean;
  onChange: (patch: Partial<ItemDraft>) => void;
}) {
  const t = useTranslations('checklists');
  const commaWords = useCommaWords();
  const errorId = `${lowest(row.rowId)}-wrong`;
  const bound = (part: 'min' | 'max') => (
    <Input
      {...(part === 'min' ? { id: lowest(row.rowId) } : {})}
      aria-label={t(part, { number })}
      aria-describedby={wrong ? errorId : undefined}
      invalid={wrong}
      value={row[part]}
      inputMode="decimal"
      autoComplete="off"
      className="w-24 tabular-nums"
      onChange={(event) => {
        onChange(part === 'min' ? { min: event.target.value } : { max: event.target.value });
      }}
    />
  );
  return (
    <div className="flex flex-col gap-1 pt-1">
      <span className="text-text-muted flex flex-wrap items-center gap-2">
        <span>{t('allowedFrom')}</span>
        {bound('min')}
        <span>{t('allowedTo')}</span>
        {bound('max')}
      </span>
      {wrong ? (
        <span id={errorId} role="alert" className="text-danger">
          {commaWords(row.min) ?? commaWords(row.max) ?? t('boundsWrong')}
        </span>
      ) : (
        <span className="text-text-muted text-caption">{t('boundHelper')}</span>
      )}
    </div>
  );
}
