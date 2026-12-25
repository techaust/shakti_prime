'use client';

import type { SubsidyDetailsAsRead, SubsidyFlowDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { updateSubsidyApplication } from '../../actions/subsidy';
import { formatDate } from '../../screens/format';
import { loadFromTyped } from '../../screens/subsidy';
import { useFieldFailure } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { toFirstWrong } from './to-first-wrong';
import { followUntouched, useProjectForm } from './use-project-form';

const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9/-]*$/;
const DATES = [
  'registeredOn',
  'feasibilityApprovedOn',
  'netMeterInstalledOn',
  'inspectedOn',
] as const;
type DateKey = (typeof DATES)[number];
/** What stands for a date typed and not a real one, until it is put right. */
const NOT_A_DATE = 'wrong';

const dayOf = (day: string | null) => day && formatDate(day);

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

/**
 * What the portal and the electricity bill say (docs/runs/phase7/vs-projects.md, point 15), for
 * whoever writes the project. The load is fixed while the feasibility waits for its answer and
 * once it is approved; whether it must be increased first is decided at the survey.
 */
export function DetailsForm({
  project,
  flow,
  back,
}: {
  project: { entityId: number; id: string };
  flow: SubsidyFlowDto;
  back: PageBack;
}) {
  const t = useTranslations('subsidy.details');
  const words = useTranslations('projects.details');
  const goBack = useTranslations('projects')('goBack');
  const save = useCommand(updateSubsidyApplication);
  // The form saves every field, so it sends each as it read it.
  const { seen, changed, otherFailure } = useAsRead<SubsidyDetailsAsRead>(
    {
      portalApplicationNo: flow.portalApplicationNo,
      consumerNo: flow.consumerNo,
      discom: flow.discom,
      sanctionedLoadKw: flow.sanctionedLoadKw,
      loadEnhancementRequired: flow.loadEnhancementRequired,
      registeredOn: flow.registeredOn,
      feasibilityApprovedOn: flow.feasibilityApprovedOn,
      netMeterInstalledOn: flow.netMeterInstalledOn,
      inspectedOn: flow.inspectedOn,
    },
    save.failure,
    {
      portalApplicationNo: { label: t('portalApplicationNo'), show: (no) => no },
      consumerNo: { label: t('consumerNo'), show: (no) => no },
      discom: { label: t('discom'), show: (name) => name },
      sanctionedLoadKw: { label: t('sanctionedLoadKw'), show: (load) => Number(load) },
      loadEnhancementRequired: {
        label: t('loadEnhancementRequired'),
        show: (required) => t(required ? 'yes' : 'no'),
      },
      registeredOn: { label: t('registeredOn'), show: dayOf },
      feasibilityApprovedOn: { label: t('feasibilityApprovedOn'), show: dayOf },
      netMeterInstalledOn: { label: t('netMeterInstalledOn'), show: dayOf },
      inspectedOn: { label: t('inspectedOn'), show: dayOf },
    },
  );
  const form = useProjectForm(
    {
      portalApplicationNo: seen.portalApplicationNo ?? '',
      consumerNo: seen.consumerNo ?? '',
      discom: seen.discom ?? '',
      sanctionedLoadKw: seen.sanctionedLoadKw === null ? '' : String(Number(seen.sanctionedLoadKw)),
      loadEnhancementRequired: seen.loadEnhancementRequired,
      registeredOn: seen.registeredOn ?? '',
      feasibilityApprovedOn: seen.feasibilityApprovedOn ?? '',
      netMeterInstalledOn: seen.netMeterInstalledOn ?? '',
      inspectedOn: seen.inspectedOn ?? '',
    },
    back.href,
    followUntouched,
  );
  const { values, set } = form;
  const commaWords = useCommaWords();
  const { fieldError, formFailure } = useFieldFailure(otherFailure, Object.keys(values));
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const locked = flow.sanctionedLoadLockedAt !== null;
  const underReview =
    !locked && flow.gates.some((g) => g.gate === 'feasibility' && g.state === 'submitted');
  const frozen = locked || underReview;

  function submit() {
    if (save.pending) return;
    const bad = new Set<string>();
    for (const key of ['portalApplicationNo', 'consumerNo'] as const) {
      const value = orNull(values[key]);
      if (value !== null && !REFERENCE.test(value)) bad.add(key);
    }
    const typedLoad = orNull(values.sanctionedLoadKw);
    const load = typedLoad === null ? null : loadFromTyped(typedLoad);
    if (!frozen && load === undefined) bad.add('sanctionedLoadKw');
    for (const key of DATES) if (values[key] === NOT_A_DATE) bad.add(key);
    setWrong(bad);
    if (bad.size > 0) {
      toFirstWrong();
      return;
    }
    save.run(
      {
        entityId: project.entityId,
        projectId: project.id,
        portalApplicationNo: orNull(values.portalApplicationNo),
        consumerNo: orNull(values.consumerNo),
        discom: orNull(values.discom),
        sanctionedLoadKw: frozen ? seen.sanctionedLoadKw : load,
        loadEnhancementRequired: values.loadEnhancementRequired,
        registeredOn: orNull(values.registeredOn),
        feasibilityApprovedOn: orNull(values.feasibilityApprovedOn),
        netMeterInstalledOn: orNull(values.netMeterInstalledOn),
        inspectedOn: orNull(values.inspectedOn),
        seen,
      },
      () => {
        toast.success(words('done'));
        form.done();
      },
    );
  }

  const change = (next: Partial<typeof values>) => {
    setWrong(new Set());
    set(next);
  };
  const error = (name: string, sentence: string) => (wrong.has(name) ? sentence : fieldError(name));
  const text = (
    key: 'portalApplicationNo' | 'consumerNo' | 'discom',
    most: number,
    helper?: string,
  ) => (
    <Field
      id={`details-${key}`}
      label={t(key)}
      helper={helper}
      error={error(key, t('referenceWrong'))}
    >
      <Input
        autoComplete="off"
        maxLength={most}
        value={values[key]}
        onChange={(event) => {
          change({ [key]: event.target.value });
        }}
      />
    </Field>
  );
  const day = (key: DateKey) => (
    <Field key={key} id={`details-${key}`} label={t(key)} error={error(key, t('dateWrong'))}>
      <DateInput
        // It keeps what was typed itself, so it is drawn afresh with another day to start from.
        key={seen[key]}
        {...(values[key] === '' || values[key] === NOT_A_DATE ? {} : { defaultValue: values[key] })}
        onValueChange={(iso, typed) => {
          change({ [key]: iso ?? (typed === '' ? '' : NOT_A_DATE) });
        }}
      />
    </Field>
  );

  return (
    <FormPage
      title={words('title')}
      description={t('intro')}
      back={back}
      changes={form.changes}
      cancel={
        <Button variant="secondary" onClick={form.leave}>
          {goBack}
        </Button>
      }
      failure={<ActFailure failure={formFailure} underForm />}
      save={
        <Button pending={save.pending} onClick={submit}>
          {t('save')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {text('portalApplicationNo', 40, t('referenceHelper'))}
        {text('consumerNo', 30, t('referenceHelper'))}
        {text('discom', 80)}
        <Field
          id="details-load"
          label={t('sanctionedLoadKw')}
          helper={t(
            locked
              ? 'sanctionedLoadLocked'
              : underReview
                ? 'sanctionedLoadUnderReview'
                : 'sanctionedLoadHelper',
          )}
          error={error('sanctionedLoadKw', commaWords(values.sanctionedLoadKw) ?? t('loadWrong'))}
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={values.sanctionedLoadKw}
            readOnly={frozen}
            aria-readonly={frozen || undefined}
            onChange={(event) => {
              change({ sanctionedLoadKw: event.target.value });
            }}
          />
        </Field>
        {flow.stage === 'survey' ? (
          <CheckField
            label={t('loadEnhancementRequired')}
            checked={values.loadEnhancementRequired}
            onChange={(event) => {
              change({ loadEnhancementRequired: event.target.checked });
            }}
          />
        ) : null}
        <div className="grid gap-5 sm:grid-cols-2">{DATES.map(day)}</div>
        {changed === undefined ? null : <ChangedFacts {...changed} />}
      </form>
      {form.question}
    </FormPage>
  );
}
