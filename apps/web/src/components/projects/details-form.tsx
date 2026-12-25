'use client';

import type { SubsidyFlowDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { updateSubsidyApplication } from '../../actions/subsidy';
import { loadFromTyped } from '../../screens/subsidy';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { FormRefusal } from './changed-meanwhile';
import { toFirstWrong } from './to-first-wrong';
import { useProjectForm } from './use-project-form';

const FORM = 'project-details';
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9/-]*$/;
const DATES = [
  'registeredOn',
  'feasibilityApprovedOn',
  'netMeterInstalledOn',
  'inspectedOn',
] as const;
type DateKey = (typeof DATES)[number];
/** What the form holds, each with its label under the same key. */
type DetailKey =
  | DateKey
  | 'portalApplicationNo'
  | 'consumerNo'
  | 'discom'
  | 'sanctionedLoadKw'
  | 'loadEnhancementRequired';
/** What stands for a date typed and not a real one, until it is put right. */
const NOT_A_DATE = 'wrong';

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
  const form = useProjectForm(
    {
      portalApplicationNo: flow.portalApplicationNo ?? '',
      consumerNo: flow.consumerNo ?? '',
      discom: flow.discom ?? '',
      sanctionedLoadKw: flow.sanctionedLoadKw === null ? '' : String(Number(flow.sanctionedLoadKw)),
      loadEnhancementRequired: flow.loadEnhancementRequired,
      registeredOn: flow.registeredOn ?? '',
      feasibilityApprovedOn: flow.feasibilityApprovedOn ?? '',
      netMeterInstalledOn: flow.netMeterInstalledOn ?? '',
      inspectedOn: flow.inspectedOn ?? '',
    },
    back.href,
  );
  const { values, set } = form;
  const { fieldError, formFailure } = useFieldFailure(save.failure, Object.keys(values));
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
        sanctionedLoadKw: frozen ? flow.sanctionedLoadKw : load,
        loadEnhancementRequired: values.loadEnhancementRequired,
        registeredOn: orNull(values.registeredOn),
        feasibilityApprovedOn: orNull(values.feasibilityApprovedOn),
        netMeterInstalledOn: orNull(values.netMeterInstalledOn),
        inspectedOn: orNull(values.inspectedOn),
        // Refused when any of it is another by now, with who changed what.
        shown: {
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
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('save')}
        </Button>
      }
    >
      <form
        id={FORM}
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
          error={error('sanctionedLoadKw', t('loadWrong'))}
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
        <FormRefusal failure={formFailure} fieldName={(field) => t(field as DetailKey)} />
      </form>
      {form.question}
    </FormPage>
  );
}
