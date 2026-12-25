'use client';

import type {
  DocumentFlow,
  DocumentKind,
  DocumentRequirementDto,
  DocumentRequirementKey,
  SetDocumentRequirementInput,
} from '@shakti/contracts';
import { Button, Field, Select, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useId, useState, type SyntheticEvent } from 'react';
import { setDocumentRequirement } from '../../actions/documents';
import {
  DOCUMENT_KINDS,
  DOCUMENT_REQUIREMENT_KEYS,
  DOCUMENT_STEP_KEYS,
  requirementsToAdd,
} from '../../screens/document-values';
import { kindOf, papersOfStep } from '../../screens/papers';
import { settingHref } from '../../screens/setting-address';
import { inSentence } from '../../screens/settings-words';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { PageLink } from '../settings-work/page-link';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';

const FORM = 'paper-form';
const ERRORS = ['stepKey', 'requirementKey', 'acceptedKinds'];

interface PaperDraft {
  stepKey: string;
  /** Undefined when the step asks for every paper there is. */
  paper: DocumentRequirementKey | undefined;
  kinds: readonly DocumentKind[];
  mandatory: boolean;
  active: boolean;
}

const changesOf = (saved: PaperDraft, now: PaperDraft) =>
  (['stepKey', 'paper', 'mandatory', 'active'] as const).filter((k) => saved[k] !== now[k]).length +
  (saved.kinds.join() === now.kinds.join() ? 0 : 1);

/** What a paper asks, as the form holds it: never its place, which is changed on the list alone. */
const ruleOf = ({ mandatory, kinds, active }: PaperDraft) => ({
  mandatory,
  acceptedKinds: [...kinds],
  active,
});

/** The kinds in the order they are offered, so that a tick put back is no change. */
const ordered = (kinds: ReadonlySet<DocumentKind>) => DOCUMENT_KINDS.filter((k) => kinds.has(k));

/**
 * A paper a step waits for: a new one, or one it asks for already, changed
 * (`documents.requirement.set`). A new one offers only what the step does not ask for, and leads to
 * what it does, so a paper is never replaced by adding it again; it goes last in the step.
 */
