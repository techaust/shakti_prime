'use client';

import type { ProjectSegment, ProjectStep } from '@shakti/contracts';
import { Button, Field, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { publishProjectTemplate } from '../../actions/projects';
import { moveItem, rowsChanged } from '../../screens/pipeline-settings';
import { keysOnto, stepDrafts, withKeys, type StepDraft } from '../../screens/project-steps';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { MovableRows, rowPlace } from '../settings-work/movable-rows';
import { NameBox } from '../settings-work/name-box';
import { PageLink } from '../settings-work/page-link';
import { useFocusNext } from '../settings-work/use-focus-next';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

/** The most steps a project follows (`PROJECT_STEPS_MAX`). */
const STEPS_MAX = 30;
const FORM = 'steps-form';
/** The step the customer signs in (`handover-sign.ts`), whatever it is called. */
const HANDOVER = 'handover';
const ADD = 'step-add';

/**
 * One business line's steps, named and put in order, then used for its new projects
 * (docs/03-roadmap-appendix/phase4.md §6.1, question 2 (a)). A step kept from the version shown
 * keeps its key and the documents it requires; a new one gets a key from its name.
 */
export function StepsForm({
  entityId,
  company,
  segment,
  title,
  steps,
  version,
  standard,
  back,
}: {
  entityId: number;
  company: string;
  segment: ProjectSegment;
  title: string;
  steps: readonly ProjectStep[];
  /**
   * The version these steps are; 0 where nobody has set them, so the standard ones can be used as
   * they stand.
   */
  version: number;
  /** The standard steps by the names they have here, for one that is typed in again. */
  standard: readonly { key: string; name: string }[];
  back: Route;
}) {
  const t = useTranslations('projectSteps');
  const shared = useTranslations('settingsWork');
  const [opened] = useState(() => stepDrafts(steps));
  const [shown, setShown] = useState(version);
  const { form, change, changes, question, saved } = useSettingForm<StepDraft[]>({
    opened,
    changesOf: rowsChanged,
    back,
  });
  const focusNext = useFocusNext();
  const save = useCommand(publishProjectTemplate);
  const [unnamed, setUnnamed] = useState<ReadonlySet<string>>(new Set());
  const [tooFew, setTooFew] = useState(false);
  const [asking, setAsking] = useState(false);
  const newRows = useRef(0);

  /** The steps to save. One typed in again is the step it was, and asks for the same papers. */
  const keyed = (rows: StepDraft[]) => {
    const known = [...steps.map((s) => ({ key: s.key, name: s.title })), ...standard];
    return withKeys(rows, known).map((row, i) =>
      rows[i]?.key === undefined
        ? { ...row, requires: [...(steps.find((s) => s.key === row.key)?.requires ?? [])] }
        : row,
    );
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (changes === 0 && shown > 0) {
      toast(shared('nothingToSave'));
      return;
    }
    const missing = form.filter((r) => r.name.trim() === '').map((r) => r.rowId);
    setUnnamed(new Set(missing));
    setTooFew(form.length === 0);
    const [first] = missing;
    if (first !== undefined) focusNext(rowPlace('step', first, 'box'));
    else if (form.length > 0) setAsking(true);
  }

  function publish() {
    if (save.pending) return;
    const sent = keyed(form);
    save.run(
      {
        entityId,
        segment,
        openedVersion: shown,
        steps: sent.map((r) => ({ key: r.key, title: r.name.trim(), requires: r.requires })),
      },
      (published) => {
        setAsking(false);
        setShown(published.version);
        saved(form, sent, t('published'), { onto: (typed) => keysOnto(typed, sent) });
      },
      {
        onFailed: () => {
          setAsking(false);
        },
      },
    );
  }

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
      failure={<FormFailure failure={save.failure} setting="steps" />}
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('publish')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {tooFew ? (
          <p role="alert" className="text-danger">
            {t('tooFew')}
          </p>
        ) : null}
        <MovableRows
          prefix="step"
          label={title}
          rows={form}
          addId={ADD}
          box={(row, index) => (
            <Field
              id={rowPlace('step', row.rowId, 'box')}
              label={t('stepName', { number: index + 1 })}
              className="[&>label]:sr-only"
              error={
                unnamed.has(row.rowId) && row.name.trim() === '' ? (
                  <span role="alert">{t('nameMissing')}</span>
                ) : undefined
              }
            >
              <NameBox
                value={row.name}
                maxLength={80}
                onName={(name) => {
                  change((rows) => rows.map((r) => (r.rowId === row.rowId ? { ...r, name } : r)));
                }}
              />
            </Field>
          )}
          onMove={(index, by) => {
            change((rows) => moveItem(rows, index, by));
          }}
          onRemove={(index) => {
            change((rows) => rows.filter((_, i) => i !== index));
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            id={ADD}
            variant="secondary"
            aria-disabled={form.length >= STEPS_MAX || undefined}
            onClick={() => {
              if (form.length >= STEPS_MAX) return;
              newRows.current += 1;
              const rowId = `new-${String(newRows.current)}`;
              setTooFew(false);
              change((rows) => [...rows, { rowId, key: undefined, name: '', requires: [] }]);
              focusNext(rowPlace('step', rowId, 'box'));
            }}
          >
            <AddIcon aria-hidden />
            {t('add')}
          </Button>
          {form.length >= STEPS_MAX ? <p className="text-text-muted">{t('tooMany')}</p> : null}
        </div>
      </form>
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('askTitle')}
        detail={[
          t('askBody'),
          ...(keyed(form).some((r) => r.key === HANDOVER) ? [] : [t('noHandover')]),
        ].join(' ')}
        confirmLabel={t('publish')}
        keepLabel={shared('keepEditing')}
        pending={save.pending}
        failed={shared('questionFailed')}
        onConfirm={publish}
      />
      {question}
    </FormPage>
  );
}
