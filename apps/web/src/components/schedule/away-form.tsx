'use client';

import type { UnavailabilityKind } from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { recordUnavailability } from '../../actions/schedule';
import { UNAVAILABILITY_KINDS } from '../../screens/contract-values';
import { istInstant } from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { usePageForm } from './use-page-form';

const FORM = 'away-time';
const NOTE_MAX = 200;

/**
 * Record training or other time away (docs/runs/phase7/vs-visits.md, point 10): whole days, or the
 * hours of them. Approved leave comes by itself.
 */
/** Leave is asked for under Leave and comes on the schedule once HR approves it, so it is not typed. */
const TYPED_KINDS = UNAVAILABILITY_KINDS.filter((kind) => kind !== 'leave');

export function AwayForm({
  entityId,
  people,
  today,
  back,
}: {
  entityId: number;
  people: readonly { id: string; name: string }[];
  today: string;
  back: PageBack;
}) {
  const t = useTranslations('schedule.away');
  const goBack = useTranslations('projects')('goBack');
  const record = useCommand(recordUnavailability);
  const { fieldError, formFailure } = useFieldFailure(record.failure, [
    'personId',
    'endsAt',
    'note',
  ]);
  const form = usePageForm<{
    person: string;
    kind: UnavailabilityKind;
    first: string;
    last: string;
    hours: boolean;
    from: string;
    to: string;
    note: string;
  }>({
    person: '',
    kind: 'training',
    first: today,
    last: today,
    hours: false,
    from: '09:00',
    to: '18:00',
    note: '',
  });
  const { values } = form;
  const [wrong, setWrong] = useState<'person' | 'first' | 'last' | 'ends' | undefined>();
  const set = (next: Partial<typeof values>) => {
    setWrong(undefined);
    form.set(next);
  };

  function save() {
    if (record.pending) return;
    const { person, kind, first, last, hours, from, to } = values;
    const starts = istInstant(first, hours && from !== '' ? from : '00:00');
    const ends = istInstant(last, hours && to !== '' ? to : '23:59');
    const lacks =
      person === ''
        ? 'person'
        : first === ''
          ? 'first'
          : last === ''
            ? 'last'
            : ends <= starts
              ? 'ends'
              : undefined;
    setWrong(lacks);
    if (lacks !== undefined) {
      toFirstWrong();
      return;
    }
    const note = values.note.trim();
    record.run(
      {
        entityId,
        personId: person,
        startsAt: starts.toISOString(),
        endsAt: ends.toISOString(),
        kind,
        note: note === '' ? null : note,
      },
      () => {
        toast.success(t('recorded'));
        form.done(back.href);
      },
    );
  }

  return (
    <FormPage
      title={t('formTitle')}
      description={t('formIntro')}
      back={back}
      changes={form.changes}
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            form.leave(back.href);
          }}
        >
          {goBack}
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={record.pending}>
          {t('submitRecord')}
        </Button>
      }
    >
      <form
        id={FORM}
        noValidate
        className="flex min-w-0 flex-col gap-6"
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          save();
        }}
      >
        <Field
          id="away-person"
          label={t('who')}
          error={wrong === 'person' ? t('whoMissing') : fieldError('personId')}
        >
          <Select
            value={values.person}
            onChange={(event) => {
              set({ person: event.currentTarget.value });
            }}
          >
            <option value="">{t('whoChoose')}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </Select>
        </Field>
        <RadioField
          legend={t('kind')}
          name="away-kind"
          look="chips"
          value={values.kind}
          onValueChange={(kind) => {
            set({ kind });
          }}
          options={TYPED_KINDS.map((kind) => ({
            value: kind,
            label: t(`kinds.${kind}`),
          }))}
        />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <Field
            id="away-first"
            label={t('firstDay')}
            helper={t('dayHelper')}
            error={wrong === 'first' ? t('dayMissing') : undefined}
          >
            <DateInput
              defaultValue={values.first}
              onValueChange={(first) => {
                set({ first: first ?? '' });
              }}
            />
          </Field>
          <Field
            id="away-last"
            label={t('lastDay')}
            helper={t('dayHelper')}
            error={
              wrong === 'last'
                ? t('dayMissing')
                : wrong === 'ends'
                  ? t('endsBefore')
                  : fieldError('endsAt')
            }
          >
            <DateInput
              defaultValue={values.last}
              onValueChange={(last) => {
                set({ last: last ?? '' });
              }}
            />
          </Field>
        </div>
        <CheckField
          label={t('part')}
          detail={t('partHelper')}
          checked={values.hours}
          onChange={(event) => {
            set({ hours: event.currentTarget.checked });
          }}
        />
        {values.hours ? (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Field id="away-from" label={t('fromTime')}>
              <Input
                type="time"
                value={values.from}
                onChange={(event) => {
                  set({ from: event.currentTarget.value });
                }}
              />
            </Field>
            <Field id="away-to" label={t('toTime')}>
              <Input
                type="time"
                value={values.to}
                onChange={(event) => {
                  set({ to: event.currentTarget.value });
                }}
              />
            </Field>
          </div>
        ) : null}
        <Field id="away-note" label={t('note')} helper={t('noteHelper')} error={fieldError('note')}>
          <Textarea
            rows={2}
            maxLength={NOTE_MAX}
            value={values.note}
            onChange={(event) => {
              set({ note: event.currentTarget.value });
            }}
          />
        </Field>
        <ActFailure failure={formFailure} />
      </form>
      {form.question}
    </FormPage>
  );
}
