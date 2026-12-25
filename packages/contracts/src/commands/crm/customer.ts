import { z } from 'zod';
import {
  ACTIVITY_NOTE_MAX,
  AccountTypeSchema,
  ConsentChannelSchema,
  ConsentPurposeSchema,
  ConsentSourceSchema,
  ContactRoleSchema,
  CustomerLanguageSchema,
  SiteTypeSchema,
} from '../../crm/enums';
import { E164Schema, PhoneInputSchema } from '../../crm/phone';
import { EntityIdSchema, IdSchema } from '../../ids';
import { EntityGstinSchema } from '../org/update-entity';

/**
 * The customer edits of Account 360 (docs/03-roadmap-appendix/phase1.md §6.5, ADR 0008). Each names the
 * customer and the company whose page it is made from, which the request is narrowed to and the
 * timeline row is written in; the change is to the one customer record the group shares.
 */
const Customer = { entityId: EntityIdSchema, accountId: IdSchema };

const Name = z.string().trim().min(2).max(120);
const StateCode = z.string().regex(/^[0-9]{2}$/);
const Place = z.string().trim().min(1).max(120);

/** The customer as the form of `crm.account.update` was opened on it. */
export const AccountAsRead = z.object({
  name: z.string(),
  type: AccountTypeSchema,
  gstin: z.string().nullable(),
  billingStateCode: z.string().nullable(),
});
export type AccountAsRead = z.infer<typeof AccountAsRead>;

/** `crm.account.update`: the customer's name, type, GSTIN and billing state; left out stays. */
export const UpdateAccountInput = z
  .object({
    ...Customer,
    name: Name.optional(),
    type: AccountTypeSchema.optional(),
    gstin: EntityGstinSchema.nullable().optional(),
    billingStateCode: StateCode.nullable().optional(),
    seen: AccountAsRead.strict(),
  })
  .strict();
export type UpdateAccountInput = z.infer<typeof UpdateAccountInput>;

/** The most numbers one change adds. */
export const CONTACT_PHONES_ADDED_MAX = 3;

/** A person of the customer as their form was opened on them. Their numbers have no order. */
export const ContactAsRead = z.object({
  name: z.string(),
  email: z.email().nullable(),
  preferredLanguage: CustomerLanguageSchema,
  phones: z
    .array(z.object({ id: IdSchema, e164: E164Schema, isPrimary: z.boolean() }))
    .transform((phones) => [...phones].sort((a, b) => a.id.localeCompare(b.id))),
});
export type ContactAsRead = z.input<typeof ContactAsRead>;

/**
 * `crm.contact.update`: a contact of the customer, with its name, email and language of calls;
 * numbers added (normalised to E.164), the main number changed, and numbers taken off while
 * another stays.
 */
export const UpdateContactInput = z
  .object({
    ...Customer,
    contactId: IdSchema,
    name: Name.optional(),
    email: z.email().max(200).nullable().optional(),
    preferredLanguage: CustomerLanguageSchema.optional(),
    addPhones: z
      .array(z.object({ phone: PhoneInputSchema, isWhatsapp: z.boolean().default(false) }).strict())
      .max(CONTACT_PHONES_ADDED_MAX)
      .optional(),
    /** The number that becomes the main one: an id of a number the contact keeps. */
    primaryPhoneId: IdSchema.optional(),
    removePhoneIds: z.array(IdSchema).max(10).optional(),
    seen: ContactAsRead.strict(),
  })
  .strict();
export type UpdateContactInput = z.infer<typeof UpdateContactInput>;

/**
 * `crm.contact.add`: a second person of the customer, with their part in it, their number
 * (normalised to E.164) and the language of their calls. `owner` is taken only where the customer
 * has none: each customer has one owner, and the lists read their number.
 */
export const AddContactInput = z
  .object({
    ...Customer,
    name: Name,
    role: ContactRoleSchema,
    phone: PhoneInputSchema,
    preferredLanguage: CustomerLanguageSchema.default('hinglish'),
  })
  .strict();
export type AddContactInput = z.infer<typeof AddContactInput>;

/** The fields of a site a person edits, as `crm.site.upsert` names them. */
export const SITE_EDIT_FIELDS = [
  'type',
  'address',
  'village',
  'tehsil',
  'district',
  'pin',
  'stateCode',
  'location',
] as const;
export const SiteEditFieldSchema = z.enum(SITE_EDIT_FIELDS);
export type SiteEditField = z.infer<typeof SiteEditFieldSchema>;

/**
 * The fields an edit made offline changed, each with when the person changed it (the field app,
 * F2). Given on a change to a site, only the fields it names are changed: one the edit carries but
 * does not name (the required `type`) stays as the row holds it. A named field someone else changed
 * on the server after its time is left as the server has it, and named in the answer's
 * `newerOnServer`. Left out, every field the edit sets is applied, as the website's edits are.
 */
