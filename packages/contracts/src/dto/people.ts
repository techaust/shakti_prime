import { z } from 'zod';
import { LeftSignInDto, LeftSignInsDto, NightClosedDto } from '../hr/leaving';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';
import { TeamGapSchema } from './team';
import { UserDto } from './user';

/**
 * The views of Admin › People. `needs_you` lists whoever has a `PersonNeed`, under the people that
 * `UserCountsDto` names: who left and can still sign in, and whose sign-in the night closed. `left`
 * holds whoever's sign-in is closed because they left (`UserDto.left`), and `suspended` everybody
 * else whose sign-in is closed, whoever a staff list has back included.
 */
export const PEOPLE_VIEWS = [
  'needs_you',
  'working',
  'invited',
  'suspended',
  'left',
  'all',
] as const;
export const PeopleViewSchema = z.enum(PEOPLE_VIEWS);
export type PeopleView = z.infer<typeof PeopleViewSchema>;

/**
 * What an administrator is asked to look at about one person: facts, never a judgement.
 * - `sign_in_refused`: a sign-in to their account was refused by the lock within the last hour,
 *   last at `at`, and they have not signed in or been let in again since. It does not say that
 *   they are locked out now, or everywhere.
 * - `leaves_open_leads`: still the owner of this many open leads where they no longer work: in the
 *   companies being viewed for somebody suspended or gone, and in those of them where somebody
 *   still at work has no role.
 * - `never_signed_in`: invited at `since`, and has not signed in yet.
 * - `needs_team`: at this company their role wants a team and they have none, for the reason Admin ›
 *   Teams lists them: they see only their own work, or no target can be set for them. Somebody who
 *   may do without a team needs none. One entry a company.
 * Of somebody who has left for good but can still sign in, only `leaves_open_leads` is asked: they
 * need no team and no way in, and what they do need stands in `leftSignIns`.
 */
export const PersonNeedSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sign_in_refused'), at: z.iso.datetime() }).strict(),
  z.object({ kind: z.literal('leaves_open_leads'), leads: z.number().int().min(1) }).strict(),
  z.object({ kind: z.literal('never_signed_in'), since: z.iso.datetime() }).strict(),
  z
    .object({
      kind: z.literal('needs_team'),
      entityId: EntityIdSchema,
      gap: TeamGapSchema.exclude(['may_do_without']),
    })
    .strict(),
]);
export type PersonNeed = z.infer<typeof PersonNeedSchema>;

/** A row of Admin › People. Strict. */
export const PersonRowDto = UserDto.extend({ needs: z.array(PersonNeedSchema) }).strict();
export type PersonRowDto = z.infer<typeof PersonRowDto>;

/** What narrows Admin › People, the same for its list and for the counts on its tabs. */
export const PeopleFilterShape = {
  /** Part of a name or of a work email. */
  q: z.string().trim().min(1).max(80).optional(),
  /** One company of the request: whoever has a role there. */
  entityId: EntityIdSchema.optional(),
  /** Whoever holds this role, in the company of `entityId` when it is given. */
  roleKey: StaffRoleKeySchema.optional(),
};

export const CountUsersInput = z.object(PeopleFilterShape).strict();
export type CountUsersInput = z.input<typeof CountUsersInput>;

/**
 * How many people each view of Admin › People holds, and whom its `needs_you` view names above its
 * list. Strict.
 */
export const UserCountsDto = z
  .object({
    /** Whoever has a need of the list or is named above it, each person once. */
    needsYou: z.number().int().min(0),
    /** Who left and can still sign in (`listLeftSignIns()`), of the people the filter leaves. */
    leftSignIns: LeftSignInsDto,
    /** Whose sign-in the night closed (`listNightClosed()`), of the people the filter leaves. */
    nightClosed: z.array(NightClosedDto),
    working: z.number().int().min(0),
    invited: z.number().int().min(0),
    suspended: z.number().int().min(0),
    left: z.number().int().min(0),
    all: z.number().int().min(0),
  })
  .strict();
export type UserCountsDto = z.infer<typeof UserCountsDto>;

export const ReadUserInput = z.object({ userId: IdSchema }).strict();
export type ReadUserInput = z.infer<typeof ReadUserInput>;

/** One person's own page in Admin › People. Strict. */
export const PersonDto = z
  .object({
    /** Their roles are those in the companies being viewed; `canChangeAccess` says if that is all. */
    user: UserDto,
    needs: z.array(PersonNeedSchema),
    /** As `listLeftSignIns()` names them, while they have left and can still sign in; else null. */
    leftSignIn: LeftSignInDto.nullable(),
    /**
     * Their open leads in each company being viewed, a company with none left out; null when the
     * reader does not see every lead of these companies, so that no smaller count is shown.
     */
    openLeads: z
      .array(z.object({ entityId: EntityIdSchema, leads: z.number().int().min(1) }).strict())
      .nullable(),
  })
  .strict();
export type PersonDto = z.infer<typeof PersonDto>;
