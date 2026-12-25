import { z } from 'zod';

/**
 * One thing of a setting that is not as it was on the page a person saved from. `name` is what
 * people named it ("Site survey"); a thing with no name of its own is a `field`, a code the page
 * has words for (`mandatory`, a score's `age_days`). `order` names nothing: only the places differ.
 */
export const ChangedThing = z
  .object({
    how: z.enum(['added', 'removed', 'changed', 'order']),
    name: z.string().optional(),
    field: z.string().optional(),
  })
  .strict();
export type ChangedThing = z.infer<typeof ChangedThing>;

/**
 * Who changed a setting while somebody had it open, and what: `details.changed` of the `conflict`
 * a save is refused with, so that it never puts back what another person had just changed. The page
 * says it in words and keeps what was typed.
 */
export const ChangedMeanwhile = z
  .object({
    /** The other people's names; none where no person is recorded or the reader may not see them. */
    by: z.array(z.string()),
    /** The person who saves changed it too, on another page or another device. */
    self: z.boolean(),
    /** Empty where only the fact of a change is known. */
    things: z.array(ChangedThing),
  })
  .strict();
export type ChangedMeanwhile = z.infer<typeof ChangedMeanwhile>;
