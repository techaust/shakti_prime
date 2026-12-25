// The names of what acts by itself, as the Activity log shows them. Read on the server.

import {
  AGENT_PRINCIPAL_IDS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRoleKey,
  type AuditPeopleDto,
} from '@shakti/contracts';
import { AGENT_ROLES } from '../screens/contract-values';

/**
 * Each assistant and the system itself by the id its acts are recorded under. Their records keep
 * the names they were made with, which no other page uses.
 */
export function programNames(
  assistant: (agent: AgentRoleKey) => string,
  system: string,
): Record<string, string> {
  return Object.fromEntries([
    ...AGENT_ROLES.map((agent) => [AGENT_PRINCIPAL_IDS[agent], assistant(agent)] as const),
    [SYSTEM_WORKERS_PRINCIPAL_ID, system] as const,
  ]);
}

/** Who acted, for the person filter: the programs by the names above, all in order of name. */
export function peopleNamed(
  people: AuditPeopleDto,
  programs: Record<string, string>,
): AuditPeopleDto {
  return people
    .map((p) => ({ ...p, name: programs[p.id] ?? p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-IN'));
}
