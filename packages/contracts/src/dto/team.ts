import { z } from 'zod';
import { UserStatusSchema } from '../auth/enums';
import { TeamDto } from '../commands/admin/teams';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';

/** A team to choose, and whether a team lead who has signed in is there to see its work. Strict. */
export const TeamOptionDto = TeamDto.extend({ hasLead: z.boolean() }).strict();
export type TeamOptionDto = z.infer<typeof TeamOptionDto>;

/**
 * What the invitation, Change roles and Team members need to know of teams: every team of the
 * request's companies, an archived one too so a past member's team keeps its name; the roles that
 * see only their own work without one; and the callers' roles, for which no target can be set
 * without one. Strict.
 */
export const TeamOptionsDto = z
  .object({
    teams: z.array(TeamOptionDto),
    rolesNeedingTeam: z.array(StaffRoleKeySchema),
    rolesNeedingTarget: z.array(StaffRoleKeySchema),
  })
  .strict();
export type TeamOptionsDto = z.infer<typeof TeamOptionsDto>;

/** A team as Admin › Teams lists it. Strict. */
export const TeamRowDto = TeamDto.extend({
  /** Who holds the Sales Team Lead role in it; one who never signed in leads nobody yet. */
  leads: z.array(z.object({ displayName: z.string(), invited: z.boolean() }).strict()),
  /** Everybody in it, suspended people included, as the archive counts them. */
  people: z.number().int().min(0),
  /**
   * The open leads on it of people who are not in it, which keep it from being archived; null for a
   * reader who does not see every lead of the company, never a smaller number.
   */
  leadsLeft: z.number().int().min(0).nullable(),
}).strict();
export type TeamRowDto = z.infer<typeof TeamRowDto>;

/**
 * What a person's missing team means: their role reaches colleagues only through a team, so they
 * see their own work alone; they are a caller, and a target is set only for a caller in a team; or
 * they log their own calls beside other work, as a Store Manager does, and need no team unless
 * their work is part of one.
 */
export const TeamGapSchema = z.enum(['sees_own_work', 'no_target', 'may_do_without']);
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

/** Admin › Teams: the teams, live ones first, and who works without one. Strict. */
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

/** Open leads left on a team by somebody who is not in it; nobody has them when `userId` is null. */
export const TeamLeadsLeftDto = z
  .object({
    userId: IdSchema.nullable(),
    displayName: z.string().nullable(),
    openLeads: z.number().int().min(1),
  })
  .strict();
export type TeamLeadsLeftDto = z.infer<typeof TeamLeadsLeftDto>;

/**
 * Who is in a team, and whose open leads are on it though they are not; null for a reader who does
 * not see every lead of the company. Strict.
 */
export const TeamPeopleDto = z
  .object({ people: z.array(TeamPersonDto), leadsLeft: z.array(TeamLeadsLeftDto).nullable() })
  .strict();
export type TeamPeopleDto = z.infer<typeof TeamPeopleDto>;

export const CountOpenLeadsInput = z.object({ userId: IdSchema }).strict();
export type CountOpenLeadsInput = z.infer<typeof CountOpenLeadsInput>;

/** How many open leads a person has in a company, which go along when their team changes. Strict. */
export const OpenLeadsDto = z
  .object({ entityId: EntityIdSchema, openLeads: z.number().int().min(0) })
  .strict();
export type OpenLeadsDto = z.infer<typeof OpenLeadsDto>;
