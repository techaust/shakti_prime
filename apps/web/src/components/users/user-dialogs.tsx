'use client';

import type { OpenLeadsDto, TeamOptionsDto, UserDto, UserPageDto } from '@shakti/contracts';
import { DialogDescription, DialogHeader, DialogTitle, Field, Input } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  clearSignInLock,
  inviteUser,
  listUsers,
  reactivateUser,
  resetTwoFactor,
  setUserRoles,
  suspendUser,
} from '../../actions/admin';
import { countOpenLeads, listTeamOptions } from '../../actions/teams';
import {
  changedMeanwhile,
  choicesAfter,
  entityRolesFrom,
  roleChoicesOf,
  type ChangedMeanwhile,
  type RoleChoices,
} from '../../screens/user-roles';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { Footer, type Companies } from './move-leads';
import { RolesField } from './roles-field';

const INVITE_FIELDS = ['displayName', 'email', 'entityRoles'] as const;

/** The row of `entityRoles` a failure is about (`entityRoles.1`), when it names one. */
function failedRow(failure: CommandFailure | undefined): number | undefined {
  const row = /^entityRoles\.(\d+)/.exec(failure?.field ?? '')?.[1];
  return row === undefined ? undefined : Number(row);
}

/**
 * The teams to choose from, read again as the form opens and whenever its window comes back to the
 * front: they may have been made in another tab meanwhile. The page's own until the answer comes.
 */
function useFreshTeams(fromPage: TeamOptionsDto): TeamOptionsDto {
  const [options, setOptions] = useState(fromPage);
  const { load } = useQuery<TeamOptionsDto>();
  useEffect(() => {
    const read = () => {
      load(() => listTeamOptions(), setOptions);
    };
    read();
    window.addEventListener('focus', read);
    return () => {
      window.removeEventListener('focus', read);
    };
  }, [load]);
  return options;
}

