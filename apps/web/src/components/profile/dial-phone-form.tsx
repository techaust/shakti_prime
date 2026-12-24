'use client';

import type { CallerProfileDto } from '@shakti/contracts';
import { Button, Field, Input, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { saveDialPhone } from '../../actions/dialling';
import { formatPhone } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';

export interface DialPhoneRow {
  entityId: number;
  company: string;
  phone: string | null;
}

const inBox = (phone: string | null) => (phone === null ? '' : formatPhone(phone));
type Numbers = Readonly<Record<number, string>>;

/** One company's box, with what the server said of the number typed in it. */
function PhoneBox({
  row,
  showCompany,
  value,
  failure,
  onChange,
}: {
  row: DialPhoneRow;
  showCompany: boolean;
  value: string;
  failure: CommandFailure | undefined;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('profile.dialPhone');
  const { fieldError, formFailure } = useFieldFailure(failure, ['phone']);
  return (
    <div className="flex flex-col gap-1">
      <Field
        id={`dial-phone-${String(row.entityId)}`}
        label={showCompany ? t('labelIn', { company: row.company }) : t('label')}
        helper={t('helper')}
        error={fieldError('phone')}
      >
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={value}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
        />
      </Field>
      <FailureMessage failure={formFailure} />
    </div>
  );
}

/**
 * The phone a call from the screen rings first, in each company the person calls for
 * (docs/03-roadmap-appendix/phase2.md §6.3, `crm.caller_profile.set_dial_phone`): one form with a
 * box for each. Save sends only the numbers that changed, each by itself, so one that is refused
 * keeps none of the others back, and says under its own box why. Only the person's own number is
 * ever set here; an empty box clears it.
 */
export function DialPhoneForm({ rows }: { rows: readonly DialPhoneRow[] }) {
  const t = useTranslations('profile.dialPhone');
  const start = Object.fromEntries(rows.map((row) => [row.entityId, inBox(row.phone)]));
  const [saved, setSaved] = useState<Numbers>(start);
  const [typed, setTyped] = useState<Numbers>(start);
  const [failures, setFailures] = useState<Readonly<Record<number, CommandFailure>>>({});
  const { run, pending } = useCommand<CallerProfileDto>(saveDialPhone);
  const changed = rows.filter((row) => typed[row.entityId] !== saved[row.entityId]);
  const guard = useLeaveGuard(changed.length > 0);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || changed.length === 0) return;
    setFailures({});
    let done = 0;
    let refused = 0;
    const answered = () => {
      if (done + refused < changed.length) return;
      if (refused === 0) toast.success(t('saved', { count: done }));
      else toast.error(t('partly', { saved: done }));
    };
    for (const { entityId } of changed) {
      run(
        { entityId, phone: typed[entityId] ?? '' },
        ({ dialPhone }) => {
          setSaved((all) => ({ ...all, [entityId]: inBox(dialPhone) }));
          setTyped((all) => ({ ...all, [entityId]: inBox(dialPhone) }));
          done += 1;
          answered();
        },
        {
          // A key of its own for each company's number.
          subject: String(entityId),
          onFailed: (failure) => {
            setFailures((all) => ({ ...all, [entityId]: failure }));
            refused += 1;
            answered();
          },
        },
      );
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <p className="text-text-muted">{t('intro')}</p>
      {rows.map((row) => (
        <PhoneBox
          key={row.entityId}
          row={row}
          showCompany={rows.length > 1}
          value={typed[row.entityId] ?? ''}
          failure={failures[row.entityId]}
          onChange={(value) => {
            setTyped((all) => ({ ...all, [row.entityId]: value }));
          }}
        />
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" pending={pending}>
          {t('save')}
        </Button>
        <span role="status">
          {changed.length === 0 ? null : (
            <StatusBadge tone="warning">{t('unsaved', { count: changed.length })}</StatusBadge>
          )}
        </span>
      </div>
      {guard.question}
    </form>
  );
}
