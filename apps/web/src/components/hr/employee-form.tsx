'use client';

import type { EmployeeDto, EmployeeFormFacts } from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { createEmployee, updateEmployee } from '../../actions/hr';
import { personHref, STAFF_HREF, type PersonFormPlace } from '../../screens/staff';
import { formatDate, formatPhone } from '../../screens/format';
import { anyOf } from '../../screens/goes-to';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useStillShown } from '../screens/use-still-shown';
import { FormPage } from '../shell/form-page';
import { readPersonChoices, type PersonChoices } from './person-choices';

const FORM = 'person';
/** Nothing chosen yet, on a new person: the two that must be settled are asked for. */
const ASK = '';
/** Chosen, and it is nobody or nothing; no id is a lone space, and no name is stored as one. */
const NONE = ' ';

/** What the boxes hold; `joinedOn` is undefined while no whole date is typed. */
interface PersonFields {
  name: string;
  phone: string;
  managerId: string;
  shiftId: string;
  office: string;
  userId: string;
  joinedOn: string | undefined;
}

const NEW_PERSON: PersonFields = {
  name: '',
  phone: '',
  managerId: ASK,
  shiftId: ASK,
  office: NONE,
  userId: NONE,
  joinedOn: undefined,
};

/** The facts a save rests on, as the page read them. */
const factsOf = (employee: EmployeeDto): EmployeeFormFacts => ({
  userId: employee.userId,
  name: employee.name,
  phone: employee.phone,
  managerId: employee.managerId,
  shiftId: employee.shiftId,
  office: employee.office,
  joinedOn: employee.joinedOn,
});
/** A new person has no record that anybody could have changed. */
const NO_FACTS: EmployeeFormFacts = {
  userId: null,
  name: '',
  phone: null,
  managerId: null,
  shiftId: null,
  office: null,
  joinedOn: '',
};

const fieldsOf = (employee: EmployeeFormFacts): PersonFields => ({
  name: employee.name,
  phone: employee.phone ?? '',
  managerId: employee.managerId ?? NONE,
  shiftId: employee.shiftId ?? NONE,
  office: employee.office ?? NONE,
  userId: employee.userId ?? NONE,
  joinedOn: employee.joinedOn,
});

/** The page's lists with what is new since: a choice made from the first stays in its list. */
function bothChoices(before: PersonChoices, now: PersonChoices): PersonChoices {
  const both = <T extends { id: string }>(first: readonly T[], then: readonly T[]) => [
    ...first,
    ...then.filter((one) => !first.some((f) => f.id === one.id)),
  ];
  return {
    ...now,
    managers: both(before.managers, now.managers),
    shifts: both(before.shifts, now.shifts),
    people: both(before.people, now.people),
    offices: [...new Set([...before.offices, ...now.offices])],
  };
}

/** What must be right before anything is sent, in the order of the boxes, with each box's id. */
const NEEDED = {
  name: 'person-name',
  managerId: 'person-manager',
  shiftId: 'person-shift',
  joinedOn: 'person-joined',
} as const;
type Needed = keyof typeof NEEDED;

/**
 * HR's form for a person on the staff (docs/runs/phase7/vs-people.md point 18): somebody new of one
 * company (`hr.employee.create`), or every detail of one already there (`hr.employee.update`). Who
 * they work under and their shift are asked, and may be answered with nobody and none yet. A shift
 * since archived, a manager who has left and an office written before the places were kept stay
 * until HR chooses another. A box nobody typed in holds what the record holds: when somebody else
 * changed the record meanwhile, the save is refused, the form says what changed and by whom, and
 * those boxes take it.
 */