export function PaperForm({
  entityId,
  company,
  flow,
  papers,
  paper,
  firstStep,
  back,
}: {
  entityId: number;
  company: string;
  flow: DocumentFlow;
  /** The company's papers. */
  papers: readonly DocumentRequirementDto[];
  /** The one that is changed; undefined for a new one. */
  paper: DocumentRequirementDto | undefined;
  /** The step a new one starts at. */
  firstStep: string;
  back: Route;
}) {
  const t = useTranslations('documents.settings');
  const docs = useTranslations('documents');
  const shared = useTranslations('settingsWork');
  const id = useId();
  const startAt = (stepKey: string): Pick<PaperDraft, 'stepKey' | 'paper' | 'kinds'> => {
    const first = requirementsToAdd(papers, flow, stepKey)[0];
    const kind = first === undefined ? undefined : kindOf(first);
    return { stepKey, paper: first, kinds: kind === undefined ? [] : [kind] };
  };
  const [opened] = useState<PaperDraft>(() =>
    paper === undefined
      ? { ...startAt(firstStep), mandatory: true, active: true }
      : {
          stepKey: paper.stepKey,
          paper: paper.requirementKey,
          kinds: ordered(new Set(paper.acceptedKinds)),
          mandatory: paper.mandatory,
          active: paper.active,
        },
  );
  const { form, change, changes, question, saved } = useSettingForm<PaperDraft>({
    opened,
    changesOf,
    back,
  });
  // The rule the form was opened on, or last saved: one another person changed since is refused.
  const [shown, setShown] = useState(() => ruleOf(opened));
  const save = useCommand(setDocumentRequirement);
  const { fieldError, formFailure } = useFieldFailure(save.failure, ERRORS);
  const [noKind, setNoKind] = useState(false);
  const listed = papersOfStep(papers, flow, form.stepKey);
  const known = new Set(listed.map((p) => p.requirementKey));
  const stepName = (key: string) =>
    docs(`step.${key as (typeof DOCUMENT_STEP_KEYS)[DocumentFlow][number]}`);
  const where = { company, flow: inSentence(docs(`flow.${flow}`)) };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending || form.paper === undefined) return;
    if (paper !== undefined && changes === 0) {
      toast(shared('nothingToSave'));
      return;
    }
    setNoKind(form.kinds.length === 0);
    if (form.kinds.length === 0) return;
    const place = { entityId, flow, stepKey: form.stepKey, requirementKey: form.paper };
    const rule = ruleOf(form);
    const input: SetDocumentRequirementInput =
      paper === undefined
        ? { mode: 'add', ...place, ...rule }
        : { mode: 'change', ...place, opened: shown, ...rule };
    save.run(input, (answer) => {
      setShown(rule);
      saved(
        form,
        form,
        t(paper === undefined ? 'addedToast' : 'savedToast', {
          requirement: docs(`requirement.${answer.requirementKey}`),
        }),
      );
    });
  }

  const kindsError = noKind ? (
    <span role="alert">{t('kindMissing')}</span>
  ) : (
    fieldError('acceptedKinds')
  );
  return (
    <FormPage
      title={
        paper === undefined ? t('addRequirement') : docs(`requirement.${paper.requirementKey}`)
      }
      description={
        paper === undefined
          ? t('addIntro', where)
          : t('changeIntro', { ...where, step: stepName(paper.stepKey) })
      }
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
          setting="paper"
          fieldName={(field) => t(`ruleField.${field as 'mandatory' | 'acceptedKinds' | 'active'}`)}
        />
      }
      save={
        <Button
          type="submit"
          form={FORM}
          pending={save.pending}
          aria-disabled={form.paper === undefined || undefined}
        >
          {paper === undefined ? t('submitNew') : t('submitRequirement')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-6">
        {paper === undefined ? (
          <>
            <Field id={`${id}-step`} label={t('step')} error={fieldError('stepKey')}>
              <Select
                value={form.stepKey}
                onChange={(event) => {
                  const next = startAt(event.target.value);
                  change((f) => ({ ...f, ...next }));
                }}
              >
                {DOCUMENT_STEP_KEYS[flow].map((s) => (
                  <option key={s} value={s}>
                    {docs(`step.${s}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex flex-col gap-2">
              <Field
                id={`${id}-paper`}
                label={t('paper')}
                error={fieldError('requirementKey')}
                {...(form.paper === undefined ? { helper: t('stepListsAll') } : {})}
              >
                <Select
                  value={form.paper ?? ''}
                  disabled={form.paper === undefined}
                  onChange={(event) => {
                    const next = event.target.value as DocumentRequirementKey;
                    const kind = kindOf(next);
                    change((f) => ({
                      ...f,
                      paper: next,
                      kinds: kind === undefined ? f.kinds : [kind],
                    }));
                  }}
                >
                  {form.paper === undefined ? <option value="">{t('noPaperLeft')}</option> : null}
                  {DOCUMENT_REQUIREMENT_KEYS.map((k) => (
                    <option key={k} value={k} disabled={known.has(k)}>
                      {known.has(k)
                        ? t('alreadyAsked', { requirement: docs(`requirement.${k}`) })
                        : docs(`requirement.${k}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              {listed.length === 0 ? null : (
                <p className="text-text-muted">
                  {t('asksAlready')}{' '}
                  {listed.map((p, i) => (
                    <span key={p.id}>
                      {i === 0 ? null : ', '}
                      <PageLink
                        className="text-accent-text underline underline-offset-4"
                        href={settingHref('/settings/document-requirements/edit', {
                          company: entityId,
                          flow,
                          step: p.stepKey,
                          paper: p.requirementKey,
                        })}
                      >
                        {docs(`requirement.${p.requirementKey}`)}
                      </PageLink>
                    </span>
                  ))}
                </p>
              )}
            </div>
          </>
        ) : null}
        <fieldset aria-describedby={kindsError === undefined ? undefined : `${id}-kinds-error`}>
          <legend className="text-text-muted mb-1 font-medium">{t('kinds')}</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {DOCUMENT_KINDS.map((k) => (
              <CheckField
                key={k}
                label={docs(`kind.${k}`)}
                checked={form.kinds.includes(k)}
                onChange={(event) => {
                  const on = event.target.checked;
                  setNoKind(false);
                  change((f) => {
                    const next = new Set(f.kinds);
                    if (on) next.add(k);
                    else next.delete(k);
                    return { ...f, kinds: ordered(next) };
                  });
                }}
              />
            ))}
          </div>
          {kindsError === undefined ? null : (
            <p id={`${id}-kinds-error`} className="text-danger pt-1">
              {kindsError}
            </p>
          )}
        </fieldset>
        <div className="flex flex-col gap-1">
          <CheckField
            label={t('mandatoryCheck')}
            detail={t('mandatoryDetail')}
            checked={form.mandatory}
            onChange={(event) => {
              const mandatory = event.target.checked;
              change((f) => ({ ...f, mandatory }));
            }}
          />
          <CheckField
            label={t('activeCheck')}
            detail={t('activeDetail')}
            checked={form.active}
            onChange={(event) => {
              const active = event.target.checked;
              change((f) => ({ ...f, active }));
            }}
          />
        </div>
      </form>
      {question}
    </FormPage>
  );
}
