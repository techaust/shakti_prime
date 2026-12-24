'use client';

import type { EmployeeDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { createEmployee, updateEmployee } from '../../actions/hr';
import { personHref, STAFF_HREF, type PersonFormPlace } from '../../screens/staff';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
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

const fieldsOf = (employee: EmployeeDto): PersonFields => ({
  name: employee.name,
  phone: employee.phone ?? '',
  managerId: employee.managerId ?? NONE,
  shiftId: employee.shiftId ?? NONE,
  office: employee.office ?? NONE,
  userId: employee.userId ?? NONE,
  joinedOn: employee.joinedOn,
});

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
 * until HR chooses another.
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
  const [start] = useState(() => (employee === undefined ? NEW_PERSON : fieldsOf(employee)));
  const [fields, setFields] = useState(() => {
    const linked = given.people.find((p) => p.id === signIn);
    if (linked === undefined) return start;
    return { ...start, userId: linked.id, ...(start.name === '' ? { name: linked.name } : {}) };
  });
  const [tried, setTried] = useState(false);
  const create = useCommand(createEmployee);
  const update = useCommand(updateEmployee);
  const { pending, failure } = employee === undefined ? create : update;
  const { fieldError, formFailure } = useFieldFailure(failure, Object.keys(start));
  const names = Object.keys(start) as (keyof PersonFields)[];
  const changes =
    names.filter((name) => fields[name] !== start[name]).length + (entityId === first ? 0 : 1);
  const guard = useLeaveGuard(changes > 0);

  useEffect(() => {
    if (place !== undefined) document.getElementById(`person-${place}`)?.focus();
  }, [place]);

  const set = (change: Partial<PersonFields>) => {
    setFields((before) => ({ ...before, ...change }));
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
    else update.run({ ...details, id: employee.id }, done);
  }

  const back: { href: Route; label: string } =
    employee === undefined
      ? { href: STAFF_HREF, label: t('staff') }
      : { href: personHref(employee.id), label: employee.name };
  const managers = (choices?.managers ?? []).filter((m) => m.id !== employee?.id);
  const shifts = choices?.shifts ?? [];
  const offices = choices?.offices ?? [];
  const oldManager =
    employee?.managerId != null && !managers.some((m) => m.id === employee.managerId);
  const oldShift = employee?.shiftId != null && !shifts.some((s) => s.id === employee.shiftId);
  const oldOffice = employee?.office != null && !offices.includes(employee.office);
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
          helper={t('managerHelper')}
          error={wrong('managerId')}
        >
          <Select name="managerId" {...box('managerId')}>
            {fields.managerId === ASK ? <option value={ASK}>{t('chooseManager')}</option> : null}
            {oldManager ? (
              <option value={employee.managerId ?? NONE}>
                {t('leftManager', { name: saved?.managerName ?? '' })}
              </option>
            ) : null}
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
            {oldShift ? (
              <option value={employee.shiftId ?? NONE}>
                {t('archivedShift', { name: saved?.shiftName ?? '' })}
              </option>
            ) : null}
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
            {oldOffice ? (
              <option value={employee.office ?? NONE}>
                {t('oldOffice', { name: employee.office ?? '' })}
              </option>
            ) : null}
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
            {employee?.userId == null ? null : (
              <option value={employee.userId}>{t('currentSignIn')}</option>
            )}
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
            {...(start.joinedOn === undefined ? {} : { defaultValue: start.joinedOn })}
            onValueChange={(joinedOn) => {
              set({ joinedOn });
            }}
          />
        </Field>
        <FailureMessage failure={formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}
