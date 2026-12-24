'use client';

import type { ProjectSegment, ProjectStep } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { publishProjectTemplate } from '../../actions/projects';
import { moveItem, rowsChanged } from '../../screens/pipeline-settings';
import { keysOnto, stepDrafts, withKeys, type StepDraft } from '../../screens/project-steps';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { MovableRows, rowPlace } from '../settings-work/movable-rows';
import { PageLink } from '../settings-work/page-link';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

/** The most steps a project follows (`PROJECT_STEPS_MAX`). */
const STEPS_MAX = 30;
const FORM = 'steps-form';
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
  isNew,
  back,
}: {
  entityId: number;
  company: string;
  segment: ProjectSegment;
  title: string;
  steps: readonly ProjectStep[];
  /** Nobody has set this line's steps yet, so the standard ones can be used as they stand. */
  isNew: boolean;
  back: string;
}) {
  const t = useTranslations('projectSteps');
  const shared = useTranslations('settingsWork');
  const [opened] = useState(() => stepDrafts(steps));
  const { form, change, changes, question, saved } = useSettingForm<StepDraft[]>({
    opened,
    changesOf: rowsChanged,
    back,
  });
  const save = useCommand(publishProjectTemplate);
  const [unnamed, setUnnamed] = useState<ReadonlySet<string>>(new Set());
  const [tooFew, setTooFew] = useState(false);
  const [asking, setAsking] = useState(false);
  const newRows = useRef(0);

  useEffect(() => {
    const [first] = unnamed;
    if (first !== undefined) document.getElementById(rowPlace('step', first, 'box'))?.focus();
  }, [unnamed]);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (changes === 0 && !isNew) {
      toast(shared('nothingToSave'));
      return;
    }
    const missing = form.filter((r) => r.name.trim() === '').map((r) => r.rowId);
    setUnnamed(new Set(missing));
    setTooFew(form.length === 0);
    if (missing.length === 0 && form.length > 0) setAsking(true);
  }

  function publish() {
    if (save.pending) return;
    const sent = withKeys(form);
    save.run(
      {
        entityId,
        segment,
        steps: sent.map((r) => ({ key: r.key, title: r.name.trim(), requires: r.requires })),
      },
      () => {
        setAsking(false);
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
      back={{ href: back as Route, label: t('title') }}
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back as Route}>{shared('cancel')}</PageLink>
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('publish')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormFailure failure={save.failure} />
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
                unnamed.has(row.rowId) ? <span role="alert">{t('nameMissing')}</span> : undefined
              }
            >
              <Input
                value={row.name}
                maxLength={80}
                autoComplete="off"
                onChange={(event) => {
                  const name = event.target.value;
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
              setTimeout(() => {
                document.getElementById(rowPlace('step', rowId, 'box'))?.focus();
              });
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
        detail={t('askBody')}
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
