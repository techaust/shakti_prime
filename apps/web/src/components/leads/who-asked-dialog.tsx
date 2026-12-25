'use client';

import type { LeadPeopleDto, LeadPersonSeen } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import { leadPeople, setLeadPerson } from '../../actions/lead-person';
import { LEAD_PERSON_ROLES } from '../../screens/contract-values';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';

/** The choice of a person who is not one of the customer's yet. */
const SOMEONE_ELSE = 'someone_else';

/**
 * "Who asked?" on a lead (`crm.lead.person.set`): one of the customer's people, with a number when
 * they have none, or a new person of the customer, and why. It opens on the person the lead names,
 * so that a number missing for them is added by the same choice; where it names nobody, nothing is
 * chosen, since that would be a guess.
 */
export function WhoAskedDialog({
  lead,
  returnFocusTo,
  onCancel,
  onSet,
}: {
  lead: { entityId: number; opportunityId: string };
  returnFocusTo: ReturnFocusTo;
  onCancel: () => void;
  /** Told once it is saved, so that the page reads the lead again. */
  onSet: () => void;
}) {
  const t = useTranslations('leads.whoAsked');
  const roles = useTranslations('customers.contacts.role');
  const common = useTranslations('common');
  const { load, failure: notRead } = useQuery<LeadPeopleDto>();
  const [people, setPeople] = useState<LeadPeopleDto['people']>();
  const [chosen, setChosen] = useState('');
  // Whom the lead named as this opened, which is what the choice replaces.
  const [asOpened, setAsOpened] = useState<LeadPersonSeen>({ askedBy: null });
  const { run, pending, failure } = useCommand(setLeadPerson);
  const { seen, changed, otherFailure } = useAsRead(asOpened, failure, {
    askedBy: { label: t('namedOnLead'), show: (person) => person?.name },
  });
  const { fieldError, formFailure } = useFieldFailure(otherFailure, [
    'person.name',
    'person.phone',
    'reason',
  ]);
  // What is still to be typed, said before anything is sent.
  const [missing, setMissing] = useState<'name' | 'reason'>();
  const { entityId, opportunityId } = lead;

  useEffect(() => {
    load(
      () => leadPeople({ entityId, opportunityId }),
      (answer) => {
        setPeople(answer.people);
        const named = answer.people.find((person) => person.id === answer.contactId);
        if (named === undefined) return;
        setChosen(named.id);
        setAsOpened({ askedBy: { id: named.id, name: named.name } });
      },
    );
  }, [load, entityId, opportunityId]);

  const known = people?.find((person) => person.id === chosen);
  const isNew = chosen === SOMEONE_ELSE;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || (known === undefined && !isNew)) return;
    const data = new FormData(e.currentTarget);
    const typed = formText(data, 'phone');
    const phone = typed === '' ? {} : { phone: typed };
    const name = known?.name ?? formText(data, 'name');
    const reason = formText(data, 'reason');
    const empty = name.length < 2 ? 'name' : reason.length < 3 ? 'reason' : undefined;
    setMissing(empty);
    if (empty !== undefined) {
      e.currentTarget.querySelector<HTMLElement>(`[name="${empty}"]`)?.focus();
      return;
    }
    run(
      {
        entityId,
        opportunityId,
        person:
          known === undefined
            ? { kind: 'new', name, role: formText(data, 'role'), ...phone }
            : { kind: 'known', contactId: known.id, ...phone },
        reason,
        seen,
      },
      (set) => {
        toast.success(
          set.notSent === 0
            ? t('saved', { name })
            : `${t('saved', { name })} ${t('notSent', { count: set.notSent, name })}`,
        );
        onSet();
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <FailureMessage failure={notRead} />
          {people === undefined ? (
            notRead === undefined ? (
              <p role="status" className="text-text-muted">
                {t('loading')}
              </p>
            ) : null
          ) : (
            <>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 font-medium">{t('person')}</legend>
                {[
                  ...people.map((person) => ({
                    value: person.id,
                    name: person.name,
                    about: `${roles(person.role)} · ${
                      person.phoneLast4 === null
                        ? t('noNumber')
                        : t('phoneEnding', { digits: person.phoneLast4 })
                    }`,
                  })),
                  { value: SOMEONE_ELSE, name: t('someoneElse'), about: undefined },
                ].map((option) => (
                  <label
                    key={option.value}
                    className="max-md:min-h-control-phone flex min-w-0 items-center gap-2"
                  >
                    <input
                      type="radio"
                      name="person"
                      value={option.value}
                      className="accent-accent size-4 shrink-0"
                      checked={chosen === option.value}
                      onChange={() => {
                        setChosen(option.value);
                      }}
                    />
                    <span className="min-w-0 break-words">
                      {option.name}
                      {option.about === undefined ? null : (
                        <span className="text-text-muted text-sm"> {option.about}</span>
                      )}
                    </span>
                  </label>
                ))}
              </fieldset>
              {isNew ? (
                <>
                  <Field
                    id="who-name"
                    label={t('name')}
                    error={missing === 'name' ? t('nameMissing') : fieldError('person.name')}
                  >
                    <Input name="name" autoComplete="off" required maxLength={120} />
                  </Field>
                  <Field id="who-role" label={t('role')}>
                    <Select name="role" defaultValue="family">
                      {LEAD_PERSON_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {roles(role)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </>
              ) : null}
              {isNew || known?.phoneLast4 === null ? (
                <Field
                  key={chosen}
                  id="who-phone"
                  label={t('phone')}
                  helper={isNew ? t('phoneHelper') : t('phoneMissing')}
                  error={fieldError('person.phone')}
                >
                  <Input name="phone" type="tel" inputMode="tel" autoComplete="off" />
                </Field>
              ) : null}
              <Field
                id="who-reason"
                label={t('reason')}
                helper={t('reasonHelper')}
                error={missing === 'reason' ? t('reasonMissing') : fieldError('reason')}
              >
                <Textarea name="reason" required maxLength={500} rows={2} />
              </Field>
            </>
          )}
          {changed === undefined ? null : <ChangedFacts {...changed} />}
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onCancel}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending} disabled={known === undefined && !isNew}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