/** Invite: name, work email, a role and a team per company; the action emails the set-password link. */
export function InviteForm({
  companies,
  roleKeys,
  teamOptions,
  onDone,
  onCancel,
}: {
  companies: Companies;
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
  onDone: (user: UserDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.inviteDialog');
  const { run, pending, failure } = useCommand(inviteUser);
  const { fieldError, formFailure } = useFieldFailure(failure, INVITE_FIELDS);
  const teams = useFreshTeams(teamOptions);
  const [choices, setChoices] = useState<RoleChoices>(() => roleChoicesOf([], companies));
  const [needsRole, setNeedsRole] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const entityRoles = entityRolesFrom(choices, companies);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    run(
      { displayName: formText(data, 'displayName'), email: formText(data, 'email'), entityRoles },
      onDone,
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <Field id="invite-name" label={t('name')} error={fieldError('displayName')}>
        <Input name="displayName" required minLength={2} maxLength={120} autoComplete="off" />
      </Field>
      <Field id="invite-email" label={t('email')} error={fieldError('email')}>
        <Input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <RolesField
        idPrefix="invite-role"
        companies={companies}
        roleKeys={roleKeys}
        teamOptions={teams}
        choices={choices}
        onChange={setChoices}
        error={needsRole ? t('needsRole') : fieldError('entityRoles')}
        errorRow={needsRole ? undefined : failedRow(failure)}
      />
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

/**
 * Change roles: replaces every role and team of the person, which signs them out everywhere. Their
 * work follows them into a new team, so the form counts their open leads as it opens and says how
 * many go along before anything is saved; it does not wait for the count. When somebody else
 * changed the person's roles meanwhile, the save is refused, and the form says what they changed
 * and goes on from there with the choices made in it, so that saving again is a choice too.
 */
export function RolesForm({
  user,
  companies,
  roleKeys,
  teamOptions,
  onDone,
  onCancel,
}: {
  user: UserDto;
  companies: Companies;
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
  onDone: (user: UserDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.rolesDialog');
  const invite = useTranslations('users.inviteDialog');
  const { run, pending, failure } = useCommand(setUserRoles);
  const { fieldError, formFailure } = useFieldFailure(failure, ['entityRoles']);
  const teams = useFreshTeams(teamOptions);
  const [choices, setChoices] = useState<RoleChoices>(() =>
    roleChoicesOf(user.entityRoles, companies),
  );
  const [needsRole, setNeedsRole] = useState(false);
  // What the choices were made from, which the save is compared with.
  const [read, setRead] = useState(user.entityRoles);
  const [changes, setChanges] = useState<ChangedMeanwhile[]>([]);
  const fresh = useQuery<UserPageDto>();
  const { load } = useQuery<OpenLeadsDto[] | null>();
  const [openLeads, setOpenLeads] = useState<OpenLeadsDto[] | null | undefined>();
  useEffect(() => {
    load(() => countOpenLeads({ userId: user.id }), setOpenLeads);
  }, [load, user.id]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const entityRoles = entityRolesFrom(choices, companies, read);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    run({ userId: user.id, entityRoles, rolesRead: read }, onDone, {
      onFailed: ({ error }) => {
        if (error === 'user_roles_changed_meanwhile') readAgain();
      },
    });
  }

  function readAgain() {
    fresh.load(
      () => listUsers({ limit: 1, userId: user.id }),
      ({ items: [now] }) => {
        if (now === undefined) return;
        setChanges(changedMeanwhile(read, now.entityRoles, companies));
        setChoices((mine) => choicesAfter(mine, read, now.entityRoles, companies));
        setRead(now.entityRoles);
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: user.displayName })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <RolesField
        idPrefix="change-role"
        companies={companies}
        roleKeys={roleKeys}
        teamOptions={teams}
        current={read}
        openLeads={openLeads}
        choices={choices}
        onChange={setChoices}
        error={needsRole ? invite('needsRole') : fieldError('entityRoles')}
        errorRow={needsRole ? undefined : failedRow(failure)}
      />
      <FailureMessage failure={formFailure} />
      <ChangedList changes={changes} companies={companies} teamOptions={teams} />
      <FailureMessage failure={fresh.failure} />
      <Footer onCancel={onCancel} pending={pending || fresh.pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

/** What somebody else changed while the form was open: company by company, what was and what is. */
function ChangedList({
  changes,
  companies,
  teamOptions,
}: {
  changes: readonly ChangedMeanwhile[];
  companies: Companies;
  teamOptions: TeamOptionsDto;
}) {
  const t = useTranslations('users.rolesDialog');
  const roles = useTranslations('roles');
  if (changes.length === 0) return null;
  const inWords = (row: ChangedMeanwhile['now']) => {
    if (row === undefined) return t('noAccess');
    const role = roles(row.roleKey);
    const team = teamOptions.teams.find((x) => x.id === row.teamId)?.name;
    return team === undefined ? t('roleAlone', { role }) : t('roleInTeam', { role, team });
  };
  return (
    <div role="status" className="bg-surface-2 rounded-lg px-4 py-3">
      <p className="font-medium">{t('changedMeanwhile')}</p>
      <ul className="mt-1 list-disc pl-5">
        {changes.map((c) => (
          <li key={c.entityId}>
            {t('changedIn', {
              company: companies.find((x) => x.id === c.entityId)?.name ?? '',
              before: inWords(c.before),
              now: inWords(c.now),
            })}
          </li>
        ))}
      </ul>
      <p className="text-text-muted mt-1">{t('yoursKept')}</p>
    </div>
  );
}

/** Suspend: blocks sign-in and ends every sign-in; an optional reason goes to the activity log. */
export function SuspendForm({
  user,
  onDone,
  onCancel,
}: {
  user: UserDto;
  onDone: (user: UserDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.suspendDialog');
  const { run, pending, failure } = useCommand(suspendUser);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason');
    run({ userId: user.id, ...(reason === '' ? {} : { reason }) }, onDone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: user.displayName })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <Field
        id="suspend-reason"
        label={t('reason')}
        helper={t('reasonHelper')}
        error={fieldError('reason')}
      >
        <Input name="reason" maxLength={200} autoComplete="off" />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending} danger>
        {t('submit')}
      </Footer>
    </form>
  );
}

/**
 * A confirmation with one action on one person: reactivate, reset the authenticator app or lift
 * the sign-in lock. The dialog says what happens before the button is pressed.
 */
function ConfirmForm<T>({
  user,
  action,
  title,
  intro,
  more,
  submit: label,
  danger = false,
  onDone,
  onCancel,
}: {
  user: UserDto;
  action: Parameters<typeof useCommand<T>>[0];
  title: string;
  intro: string;
  more?: string;
  submit: string;
  danger?: boolean;
  onDone: (data: T) => void;
  onCancel: () => void;
}) {
  const { run, pending, failure } = useCommand(action);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) run({ userId: user.id }, onDone);
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{intro}</DialogDescription>
      </DialogHeader>
      {more === undefined ? null : <p className="text-text-muted">{more}</p>}
      <FailureMessage failure={failure} />
      <Footer onCancel={onCancel} pending={pending} danger={danger}>
        {label}
      </Footer>
    </form>
  );
}

export function ReactivateForm(props: {
  user: UserDto;
  onDone: (user: UserDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.reactivateDialog');
  return (
    <ConfirmForm
      {...props}
      action={reactivateUser}
      title={t('title', { name: props.user.displayName })}
      intro={t('intro')}
      submit={t('submit')}
    />
  );
}

/**
 * Reset authenticator app (docs/07-security.md §2): the Executive is told to confirm who is asking,
 * by phone or in person, before pressing the button.
 */
export function ResetAuthenticatorForm(props: {
  user: UserDto;
  onDone: (user: UserDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.resetDialog');
  return (
    <ConfirmForm
      {...props}
      action={resetTwoFactor}
      title={t('title', { name: props.user.displayName })}
      intro={t('intro')}
      more={t('effect')}
      submit={t('submit')}
      danger
    />
  );
}

export function LiftLockForm(props: {
  user: UserDto;
  onDone: (nothing: null) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('users.liftLockDialog');
  return (
    <ConfirmForm
      {...props}
      action={clearSignInLock}
      title={t('title', { name: props.user.displayName })}
      intro={t('intro')}
      submit={t('submit')}
    />
  );
}
