'use client';

import type { LeaveTypeDto } from '@shakti/contracts';
import { Field, Input } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { NoticeBand } from '@shakti/ui/notice-band';
import { RadioField } from '@shakti/ui/radio-field';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setLeaveType } from '../../actions/hr';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { companyName, type CompanyOption } from './hr-text';
import { useSettingValues } from './setting-lists';
import { companyOf, FormNote, goToProblem, SettingForm, whoAtFirst, WhoFor } from './setting-parts';

/** Whole or half days, and the most of one kind a year (`LEAVE_DAYS_PER_YEAR_MAX`). */
const DAYS = /^\d{1,3}(\.[05])?$/;
const DAYS_MAX = 366;

/**
 * A kind of leave's form (`hr.leave_type.set`). Of all it holds the product acts on one thing,
 * paid or unpaid, which the salary sheet goes by; the days a year and what carries over are HR's
 * to go by, and the form says so.
 */
export function LeaveTypeForm({
  type: given,
  companies,
  back,
  onClose,
  onChangedMeanwhile,
  onSaved,
}: {
  type: LeaveTypeDto | undefined;
  companies: readonly CompanyOption[];
  back: { href: Route; label: string };
  onClose: () => void;
  /** Another changed the row since: the list reads it again, for the way back to it. */
  onChangedMeanwhile: () => void;
  onSaved: (type: LeaveTypeDto) => void;
}) {
  const t = useTranslations('hr.leaveTypes.form');
  const hr = useTranslations('hr');
  // The row as it was opened, which a save says it was read as, whatever the list shows since.
  const [type] = useState(given);
  const { run, pending, failure } = useCommand(setLeaveType);
  const { fieldError, formFailure } = useFieldFailure(failure, ['name', 'daysPerYear']);
  const { values, first, set, changes } = useSettingValues<{
    who: string;
    name: string;
    days: string;
    carries: boolean;
    paid: 'yes' | 'no' | undefined;
  }>({
    who: whoAtFirst(companies),
    name: type?.name ?? '',
    days: type === undefined ? '' : String(type.daysPerYear),
    carries: type?.carriesForward ?? false,
    paid: type === undefined ? undefined : type.paid ? 'yes' : 'no',
  });
  const [tried, setTried] = useState(false);
  const days = values.days.trim();
  const problems = {
    'leave-type-who': type === undefined && values.who === '' ? true : undefined,
    'leave-type-name': values.name.trim() === '' ? t('nameMissing') : undefined,
    'leave-type-days': DAYS.test(days) && Number(days) <= DAYS_MAX ? undefined : t('daysWrong'),
    'leave-type-paid': values.paid === undefined ? t('paidMissing') : undefined,
  };
  const said = (box: keyof typeof problems) => (tried ? problems[box] : undefined);

  function submit() {
    setTried(true);
    if (goToProblem(problems)) return;
    run(
      {
        ...(type === undefined ? {} : { id: type.id, expectedUpdatedAt: type.updatedAt }),
        entityId: type === undefined ? companyOf(values.who) : type.entityId,
        name: values.name.trim(),
        daysPerYear: Number(days),
        carriesForward: values.carries,
        paid: values.paid === 'yes',
        archived: type?.archived ?? false,
      },
      onSaved,
      {
        onFailed: ({ error }) => {
          if (error === 'hr_setting_changed_meanwhile') onChangedMeanwhile();
        },
      },
    );
  }

  return (
    <SettingForm
      title={type === undefined ? t('addTitle') : t('changeTitle', { name: type.name })}
      back={back}
      changes={changes}
      pending={pending}
      submitLabel={t('submit')}
      failure={formFailure}
      onSubmit={submit}
      onClose={onClose}
    >
      <WhoFor
        id="leave-type-who"
        value={values.who}
        fixed={
          type === undefined
            ? undefined
            : type.entityId === null
              ? hr('wholeGroup')
              : companyName(companies, type.entityId)
        }
        companies={companies}
        missing={said('leave-type-who') !== undefined}
        onChoose={(who) => {
          set({ who });
        }}
      />
      <Field
        id="leave-type-name"
        label={t('name')}
        error={said('leave-type-name') ?? fieldError('name')}
      >
        <Input
          autoComplete="off"
          maxLength={120}
          value={values.name}
          onChange={(event) => {
            set({ name: event.currentTarget.value });
          }}
        />
      </Field>
      <RadioField
        legend={t('paid')}
        name="leave-type-paid"
        value={values.paid}
        onValueChange={(paid) => {
          set({ paid });
        }}
        options={[
          { value: 'yes', label: t('paidYes'), detail: t('paidYesDetail') },
          { value: 'no', label: t('paidNo'), detail: t('paidNoDetail') },
        ]}
        error={said('leave-type-paid')}
      />
      <FormNote>
        {type !== undefined && values.paid !== first.paid ? (
          <NoticeBand tone="plain" title={t('paidChanged')} detail={t('paidChangedDetail')} />
        ) : null}
      </FormNote>
      <Field
        id="leave-type-days"
        label={t('days')}
        helper={t('daysHelper')}
        error={said('leave-type-days') ?? fieldError('daysPerYear')}
      >
        <Input
          inputMode="decimal"
          autoComplete="off"
          maxLength={5}
          className="max-w-32"
          value={values.days}
          onChange={(event) => {
            set({ days: event.currentTarget.value });
          }}
        />
      </Field>
      <CheckField
        label={t('carries')}
        detail={t('carriesDetail')}
        checked={values.carries}
        onChange={(event) => {
          set({ carries: event.currentTarget.checked });
        }}
      />
    </SettingForm>
  );
}
