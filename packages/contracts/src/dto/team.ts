import { z } from 'zod';
import { UserStatusSchema } from '../auth/enums';
import { TeamDto } from '../commands/admin/teams';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';

/**
 * What the invitation, Change roles and Team members need to know of teams: every team of the
 * request's companies, an archived one too so a past member's team keeps its name, and the roles
 * that are of little use without one. Strict.
 */
export const TeamOptionsDto = z
  .object({ teams: z.array(TeamDto), rolesNeedingTeam: z.array(StaffRoleKeySchema) })
  .strict();
export type TeamOptionsDto = z.infer<typeof TeamOptionsDto>;

/** A team as Admin › Teams lists it. Strict. */
export const TeamRowDto = TeamDto.extend({
  /** Who leads it: whoever holds the Sales Team Lead role in it and can sign in. */
  leads: z.array(z.string()),
  /** Everybody in it, suspended people included, as the archive counts them. */
  people: z.number().int().min(0),
}).strict();
export type TeamRowDto = z.infer<typeof TeamRowDto>;

/**
 * Why a person's missing team matters: their role reaches colleagues only through a team, so they
 * see their own work alone; or they take calls, and a target is set only for a caller in a team.
 */
export const TeamGapSchema = z.enum(['sees_own_work', 'no_target']);
export type TeamGap = z.infer<typeof TeamGapSchema>;

export const PersonWithoutTeamDto = z
  .object({
    userId: IdSchema,
    displayName: z.string(),
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    gap: TeamGapSchema,
  })
  .strict();
export type PersonWithoutTeamDto = z.infer<typeof PersonWithoutTeamDto>;

/** Admin › Teams: the teams, live ones first, and who should be in one and is not. Strict. */
export const TeamsScreenDto = z
  .object({ teams: z.array(TeamRowDto), withoutTeam: z.array(PersonWithoutTeamDto) })
  .strict();
export type TeamsScreenDto = z.infer<typeof TeamsScreenDto>;

export const ListTeamPeopleInput = z.object({ teamId: IdSchema }).strict();
export type ListTeamPeopleInput = z.infer<typeof ListTeamPeopleInput>;

/** A person in a team, by the role they hold in its company. Strict. */
export const TeamPersonDto = z
  .object({
    userId: IdSchema,
    displayName: z.string(),
    roleKey: StaffRoleKeySchema,
    status: UserStatusSchema,
  })
  .strict();
export type TeamPersonDto = z.infer<typeof TeamPersonDto>;

export const CountOpenLeadsInput = z.object({ userId: IdSchema }).strict();
export type CountOpenLeadsInput = z.infer<typeof CountOpenLeadsInput>;

/** How many open leads a person has in a company, which go along when their team changes. Strict. */
export const OpenLeadsDto = z
  .object({ entityId: EntityIdSchema, openLeads: z.number().int().min(0) })
  .strict();
export type OpenLeadsDto = z.infer<typeof OpenLeadsDto>;
