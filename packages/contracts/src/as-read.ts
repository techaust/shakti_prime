import { z } from 'zod';

/**
 * What a person read is what happens (`assertAsRead()` in `packages/domain/src/command/as-read.ts`):
 * a press sends the facts its page showed, and the command refuses when they are no longer so.
 */

/** The time a record was last changed, as the page that saves it read it. */
export const ExpectedUpdatedAtSchema = z.iso.datetime();

/** A fact's name as the contract writes it (`creditLimit`), never a sentence or a value. */
const FactName = z.string().regex(/^[a-z][a-zA-Z0-9]{0,40}$/);

/** Who changed a record: a person by name, the reader on another page, or nobody to ask. */
export const AsReadBy = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('person'), name: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('self') }).strict(),
  z.object({ kind: z.literal('assistant') }).strict(),
  z.object({ kind: z.literal('system') }).strict(),
]);
export type AsReadBy = z.infer<typeof AsReadBy>;

/**
 * `details.asRead` of the `conflict` a press is refused with when its page is no longer true. It
 * holds only facts of the page's own DTO, so nobody is told of one they may not read.
 */
export const AsReadChange = z
  .object({
    /** The facts that are not as they were read, in the page's order. */
    changed: z.array(FactName).min(1),
    /** Null where the page shows no names, or nobody is recorded. */
    by: AsReadBy.nullable(),
    at: z.iso.datetime().nullable(),
    /** Every fact the press sent, as it is now: the page shows it, and sends it the next time. */
    now: z.record(FactName, z.json()),
  })
  .strict()
  .refine((c) => c.changed.every((name) => name in c.now), {
    error: 'a changed fact is given as it is now',
    path: ['now'],
  });
export type AsReadChange = z.infer<typeof AsReadChange>;
