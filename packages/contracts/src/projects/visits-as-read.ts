import { z } from 'zod';
import { IdSchema } from '../ids';

/** The most visits a question names; the rest are counted with those its reader may not read. */
export const VISITS_IN_THE_WAY_MAX = 50;

/** What such a question showed, sent back with its answer; not sent, it showed no visit. */
export const VisitsAsRead = z.object({
  visits: z
    .array(z.object({ id: IdSchema, startsAt: z.iso.datetime() }))
    .max(VISITS_IN_THE_WAY_MAX),
  others: z.number().int().min(0),
});
export type VisitsAsRead = z.infer<typeof VisitsAsRead>;
