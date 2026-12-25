'use server';

// Admin › Teams, and the choice of team in the invitation and Change roles (docs/06-api.md §4).

import {
  ArchiveTeamInput,
  CreateTeamInput,
  RenameTeamInput,
  type OpenLeadsDto,
  type TeamDto,
  type TeamOptionsDto,
  type TeamPeopleDto,
  type TeamsScreenDto,
} from '@shakti/contracts';
import {
  archiveTeam as archiveTeamCommand,
  countOpenLeads as countOpenLeadsQuery,
  createTeam as createTeamCommand,
  executeCommand,
  executeQuery,
  listTeamOptions as listTeamOptionsQuery,
  listTeamPeople as listTeamPeopleQuery,
  renameTeam as renameTeamCommand,
  teamsScreen as teamsScreenQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

export async function createTeam(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TeamDto>> {
  return toResult('createTeam', async () => {
    const principal = await signedIn();
    const input = parseInput(CreateTeamInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      createTeamCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

export async function renameTeam(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TeamDto>> {
  return toResult('renameTeam', async () => {
    const principal = await signedIn();
    const input = parseInput(RenameTeamInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      renameTeamCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Refused while people, open leads or open work are on the team; the answer says how many. */
export async function archiveTeam(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TeamDto>> {
  return toResult('archiveTeam', async () => {
    const principal = await signedIn();
    const input = parseInput(ArchiveTeamInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      archiveTeamCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Admin › Teams: the teams, and who should be in one and is not. */
export async function loadTeams(): Promise<ActionResult<TeamsScreenDto>> {
  return toResult('loadTeams', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => teamsScreenQuery(context), {
      name: 'loadTeams',
    });
  });
}

/** The teams to choose from, and the roles that need one. */
export async function listTeamOptions(): Promise<ActionResult<TeamOptionsDto>> {
  return toResult('listTeamOptions', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => listTeamOptionsQuery(context), {
      name: 'listTeamOptions',
    });
  });
}

/** The people in one team, and whose open leads are left on it. */
export async function listTeamPeople(rawInput: unknown): Promise<ActionResult<TeamPeopleDto>> {
  return toResult('listTeamPeople', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listTeamPeopleQuery(context, rawInput),
      { name: 'listTeamPeople' },
    );
  });
}

/**
 * How many open leads a person has in each company, for the change of their team; null for a reader
 * who does not see every lead.
 */
export async function countOpenLeads(
  rawInput: unknown,
): Promise<ActionResult<OpenLeadsDto[] | null>> {
  return toResult('countOpenLeads', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => countOpenLeadsQuery(context, rawInput),
      { name: 'countOpenLeads' },
    );
  });
}
