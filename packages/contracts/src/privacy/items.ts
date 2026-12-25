import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * The records of a customer several people share that nothing shows to be the asker's or another
 * person's (docs/runs/phase7/fu-erase-own.md, point 4). An erasure never guesses: whoever handles
 * the request sees each, one line each, and chooses Erase or Keep before anything is erased.
 */

/** What such a record is; equal to `privacy_request_items_kind_check`. */
export const PRIVACY_ITEM_KINDS = [
  /** The customer's own name and GSTIN: when the name has the asker's in it, or it has a GSTIN. */
  'customer',
  'lead',
  /**
   * What was answered on an enquiry of somebody who stays, since the person asked on it too: the
   * consumer number, the bill and the sizings. The enquiry itself is never asked about there.
   */
  'answers',
  'site',
  'note',
  'task',
  /** A paper filed for the customer, with its file. */
  'document',
  /** A file uploaded for the customer and never filed. */
  'upload',
  /** A WhatsApp chat, with its messages and files. */
  'chat',
  /** A call's recording and transcript, and what the Caller Co-pilot wrote from it. */
  'call',
  /** The words of an enquiry passed to a colleague. */
  'enquiry_note',
] as const;
export const PrivacyItemKindSchema = z.enum(PRIVACY_ITEM_KINDS);
export type PrivacyItemKind = z.infer<typeof PrivacyItemKindSchema>;

/** The answer to one record; equal to `privacy_request_items_choice_check`. */
export const PRIVACY_ITEM_CHOICES = ['erase', 'keep'] as const;
export const PrivacyItemChoiceSchema = z.enum(PRIVACY_ITEM_CHOICES);
export type PrivacyItemChoice = z.infer<typeof PrivacyItemChoiceSchema>;

/**
 * What a case shows, but the choices, as one digest (`app.privacy_erasure_items()`); empty when it
 * shows nothing. No text a person types, so that the command may leave it unmasked.
 */
const PrivacyVersionSchema = z.string().regex(/^(?:[0-9a-f]{32})?$/);

/** The most records one choice is made about at once. */
export const PRIVACY_ITEMS_AT_ONCE = 500;

/**
 * `privacy.request.item.choose`: a record of an erasure request in hand, or several of one kind,
 * erased or kept.
 */
export const ChoosePrivacyItemInput = z
  .object({
    entityId: EntityIdSchema,
    requestId: IdSchema,
    kind: PrivacyItemKindSchema,
    recordIds: z.array(IdSchema).min(1).max(PRIVACY_ITEMS_AT_ONCE),
    choice: PrivacyItemChoiceSchema,
  })
  .strict();
export type ChoosePrivacyItemInput = z.input<typeof ChoosePrivacyItemInput>;

/** The most others who asked that one enquiry tells. */
export const PRIVACY_ASKED_SHOWN = 10;

/**
 * Somebody besides the person an enquiry names, as far as it is known: one of the customer's people
 * who `asked` on it, a name `given` that is nobody's of the customer, somebody `unknown`, or whom it
 * named `before` a person said who asked. With their number's ending and when.
 */
export const PrivacyAskedSchema = z
  .object({
    how: z.enum(['asked', 'given', 'unknown', 'before']),
    name: z.string().nullable(),
    phoneLast4: z.string().nullable(),
    at: z.iso.datetime(),
  })
  .strict();
export type PrivacyAsked = z.infer<typeof PrivacyAskedSchema>;

/** What the choice answers: how many records of the request still have none. */
export const PrivacyItemChosenDto = z
  .object({
    requestId: IdSchema,
    kind: PrivacyItemKindSchema,
    recordIds: z.array(IdSchema),
    choice: PrivacyItemChoiceSchema,
    left: z.number().int().min(0),
  })
  .strict();
export type PrivacyItemChosenDto = z.infer<typeof PrivacyItemChosenDto>;

/** The most records shown of those that go without being asked about. */
export const PRIVACY_THEIRS_SHOWN = 200;

/**
 * `privacy.request.items`: the records of one erasure request in hand to choose about, and with
 * `theirs` those that go without being asked about too.
 */
export const ListPrivacyItemsInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema, theirs: z.boolean().optional() })
  .strict();
export type ListPrivacyItemsInput = z.input<typeof ListPrivacyItemsInput>;

/**
 * Why a record may not be opened by the person who handles the request:
 *   `elsewhere`  it is of a company they do not work in, so someone who does chooses;
 *   `uploader`   a file never filed is its uploader's alone to see, whoever handles the request;
 *   `joined`     a customer joined into one they may open has no company left of its own.
 * About the last two no one else could choose either, so they do, with what is told of them.
 */
export const PRIVACY_ITEM_CLOSED = ['elsewhere', 'uploader', 'joined'] as const;
export const PrivacyItemClosedSchema = z.enum(PRIVACY_ITEM_CLOSED);
export type PrivacyItemClosed = z.infer<typeof PrivacyItemClosedSchema>;

