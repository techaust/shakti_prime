import { z } from 'zod';
import { IdSchema } from '../ids';

// What HR's settings pages show beside their lists (docs/03-roadmap-appendix/phase5.md §5): the
// lists themselves are in `./screens`.

/**
 * How many people on the staff of the request's companies work each shift. Every shift the request
 * reads is named, archived or not, so a shift nobody works says 0 and one that is not named was
 * not counted.
 */
export const ShiftPeopleDto = z
  .object({
    shifts: z.array(z.object({ shiftId: IdSchema, people: z.number().int().min(0) }).strict()),
    /** People on the staff with no shift set, as Staff counts them under what is missing. */
    withoutShift: z.number().int().min(0),
  })
  .strict();
export type ShiftPeopleDto = z.infer<typeof ShiftPeopleDto>;
