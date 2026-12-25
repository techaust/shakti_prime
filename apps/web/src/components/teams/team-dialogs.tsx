'use client';

import type { TeamDto, TeamRowDto } from '@shakti/contracts';
import { Field, Input, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { archiveTeam, createTeam, renameTeam } from '../../actions/teams';
import type { PageCompany } from '../../screens/company-page';
import { useFailureSentence } from '../companies/failure-sentence';
import { FormDialog } from '../companies/form-dialog';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, type CommandFailure } from '../screens/use-command';

/** The longest name a team takes (`TeamNameSchema`). */
const NAME_MAX = 60;

/** The refusals that are about the name, shown under it rather than under the form. */
const NAME_REASONS: readonly string[] = ['team_name_taken'];

/** A taken name is the name field's failure, though the command answers it as a conflict. */
function aboutName(failure: CommandFailure | undefined): CommandFailure | undefined {
  return failure !== undefined && NAME_REASONS.includes(failure.error)
    ? { ...failure, field: 'name' }
    : failure;
}

interface DialogProps {
  returnFocusTo: ReturnFocusTo;
  onDone: (team: TeamDto) => void;
  onClose: () => void;
}

/** Add a team to the company the page shows. */
export function NewTeamDialog({
  company,
  onDone,
  ...dialog
}: DialogProps & { company: PageCompany }) {
  const t = useTranslations('teams.addDialog');
  const { run, pending, failure } = useCommand(createTeam);
  const { fieldError, formFailure } = useFieldFailure(aboutName(failure), ['entityId', 'name']);
  const [needsName, setNeedsName] = useState(false);
  return (
    <FormDialog
      {...dialog}
      title={t('title')}
      intro={t('introCompany', { company: company.name })}
      submitLabel={t('submit')}
      pending={pending}
      failure={formFailure}
      onSubmit={(data) => {
        const name = formText(data, 'name');
        setNeedsName(name === '');
        if (name !== '') run({ entityId: company.id, name }, onDone);
      }}
    >
      <Field
        id="team-name"
        label={t('name')}
        helper={t('nameHelper')}
        error={needsName ? t('needsName') : fieldError('name')}
      >
        <Input name="name" required maxLength={NAME_MAX} autoComplete="off" />
      </Field>
    </FormDialog>
  );
}

/** Rename: the new name shows everywhere at once, past targets included. */
export function RenameTeamDialog({ team, onDone, ...dialog }: DialogProps & { team: TeamDto }) {
  const t = useTranslations('teams.renameDialog');
  const add = useTranslations('teams.addDialog');
  const { run, pending, failure } = useCommand(renameTeam);
  const { fieldError, formFailure } = useFieldFailure(aboutName(failure), ['name']);
  const [needsName, setNeedsName] = useState(false);
  return (
    <FormDialog
      {...dialog}
      title={t('title', { name: team.name })}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending}
      failure={formFailure}
      onSubmit={(data) => {
        const name = formText(data, 'name');
        setNeedsName(name === '');
        if (name !== '') run({ teamId: team.id, name }, onDone);
      }}
    >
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
    </FormDialog>
  );
}

/** What the archive says is still on the team, with its number, by the refusal. */
const IN_THE_WAY: Readonly<Record<string, 'peopleInTeam' | 'leadsOnTeam' | 'workOnTeam'>> = {
  team_has_people: 'peopleInTeam',
  team_has_leads: 'leadsOnTeam',
  team_has_work: 'workOnTeam',
};

/**
 * Archive: no undo. The question says at once how many are still in the team, and the command
 * refuses it while people, open leads or open work are on it, with the number as the server
 * counted them, whatever the list showed.
 */
export function ArchiveTeamQuestion({
  team,
  returnFocusTo,
  onDone,
  onClose,
}: DialogProps & { team: TeamRowDto }) {
  const t = useTranslations('teams.archiveDialog');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(archiveTeam);
  const refusal = useFailureSentence(failure);
  const inTheWay = failure === undefined ? undefined : IN_THE_WAY[failure.error];
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('title', { name: team.name })}
      detail={
        team.people === 0
          ? t('intro')
          : `${t('intro')} ${t('peopleInTeam', { count: team.people })}`
      }
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      serious
      pending={pending}
      error={
        failure?.count === undefined || inTheWay === undefined
          ? refusal
          : t(inTheWay, { count: failure.count })
      }
      onConfirm={() => {
        run({ teamId: team.id }, onDone);
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