export function PersonForm({
  employee,
  saved,
  companies,
  first,
  choices: given,
  place,
  signIn,
}: {
  employee?: EmployeeDto;
  /** The names of the saved shift and manager, which the choices may no longer hold. */
  saved?: { shiftName: string | null; managerName: string | null };
  /** The companies a new person may join. */
  companies: readonly { id: number; name: string }[];
  first: number;
  /** What the first company offers. */
  choices: PersonChoices;
  /** The box the reader came to fill in. */
  place?: PersonFormPlace | undefined;
  /** The sign-in the reader came to link; one the company does not offer is left out. */
  signIn?: string | undefined;
}) {
  const t = useTranslations('hr.staffForm');
  const common = useTranslations('common');
  const router = useRouter();
  const stillShown = useStillShown();
  const [entityId, setEntityId] = useState(first);
  const [choices, setChoices] = useState<PersonChoices | undefined>(given);
  const { load, failure: unread } = useQuery<PersonChoices>();
  // What the reader typed or chose; the other boxes hold the record.
  const [typed, setTyped] = useState<Partial<PersonFields>>(() => {
    const linked = given.people.find((p) => p.id === signIn);
    if (linked === undefined) return {};
    return { userId: linked.id, ...(employee === undefined ? { name: linked.name } : {}) };
  });
  const [tried, setTried] = useState(false);
  const create = useCommand(createEmployee);
  const update = useCommand(updateEmployee);
  const { pending } = employee === undefined ? create : update;
  // The facts the form was opened with, kept as they were when the page is read again under it.
  const [opened] = useState(() => (employee === undefined ? NO_FACTS : factsOf(employee)));
  const nameIn = (list: readonly { id: string; name: string }[], id: string) =>
    list.find((one) => one.id === id)?.name ?? t('addedSince');
  const known = <T extends { id: string; name: string }>(
    list: readonly T[],
    id: string | null | undefined,
    name: string | null | undefined,
  ): readonly { id: string; name: string }[] =>
    id == null || name == null ? list : [...list, { id, name }];
  const { seen, changed, otherFailure } = useAsRead(opened, update.failure, {
    name: { label: t('name'), show: (name) => name },
    phone: { label: t('phoneFact'), show: (phone) => phone !== null && formatPhone(phone) },
    managerId: {
      label: t('manager'),
      show: (id) =>
        nameIn(known(choices?.managers ?? [], opened.managerId, saved?.managerName), id ?? ''),
    },
    shiftId: {
      label: t('shift'),
      show: (id) =>
        nameIn(known(choices?.shifts ?? [], opened.shiftId, saved?.shiftName), id ?? ''),
    },
    office: { label: t('office'), show: (office) => office },
    userId: {
      label: t('signIn'),
      show: (id) => nameIn(known(choices?.people ?? [], opened.userId, t('signInThen')), id ?? ''),
    },
    joinedOn: { label: t('joinedOn'), show: formatDate },
  });
  const base = employee === undefined ? NEW_PERSON : fieldsOf(seen);
  const fields: PersonFields = { ...base, ...typed };
  const names = Object.keys(NEW_PERSON) as (keyof PersonFields)[];
  const { fieldError, formFailure } = useFieldFailure(
    employee === undefined ? create.failure : otherFailure,
    names,
  );
  const changes =
    names.filter((name) => fields[name] !== base[name]).length + (entityId === first ? 0 : 1);
  const guard = useLeaveGuard(changes > 0);

  useEffect(() => {
    if (place !== undefined) document.getElementById(`person-${place}`)?.focus();
  }, [place]);

  const set = (change: Partial<PersonFields>) => {
    setTyped((before) => ({ ...before, ...change }));
  };
  /** A box's value and what writes it. */
  const box = (name: Exclude<keyof PersonFields, 'joinedOn'>) => ({
    value: fields[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      set({ [name]: event.currentTarget.value });
    },
  });

  /** Another company has other people, shifts and places, so what was chosen of the first goes. */
  function chooseCompany(id: number) {
    setEntityId(id);
    set({ managerId: ASK, shiftId: ASK, office: NONE, userId: NONE });
    setChoices(undefined);
    load(() => readPersonChoices(id), setChoices);
  }

  const missing: Readonly<Record<Needed, string | undefined>> = {
    name: fields.name.trim() === '' ? t('nameMissing') : undefined,
    managerId: fields.managerId === ASK ? t('managerMissing') : undefined,
    shiftId: fields.shiftId === ASK ? t('shiftMissing') : undefined,
    joinedOn: fields.joinedOn === undefined ? t('joinedOnMissing') : undefined,
  };
  const wrong = (name: Needed) => (tried ? missing[name] : undefined) ?? fieldError(name);

  /** Who or what the record names now may be newer than the lists of this page. */
  function readChoicesAgain(failure: CommandFailure) {
    if (failure.asRead === undefined) return;
    load(
      () => readPersonChoices(entityId),
      (now) => {
        setChoices((before) => (before === undefined ? now : bothChoices(before, now)));
      },
    );
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || choices === undefined) return;
    setTried(true);
    const problem = (Object.keys(NEEDED) as Needed[]).find((name) => missing[name] !== undefined);
    if (problem !== undefined) {
      document.getElementById(NEEDED[problem])?.focus();
      return;
    }
    const chosen = (value: string) => value.trim() || null;
    const details = {
      name: fields.name.trim(),
      phone: chosen(fields.phone),
      managerId: chosen(fields.managerId),
      shiftId: chosen(fields.shiftId),
      office: chosen(fields.office),
      userId: chosen(fields.userId),
      joinedOn: fields.joinedOn,
    };
    const done = (person: EmployeeDto) => {
      toast.success(employee === undefined ? t('added', { name: person.name }) : t('saved'));
      if (stillShown()) router.push(personHref(person.id));
      router.refresh();
    };
    if (employee === undefined) create.run({ ...details, entityId }, done);
    else update.run({ ...details, id: employee.id, seen }, done, { onFailed: readChoicesAgain });
  }

  const back: { href: Route; label: string } =
    employee === undefined
      ? { href: STAFF_HREF, label: t('staff') }
      : { href: personHref(employee.id), label: employee.name };
  const managers = (choices?.managers ?? []).filter((m) => m.id !== employee?.id);
  /** Beside the choice: who answers their leave and claims, when that is not the one chosen. */
  function managerWords() {
    if (choices === undefined || fields.managerId === ASK) return t('managerHelper');
    if (choices.hrSignIns.includes(fields.userId)) return t('decidesHr');
    const names = anyOf(choices.decidesInPlace);
    const chosen = managers.find((m) => m.id === fields.managerId);
    if (chosen === undefined && fields.managerId !== NONE) return t('managerHelper');
    if (chosen?.leave === true && chosen.claims) return t('managerHelper');
    if (names === '') return t('noOneDecides');
    if (chosen === undefined) return t('decidesNobody', { names });
    return t(chosen.leave ? 'decidesLeave' : chosen.claims ? 'decidesClaims' : 'decidesNone', {
      names,
    });
  }
  const shifts = choices?.shifts ?? [];
  const offices = choices?.offices ?? [];
  // What the record held as the form opened, or holds since, and the lists do not.
  const kept = (
    list: readonly { id: string }[],
    was: string | null,
    now: string | null,
    old: string,
  ) =>
    [...new Set([was, now])]
      .filter((id) => id !== null && !list.some((one) => one.id === id))
      .map((id) => (
        <option key={id} value={id ?? NONE}>
          {id === was ? old : t('addedSince')}
        </option>
      ));
  const oldOffices = [...new Set([opened.office, seen.office])].filter(
    (office) => office !== null && !offices.includes(office),
  );
  return (
    <FormPage
      title={employee === undefined ? t('addTitle') : t('editTitle', { name: employee.name })}
      description={employee === undefined ? t('intro') : undefined}
      back={back}
      changes={changes}
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{common('cancel')}</Link>
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={pending} disabled={choices === undefined}>
          {t(employee === undefined ? 'add' : 'save')}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field id="person-name" label={t('name')} error={wrong('name')}>
          <Input name="name" autoComplete="off" maxLength={120} {...box('name')} />
        </Field>
        {employee === undefined && companies.length > 1 ? (
          <Field id="person-company" label={t('company')}>
            <Select
              value={String(entityId)}
              onChange={(event) => {
                chooseCompany(Number(event.currentTarget.value));
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {unread === undefined ? null : <FailureMessage failure={unread} />}
        <Field
          id="person-phone"
          label={t('phone')}
          helper={t('phoneHelper')}
          error={fieldError('phone')}
        >
          <Input
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            maxLength={20}
            {...box('phone')}
          />
        </Field>
        <Field
          id="person-manager"
          label={t('manager')}
          helper={managerWords()}
          error={wrong('managerId')}
        >
          <Select name="managerId" {...box('managerId')}>
            {fields.managerId === ASK ? <option value={ASK}>{t('chooseManager')}</option> : null}
            {kept(
              managers,
              opened.managerId,
              seen.managerId,
              t('leftManager', { name: saved?.managerName ?? '' }),
            )}
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            <option value={NONE}>{t('noManager')}</option>
          </Select>
        </Field>
        <Field
          id="person-shift"
          label={t('shift')}
          helper={t(employee === undefined ? 'shiftHelper' : 'shiftHelperChange')}
          error={wrong('shiftId')}
        >
          <Select name="shiftId" {...box('shiftId')}>
            {fields.shiftId === ASK ? <option value={ASK}>{t('chooseShift')}</option> : null}
            {kept(
              shifts,
              opened.shiftId,
              seen.shiftId,
              t('archivedShift', { name: saved?.shiftName ?? '' }),
            )}
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={NONE}>{t('noShift')}</option>
          </Select>
        </Field>
        <Field
          id="person-office"
          label={t('office')}
          helper={t('officeHelper')}
          error={fieldError('office')}
        >
          <Select name="office" {...box('office')}>
            <option value={NONE}>{t('noOffice')}</option>
            {oldOffices.map((office) => (
              <option key={office} value={office ?? NONE}>
                {t('oldOffice', { name: office ?? '' })}
              </option>
            ))}
            {offices.map((office) => (
              <option key={office} value={office}>
                {office}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="person-sign-in"
          label={t('signIn')}
          helper={t('signInHelper')}
          error={fieldError('userId')}
        >
          <Select name="userId" {...box('userId')}>
            <option value={NONE}>{t('noSignIn')}</option>
            {kept(choices?.people ?? [], opened.userId, seen.userId, t('currentSignIn'))}
            {(choices?.people ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="person-joined"
          label={t('joinedOn')}
          helper={t('dateHelper')}
          error={wrong('joinedOn')}
        >
          <DateInput
            key={base.joinedOn}
            {...(fields.joinedOn === undefined ? {} : { defaultValue: fields.joinedOn })}
            onValueChange={(joinedOn) => {
              set({ joinedOn });
            }}
          />
        </Field>
        <FailureMessage failure={formFailure} />
        {changed === undefined ? null : <ChangedFacts {...changed} />}
      </form>
      {guard.question}
    </FormPage>
  );
}
