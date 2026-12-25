import { z } from 'zod';

/** The key a form sent its press with (docs/06-api.md §1). */
export const PressOutcomeInput = z.object({ key: z.string().min(1).max(64) }).strict();
export type PressOutcomeInput = z.infer<typeof PressOutcomeInput>;

/**
 * What became of a press whose answer never arrived, asked for by its own key: it was `saved`, with
 * the very answer that was lost; it is still `running`; or there is `none` of it, so nothing was
 * saved and the same press may be made again.
 */
export const PressOutcomeDto = z.discriminatedUnion('state', [
  z.object({ state: z.literal('saved'), answer: z.json() }).strict(),
  z.object({ state: z.literal('running') }).strict(),
  z.object({ state: z.literal('none') }).strict(),
]);
export type PressOutcomeDto = z.infer<typeof PressOutcomeDto>;
