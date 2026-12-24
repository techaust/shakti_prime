import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * The records of a customer several people share that nothing shows to be the asker's or another
 * person's (docs/runs/phase7/fu-erase-own.md, point 4). An erasure never guesses: whoever handles
 * the request sees each, one line each, and chooses Erase or Keep before anything is erased.
 */

/** What such a record is; equal to `privacy_request_items_kind_check`. */
export const PRIVACY_ITEM_KINDS = [
  /** The customer's own name and GSTIN, when the name is the asker's. */
  'customer',
  'lead',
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

/** `privacy.request.item.choose`: one record of an erasure request in hand, erased or kept. */
export const ChoosePrivacyItemInput = z
  .object({
    entityId: EntityIdSchema,
    requestId: IdSchema,
    kind: PrivacyItemKindSchema,
    recordId: IdSchema,
    choice: PrivacyItemChoiceSchema,
  })
  .strict();
export type ChoosePrivacyItemInput = z.input<typeof ChoosePrivacyItemInput>;

/** What the choice answers: how many records of the request still have none. */
export const PrivacyItemChosenDto = z
  .object({
    requestId: IdSchema,
    kind: PrivacyItemKindSchema,
    recordId: IdSchema,
    choice: PrivacyItemChoiceSchema,
    left: z.number().int().min(0),
  })
  .strict();
export type PrivacyItemChosenDto = z.infer<typeof PrivacyItemChosenDto>;

/** `privacy.request.items`: the records of one erasure request in hand to choose about. */
export const ListPrivacyItemsInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema })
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
    /** What kind of paper, call or enquiry it is, as a code the screen has a word for. */
    detail: z.string().nullable(),
    /** The customer it is on, or is joined into, to open it there. */
    customer: z.object({ id: IdSchema, name: z.string() }).strict().nullable(),
    /** The asker's name or number stands in its words: a sign, never a proof. */
    namesAsker: z.boolean(),
    choice: PrivacyItemChoiceSchema.nullable(),
  })
  .strict();
export type PrivacyItemDto = z.infer<typeof PrivacyItemDto>;

export const PrivacyItemsDto = z.object({ items: z.array(PrivacyItemDto) }).strict();
export type PrivacyItemsDto = z.infer<typeof PrivacyItemsDto>;
