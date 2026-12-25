'use client';

import type { EntityRoleDto, OpenLeadsDto, TeamOptionsDto } from '@shakti/contracts';
import { Button, Field, Select } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { Fragment, type ReactNode } from 'react';
import type { RoleNameKey } from '../../i18n/types';
import {
  teamNote,
  type RoleChoice,
  type RoleChoices,
  type RoleNeed,
  type TeamNote,
  type TeamSight,
} from '../../screens/user-roles';

/**
 * A role and a team per company for the invite and roles forms: for each company being viewed, a
 * select of the fixed staff roles (docs/07-security.md §3.1) with No access first, and, once there
 * is a role, one of that company's teams with No team first. The line under the team says what the
 * change does before it is saved, and whether the role is of little use without a team.
 */
export function RolesField({
  idPrefix,
  companies,
  roleKeys,
  teamOptions,
  current = [],
  openLeads,
  onMoveLeads,
  choices,
  onChange,
  error,
  errorRow,
}: {
  idPrefix: string;
  companies: readonly { id: number; name: string }[];
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
  /** The roles the person has now; none for an invitation. */
  current?: readonly EntityRoleDto[];
  /**
   * The person's open leads by company; undefined while they are being counted, null for whoever
   * does not see every lead.
   */
  openLeads?: readonly OpenLeadsDto[] | null | undefined;
  /** Opens Move all leads for one company, before the access there is taken away. */
  onMoveLeads?: (entityId: number) => void;
  choices: RoleChoices;
  onChange: (next: RoleChoices) => void;
  error?: ReactNode;
  /** Which of the chosen roles the error is about, in the order they are sent; the whole set else. */
  errorRow?: number | undefined;
}) {
  const t = useTranslations('users.rolesField');
  const roles = useTranslations('roles');
  const chosen = companies.filter((c) => (choices[c.id]?.roleKey ?? '') !== '');
  const errorCompany = errorRow === undefined ? undefined : chosen[errorRow]?.id;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-text-muted mb-1 text-body font-medium">{t('legend')}</legend>
      <p className="text-text-subtle text-caption">{t('helper')}</p>
      {companies.map((c, index) => {
        const choice: RoleChoice = choices[c.id] ?? { roleKey: '', teamId: '' };
        const change = (part: Partial<RoleChoice>) => {
          onChange({ ...choices, [c.id]: { ...choice, ...part } });
        };
        const teams = teamOptions.teams.filter(
          (team) =>
            team.entityId === c.id && (team.archivedAt === null || team.id === choice.teamId),
        );
        return (
          <Fragment key={c.id}>
            <Field
              id={`${idPrefix}-${String(c.id)}`}
              label={c.name}
              // The one message about the whole set sits under the first company.
              error={index === 0 && errorCompany === undefined ? error : undefined}
            >
              <Select
                value={choice.roleKey}
                onChange={(e) => {
                  change({ roleKey: e.currentTarget.value });
                }}
              >
                <option value="">{t('none')}</option>
                {roleKeys.map((key) => (
                  <option key={key} value={key}>
                    {roles(key as RoleNameKey)}
                  </option>
                ))}
              </Select>
            </Field>
            {choice.roleKey !== '' ? null : (
              <LeadsStaying
                count={
                  // Not known to whoever does not see every lead: they are told so where the person
                  // works now, and nothing where they never did.
                  openLeads === null && current.some((r) => r.entityId === c.id)
                    ? null
                    : (openLeads?.find((x) => x.entityId === c.id)?.openLeads ?? 0)
                }
                onMove={
                  onMoveLeads === undefined
                    ? undefined
                    : () => {
                        onMoveLeads(c.id);
                      }
                }
                company={c.name}
              />
            )}
            {choice.roleKey === '' ? null : (
              <Field
                id={`${idPrefix}-team-${String(c.id)}`}
                label={t('team', { company: c.name })}
                error={errorCompany === c.id ? error : undefined}
                helper={
                  // Read out when it changes: the choice above it decides what it says.
                  <span aria-live="polite">
                    <TeamNoteText
                      note={teamNote(
                        choice,
                        c.id,
                        current,
                        teamOptions,
                        openLeads
                          ? (openLeads.find((x) => x.entityId === c.id)?.openLeads ?? 0)
                          : undefined,
                      )}
                      noTeams={teams.length === 0}
                    />
                    {/* Somebody who had left the company may still own leads there. */}
                    {openLeads === null && !current.some((r) => r.entityId === c.id)
                      ? ` ${t('note.leadsNotSeen')}`
                      : null}
                  </span>
                }
              >
                <Select
                  value={choice.teamId}
                  onChange={(e) => {
                    change({ teamId: e.currentTarget.value });
                  }}
                >
                  <option value="">{t('noTeam')}</option>
                  {teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </Fragment>
        );
      })}
    </fieldset>
  );
}

/**
 * Under No access: the open leads the person has there stay with them, and the way to move them; or
 * that nobody can say, when the count is not known.
 */
function LeadsStaying({
  count,
  company,
  onMove,
}: {
  count: number | null;
  company: string;
  onMove: (() => void) | undefined;
}) {
  const t = useTranslations('users.rolesField');
  return (
    // Read out when it comes: the choice above it brings it.
    <div aria-live="polite" className="contents">
      {count === 0 ? null : count === null ? (
        <p className="text-text-muted">{t('leavesLeadsNotSeen')}</p>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-warning">{t('leavesLeads', { count })}</p>
          {onMove === undefined ? null : (
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('moveLeadsAt', { company })}
              onClick={onMove}
            >
              {t('moveLeads')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The sentence under a team, and where teams are made when the company has none. */
function TeamNoteText({ note, noTeams }: { note: TeamNote; noTeams: boolean }) {
  const t = useTranslations('users.rolesField.note');
  switch (note.kind) {
    case 'joins':
    case 'moves':
      return (
        <>
          <MovedWork kind={note.kind} openLeads={note.openLeads} /> {t(SEEN[note.sight])}
        </>
      );
    case 'leaves':
      return (
        <>
          <MovedWork kind={note.kind} openLeads={note.openLeads} />
          {note.need === undefined ? null : ` ${t(NEEDS[note.need])}`}
        </>
      );
    case 'no_team': {
      if (note.need === undefined) return noTeams ? t('noTeams') : t('noTeam');
      return noTeams ? `${t(NEEDS[note.need])} ${t('noTeams')}` : t(NEEDS[note.need]);
    }
    case 'in_team':
      return t(SEES[note.sight]);
  }
}

/** Who will see the work that goes along. */
const SEEN = {
  reaches: 'reachesTeam',
  led: 'leadSees',
  no_lead: 'nobodyLeads',
} as const satisfies Record<TeamSight, string>;

/** What being in the team means. */
const SEES = {
  reaches: 'reachesTeam',
  led: 'inTeam',
  no_lead: 'noLead',
} as const satisfies Record<TeamSight, string>;

/** What the role loses without a team. */
const NEEDS = {
  team: 'needsTeam',
  target: 'needsTarget',
} as const satisfies Record<NonNullable<RoleNeed>, string>;

/** What goes along with a change of team, with the number of open leads once it is known. */
function MovedWork({
  kind,
  openLeads,
}: {
  kind: 'joins' | 'moves' | 'leaves';
  openLeads: number | undefined;
}) {
  const t = useTranslations('users.rolesField.note');
  return openLeads === undefined ? t(`uncounted.${kind}`) : t(kind, { count: openLeads });
}