export const SiteEditedAtSchema = z.partialRecord(SiteEditFieldSchema, z.iso.datetime());

/** A site as its form was opened on it. */
export const SiteAsRead = z.object({
  type: SiteTypeSchema,
  address: z.string().nullable(),
  village: z.string().nullable(),
  tehsil: z.string().nullable(),
  district: z.string().nullable(),
  pin: z.string().nullable(),
  stateCode: z.string().nullable(),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
});
export type SiteAsRead = z.infer<typeof SiteAsRead>;

/** `crm.site.upsert`: a new site of the customer (no `siteId`), or a change to one. */
export const UpsertSiteInput = z
  .object({
    ...Customer,
    siteId: IdSchema.optional(),
    type: SiteTypeSchema,
    address: z.string().trim().min(1).max(300).nullable().optional(),
    village: Place.nullable().optional(),
    tehsil: Place.nullable().optional(),
    district: Place.nullable().optional(),
    pin: z
      .string()
      .trim()
      .regex(/^[1-9][0-9]{5}$/)
      .nullable()
      .optional(),
    stateCode: StateCode.nullable().optional(),
    location: z
      .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
      .strict()
      .nullable()
      .optional(),
    editedAt: SiteEditedAtSchema.optional(),
    /** Of a change made on the website; the field app sends `editedAt` in its place. */
    seen: SiteAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => v.siteId !== undefined || v.seen === undefined, {
    error: 'a new site was never read',
    path: ['seen'],
  });
export type UpsertSiteInput = z.infer<typeof UpsertSiteInput>;

/** What a customer edit answers: the customer, and the contact or site it changed. */
export const CustomerChangeDto = z
  .object({
    accountId: IdSchema,
    contactId: IdSchema.nullable(),
    siteId: IdSchema.nullable(),
    updatedAt: z.iso.datetime(),
    /** A site edit with `editedAt`: the fields left as the server has them, changed there later. */
    newerOnServer: z.array(SiteEditFieldSchema).optional(),
    /** Set when the number of the person added stopped WhatsApp messages. */
    whatsappStopped: z.literal(true).optional(),
  })
  .strict();
export type CustomerChangeDto = z.infer<typeof CustomerChangeDto>;

/**
 * The version of a consent text as the form or script prints it: letters, digits, dots and
 * hyphens, such as `v2` or `2026-09-30`. A value outside it is refused with its own sentence.
 */
export const CONSENT_TEXT_VERSION = /^[A-Za-z0-9][A-Za-z0-9.-]{0,39}$/;

/**
 * `crm.consent.record` (CRM-10): a consent a contact of the customer gave, per channel and
 * purpose, with its source, the version of the text they agreed to and when. The wording of each
 * text version is the client's.
 */
export const RecordConsentInput = z
  .object({
    ...Customer,
    contactId: IdSchema,
    channel: ConsentChannelSchema,
    purpose: ConsentPurposeSchema,
    source: ConsentSourceSchema,
    textVersion: z
      .string()
      .trim()
      .regex(CONSENT_TEXT_VERSION, { error: 'consent_version_invalid' }),
    givenAt: z.iso.datetime({ offset: true }),
    evidenceFileId: IdSchema.optional(),
  })
  .strict();
export type RecordConsentInput = z.infer<typeof RecordConsentInput>;

/** `crm.consent.withdraw`: the consent ends now; a withdrawal stands. */
export const WithdrawConsentInput = z.object({ ...Customer, consentId: IdSchema }).strict();
export type WithdrawConsentInput = z.infer<typeof WithdrawConsentInput>;

/** A consent as Account 360 shows it. Strict. */
export const ConsentDto = z
  .object({
    id: IdSchema,
    contactId: IdSchema,
    channel: ConsentChannelSchema,
    purpose: ConsentPurposeSchema,
    source: ConsentSourceSchema,
    textVersion: z.string(),
    givenAt: z.iso.datetime(),
    withdrawnAt: z.iso.datetime().nullable(),
    hasEvidence: z.boolean(),
    /**
     * The proof file when the caller may open it (the `files` policies: a holder of
     * `crm.account.write` at company scope, or the person who uploaded it); null otherwise.
     */
    evidenceFileId: IdSchema.nullable(),
  })
  .strict();
export type ConsentDto = z.infer<typeof ConsentDto>;

/** `crm.note.add`: a note on the customer's timeline, or on one of their leads. */
export const AddNoteInput = z
  .object({
    ...Customer,
    opportunityId: IdSchema.optional(),
    body: z.string().trim().min(1).max(ACTIVITY_NOTE_MAX),
  })
  .strict();
export type AddNoteInput = z.infer<typeof AddNoteInput>;

/** What `crm.note.add` answers. */
export const NoteDto = z
  .object({ accountId: IdSchema, opportunityId: IdSchema.nullable() })
  .strict();
export type NoteDto = z.infer<typeof NoteDto>;
