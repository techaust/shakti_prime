import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../../ids';

/** A team's name: a short label, one of a kind among its company's live teams whatever its case. */
export const TeamNameSchema = z.string().trim().min(1).max(60);

/** `admin.team.create`: a team of one company; none is made for the whole group. */
export const CreateTeamInput = z
  .object({ entityId: EntityIdSchema, name: TeamNameSchema })
  .strict();
export type CreateTeamInput = z.infer<typeof CreateTeamInput>;

/** `admin.team.rename`: the new name shows everywhere at once, past targets included. */
export const RenameTeamInput = z.object({ teamId: IdSchema, name: TeamNameSchema }).strict();
export type RenameTeamInput = z.infer<typeof RenameTeamInput>;

/** `admin.team.archive`: a team with nobody in it goes off every list to choose from. */
export const ArchiveTeamInput = z.object({ teamId: IdSchema }).strict();
export type ArchiveTeamInput = z.infer<typeof ArchiveTeamInput>;

/** A team as the team commands answer it. Strict. */
export const TeamDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    archivedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type TeamDto = z.infer<typeof TeamDto>;
