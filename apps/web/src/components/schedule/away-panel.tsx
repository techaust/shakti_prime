'use client';

import type { UnavailabilityDto, UnavailabilityKind } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { recordUnavailability, removeUnavailability } from '../../actions/schedule';
import { UNAVAILABILITY_KINDS } from '../../screens/contract-values';
import { formatDateTime } from '../../screens/format';
import { istInstant, lastMinuteAway } from '../../screens/schedule';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * Unavailability (docs/03-roadmap-appendix/phase4.md §2): the company's people's time away not yet
 * over, soonest first, which the board's conflict check reads; a scheduler records a new one
 * (leave, training or other) or removes one recorded in error, which asks first, since visits can
 * then be booked for that time. An approved leave's follows HR's record and is not removed here.
 */
export function AwayPanel({
  entityId,
  items,
  people,
  today,
  onChanged,
}: {
  entityId: number;
  items: readonly UnavailabilityDto[];
  people: readonly { id: string; name: string }[];
  today: string;
  onChanged: (message: string) => void;
}) {
  const t = useTranslations('schedule.away');
  const [recording, setRecording] = useState(false);
  const [removing, setRemoving] = useState<UnavailabilityDto | undefined>();
  const names = new Map(people.map((p) => [p.id, p.name]));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button
          onClick={() => {
            setRecording(true);
          }}
        >
          {t('record')}
        </Button>
      </div>
      {items.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <div className="border-border overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t('caption')}</caption>
            <thead>
              <tr className="bg-surface-2">
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('person')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('kind')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('from')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('to')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('note')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  <span className="sr-only">{t('actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                // An approved leave's row follows HR's record: it is named so and has no Remove.
                const person = names.get(item.personId) ?? t('someone');
                return (
                  <tr key={item.id} className="border-border border-t">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {person}
                    </th>
                    <td className="px-3 py-2">
                      {item.approvedLeave ? t('approvedLeave') : t(`kinds.${item.kind}`)}
                    </td>
                    <td className="px-3 py-2">
                      <time dateTime={item.startsAt}>{formatDateTime(item.startsAt)}</time>
                    </td>
                    <td className="px-3 py-2">
                      <time dateTime={item.endsAt}>
                        {formatDateTime(lastMinuteAway(item.endsAt))}
                      </time>
                    </td>
                    <td className="px-3 py-2">{item.note ?? ''}</td>
                    <td className="px-3 py-2 text-right">
                      {item.approvedLeave ? null : (
                        <Button
                          variant="secondary"
                          aria-label={t('removeLabel', { person })}
                          onClick={() => {
                            setRemoving(item);
                          }}
                        >
                          {t('remove')}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {removing === undefined ? null : (
        <RemoveDialog
          entityId={entityId}
          item={removing}
          person={names.get(removing.personId) ?? t('someone')}
          onClose={() => {
            setRemoving(undefined);
          }}
          onDone={() => {
            setRemoving(undefined);
            onChanged(t('removed'));
          }}
        />
      )}
      {recording ? (
        <RecordDialog
          entityId={entityId}
          people={people}
          today={today}
          onClose={() => {
            setRecording(false);
          }}
          onDone={() => {
            setRecording(false);
            onChanged(t('recorded'));
          }}
        />
      ) : null}
    </div>
  );
}

/** The question before a time away is removed: whose, of what kind and when (exported for its test). */
export function RemoveDialog({
  entityId,
  item,
  person,
  onClose,
  onDone,
}: {
  entityId: number;
  item: UnavailabilityDto;
  person: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('schedule.away');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(removeUnavailability);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <DialogHeader>
          <DialogTitle>{t('removeTitle', { person })}</DialogTitle>
          <DialogDescription>
            {t('removeIntro', {
              kind: t(`kinds.${item.kind}`),
              from: formatDateTime(item.startsAt),
              to: formatDateTime(lastMinuteAway(item.endsAt)),
              person,
            })}
          </DialogDescription>
        </DialogHeader>
        <FailureMessage failure={failure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button
            pending={pending}
            onClick={() => {
              run({ entityId, unavailabilityId: item.id }, onDone);
            }}
          >
            {t('remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordDialog({
  entityId,
  people,
  today,
  onClose,
  onDone,
}: {
  entityId: number;
  people: readonly { id: string; name: string }[];
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('schedule.away');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(recordUnavailability);
  const { fieldError, formFailure } = useFieldFailure(failure, ['personId', 'endsAt', 'note']);
  const [missing, setMissing] = useState<'person' | 'from' | 'to' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const personId = formText(data, 'person');
    const fromDay = formText(data, 'fromDay');
    const toDay = formText(data, 'toDay');
    if (personId === '') {
      setMissing('person');
      return;
    }
    if (fromDay === '') {
      setMissing('from');
      return;
    }
    if (toDay === '') {
      setMissing('to');
      return;
    }
    setMissing(undefined);
    const note = formText(data, 'note');
    run(
      {
        entityId,
        personId,
        startsAt: istInstant(fromDay, formText(data, 'fromTime') || '00:00').toISOString(),
        endsAt: istInstant(toDay, formText(data, 'toTime') || '23:59').toISOString(),
        kind: formText(data, 'kind') as UnavailabilityKind,
        note: note === '' ? null : note,
      },
      onDone,
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('recordTitle')}</DialogTitle>
            <DialogDescription>{t('recordIntro')}</DialogDescription>
          </DialogHeader>
          <Field
            id="away-person"
            label={t('person')}
            error={missing === 'person' ? t('personMissing') : fieldError('personId')}
          >
            <Select name="person" defaultValue="">
              <option value="">{t('personChoose')}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="away-kind" label={t('kind')}>
            <Select name="kind" defaultValue="leave">
              {UNAVAILABILITY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="away-from-day"
              label={t('fromDay')}
              helper={t('dayHelper')}
              error={missing === 'from' ? t('dayMissing') : undefined}
            >
              <DateInput name="fromDay" defaultValue={today} />
            </Field>
            <Field id="away-from-time" label={t('fromTime')}>
              <Input type="time" name="fromTime" defaultValue="00:00" />
            </Field>
            <Field
              id="away-to-day"
              label={t('toDay')}
              helper={t('dayHelper')}
              error={missing === 'to' ? t('dayMissing') : fieldError('endsAt')}
            >
              <DateInput name="toDay" defaultValue={today} />
            </Field>
            <Field id="away-to-time" label={t('toTime')}>
              <Input type="time" name="toTime" defaultValue="23:59" />
            </Field>
          </div>
          <Field
            id="away-note"
            label={t('note')}
            helper={t('noteHelper')}
            error={fieldError('note')}
          >
            <Textarea name="note" rows={2} maxLength={200} />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('recordSubmit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
