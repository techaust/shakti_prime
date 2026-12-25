'use client';

import type { TeamDto } from '@shakti/contracts';
import {
  Button,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { archiveTeam, createTeam, renameTeam } from '../../actions/teams';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, type CommandFailure } from '../screens/use-command';

/** The longest name a team takes (`TeamNameSchema`). */
const NAME_MAX = 60;

/** The refusals that are about the name, shown under it rather than under the form. */
const NAME_REASONS: readonly string[] = ['team_name_taken'];

function Footer({
  onCancel,
  pending,
  danger = false,
  children,
}: {
  onCancel: () => void;
  pending: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <DialogFooter>
      <Button variant="secondary" onClick={onCancel}>
        {common('cancel')}
      </Button>
      <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
        {children}
      </Button>
    </DialogFooter>
  );
}

/** A taken name is the name field's failure, though the command answers it as a conflict. */
function aboutName(failure: CommandFailure | undefined): CommandFailure | undefined {
  return failure !== undefined && NAME_REASONS.includes(failure.error)
    ? { ...failure, field: 'name' }
    : failure;
}

/** Add a team: its company, asked for when more than one is being viewed, and its name. */
export function NewTeamForm({
  companies,
  companyId,
  onDone,
  onCancel,
}: {
  companies: readonly { id: number; name: string }[];
  /** The company the button that opened it is about; it can still be changed. */
  companyId?: number | undefined;
  onDone: (team: TeamDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('teams.addDialog');
  const { run, pending, failure } = useCommand(createTeam);
  const { fieldError, formFailure } = useFieldFailure(aboutName(failure), ['entityId', 'name']);
  const only = companies.length === 1 ? companies[0] : undefined;
  const [missing, setMissing] = useState<{ company: boolean; name: boolean }>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const entityId = only?.id ?? Number(formText(data, 'entityId'));
    const needs = { company: entityId === 0, name: name === '' };
    setMissing(needs);
    if (needs.company || needs.name) return;
    run({ entityId, name }, onDone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>
          {only === undefined ? t('intro') : t('introCompany', { company: only.name })}
        </DialogDescription>
      </DialogHeader>
      {only === undefined ? (
        <Field
          id="team-company"
          label={t('company')}
          error={missing?.company === true ? t('needsCompany') : fieldError('entityId')}
        >
          <Select name="entityId" required defaultValue={companyId ?? ''}>
            <option value="">{t('chooseCompany')}</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field
        id="team-name"
        label={t('name')}
        helper={t('nameHelper')}
        error={missing?.name === true ? t('needsName') : fieldError('name')}
      >
        <Input name="name" required maxLength={NAME_MAX} autoComplete="off" />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

/** Rename: the new name shows everywhere at once, past targets included. */
export function RenameTeamForm({
  team,
  onDone,
  onCancel,
}: {
  team: TeamDto;
  onDone: (team: TeamDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('teams.renameDialog');
  const add = useTranslations('teams.addDialog');
  const { run, pending, failure } = useCommand(renameTeam);
  const { fieldError, formFailure } = useFieldFailure(aboutName(failure), ['name']);
  const [needsName, setNeedsName] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const name = formText(new FormData(e.currentTarget), 'name');
    setNeedsName(name === '');
    if (name === '') return;
    run({ teamId: team.id, name }, onDone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: team.name })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <Field
        id="team-new-name"
        label={add('name')}
        error={needsName ? add('needsName') : fieldError('name')}
      >
        <Input
          name="name"
          required
          maxLength={NAME_MAX}
          defaultValue={team.name}
          autoComplete="off"
        />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

/** What the archive says is still on the team, with its number, by the refusal. */
const IN_THE_WAY: Readonly<Record<string, 'peopleInTeam' | 'leadsOnTeam' | 'workOnTeam'>> = {
  team_has_people: 'peopleInTeam',
  team_has_leads: 'leadsOnTeam',
  team_has_work: 'workOnTeam',
};

/**
 * Archive: no undo. The command refuses it while people, open leads or open work are on the team,
 * and the refusal says how many as the server counted them, whatever the list showed.
 */
export function ArchiveTeamForm({
  team,
  onDone,
  onCancel,
}: {
  team: TeamDto;
  onDone: (team: TeamDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('teams.archiveDialog');
  const { run, pending, failure } = useCommand(archiveTeam);
  const inTheWay = failure === undefined ? undefined : IN_THE_WAY[failure.error];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) run({ teamId: team.id }, onDone);
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>{t('title', { name: team.name })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      {failure?.count === undefined || inTheWay === undefined ? (
        <FailureMessage failure={failure} />
      ) : (
        <p key={failure.attempt} role="alert" className="text-danger text-body">
          {t(inTheWay, { count: failure.count })}
        </p>
      )}
      <Footer onCancel={onCancel} pending={pending} danger>
        {t('submit')}
      </Footer>
    </form>
  );
}