/** An order under way, with its company when the viewer may open it. */
export const PrivacyOpenOrderSchema = z
  .object({ id: IdSchema, no: z.string(), entityId: EntityIdSchema.nullable() })
  .strict();
export type PrivacyOpenOrder = z.infer<typeof PrivacyOpenOrderSchema>;

/**
 * One record to choose about. What it says is read under the viewer's own row security: with
 * `closed` they may not open it, so only its kind, company and day are told.
 */
export const PrivacyItemDto = z
  .object({
    kind: PrivacyItemKindSchema,
    recordId: IdSchema,
    /** The company it is of; null for a customer or a site, which the companies share. */
    entityId: EntityIdSchema.nullable(),
    at: z.iso.datetime({ offset: true }),
    /** Null when the viewer may open it. */
    closed: PrivacyItemClosedSchema.nullable(),
    /** Who uploaded a file only they can see, to ask them. */
    uploadedBy: z.string().nullable(),
    /** Its own words: a note, a task's title, an address, a file's name, the last message. */
    text: z.string().nullable(),
    /** What kind of paper, call or enquiry it is, or that a customer has a GSTIN, as a code. */
    detail: z.string().nullable(),
    /** The customer it is on, or is joined into, to open it there. */
    customer: z.object({ id: IdSchema, name: z.string() }).strict().nullable(),
    /** Who works an enquiry, for one the viewer may open. */
    owner: z.string().nullable(),
    /** The asker's name or number stands in its words: a sign, never a proof. */
    namesAsker: z.boolean(),
    /** Of an enquiry, or the answers on one, that the viewer may open: whom it names, and who has asked on it besides. */
    enquiry: z
      .object({
        /** It names the person the case is about. */
        theirs: z.boolean(),
        /** Whom it names; null for nobody, or a person the viewer may not read. */
        names: z.string().nullable(),
        /** Who else asked on it, or was named on it before, the earliest first. */
        asked: z.array(PrivacyAskedSchema),
      })
      .strict()
      .nullable(),
    /** What was answered on somebody else's enquiry since the person asked on it. */
    answers: z
      .object({
        consumerNo: z.string().nullable(),
        monthlyBill: z.string().nullable(),
        sizings: z.number().int().min(0),
      })
      .strict()
      .nullable(),
    /** An enquiry that, when it is kept, is archived: nobody is left to call about it. */
    archives: z.boolean(),
    /** The order under way it waits for when it is erased: a customer's name stays until then. */
    order: PrivacyOpenOrderSchema.nullable(),
    choice: PrivacyItemChoiceSchema.nullable(),
  })
  .strict();
export type PrivacyItemDto = z.infer<typeof PrivacyItemDto>;

/** How many records of one kind go without being asked about, since they are shown to be theirs. */
export const PrivacyOwnCountSchema = z
  .object({ kind: PrivacyItemKindSchema, count: z.number().int().min(1) })
  .strict();
export type PrivacyOwnCount = z.infer<typeof PrivacyOwnCountSchema>;

/** Everything an erasure case shows before its last question. */
export const PrivacyItemsDto = z
  .object({
    items: z.array(PrivacyItemDto),
    own: z.array(PrivacyOwnCountSchema),
    /** Those records themselves, the first `PRIVACY_THEIRS_SHOWN`; null when not asked for. */
    theirs: z.array(PrivacyItemDto).nullable(),
    /** How many records of the person the erasure takes: more than one when typed in again. */
    people: z.number().int().min(0),
    /** The other people of their customers, by name, as the viewer may read them. */
    others: z.array(z.string()),
    /** Their orders under way, which hold back what they need of the person's. */
    orders: z.array(PrivacyOpenOrderSchema),
    /** All of the above but the choices, in one word, for `ErasePrivacyRequestInput.seen`. */
    version: PrivacyVersionSchema,
  })
  .strict();
export type PrivacyItemsDto = z.infer<typeof PrivacyItemsDto>;

/**
 * What the last question before an erasure showed: the page's version and each choice on it. The
 * command compares it with what the erasure goes by, under its locks, and refuses when anything
 * has changed since (`privacy_erasure_changed`).
 */
export const PrivacySeenSchema = z
  .object({
    version: PrivacyVersionSchema,
    choices: z
      .array(
        z
          .object({
            kind: PrivacyItemKindSchema,
            recordId: IdSchema,
            choice: PrivacyItemChoiceSchema,
          })
          .strict(),
      )
      .max(20_000),
  })
  .strict();
export type PrivacySeen = z.infer<typeof PrivacySeenSchema>;

/** `privacy.request.left_out`: what an access case's copy leaves out because others asked on it. */
export const PrivacyLeftOutInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema })
  .strict();
export type PrivacyLeftOutInput = z.input<typeof PrivacyLeftOutInput>;
export const PrivacyLeftOutDto = z.object({ items: z.array(PrivacyItemDto) }).strict();
export type PrivacyLeftOutDto = z.infer<typeof PrivacyLeftOutDto>;
