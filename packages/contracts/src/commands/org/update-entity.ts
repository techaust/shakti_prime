import { z } from 'zod';
import { GstinSchema } from '../../api/connector';
import { EmailSchema } from '../../auth/enums';
import { PhoneInputSchema } from '../../crm/phone';
import { UpiIdSchema } from '../../finance/collections';
import { EntityIdSchema } from '../../ids';
import { StateCodeSchema } from '../../tax/engine';
import { gstinChecks } from '../../tax/gstin';

// Each check names the sentence of the message catalogue (`errors.*`) that says what is wrong with
// the value and what it should be, so a form shows it at the value's own box.

/** A GST state or union territory code: 01 to 38, or 97 for other territory. */
export const GstStateCodeSchema = z.string().refine(
  (code) => {
    const n = Number(code);
    return StateCodeSchema.safeParse(code).success && ((n >= 1 && n <= 38) || n === 97);
  },
  { error: 'gst_state_invalid' },
);

/**
 * A GSTIN as a person types it: spaces trimmed, letters in capitals, its first two digits a GST
 * state code and its last the check character of the others. A company's (here), a vendor's
 * (`procurement/vendors.ts`), a row of a vendor list's and a customer's (`crm/customer.ts`) are
 * checked alike. What Tally's books hold is read as it is (`GstinSchema`): a mistyped one there is
 * the accountant's to correct, and refusing its voucher would lose a receipt.
 */
export const EntityGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (gstin) =>
      GstinSchema.safeParse(gstin).success &&
      GstStateCodeSchema.safeParse(gstin.slice(0, 2)).success &&
      gstinChecks(gstin),
    { error: 'gstin_invalid' },
  );

/** Trimmed text of `min` to `max` characters; any other length says `reason`. */
const words = (min: number, max: number, reason: string) =>
  z.string().trim().min(min, { error: reason }).max(max, { error: reason });

const AddressLineSchema = words(2, 120, 'address_line_invalid');

/**
 * A company's website as a person types or pastes it, kept as it is printed: `https://` and a last
 * slash taken off, the site's name in small letters. A page of the site may follow it.
 */
export const CompanyWebsiteSchema = z
  .string()
  .max(300, { error: 'website_invalid' })
  .trim()
  .transform((typed) => {
    const [site = '', ...page] = typed
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '')
      .split('/');
    return [site.toLowerCase(), ...page].join('/');
  })
  .pipe(
    z
      .string()
      .max(120, { error: 'website_invalid' })
      .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?:\/[A-Za-z0-9._~%-]+)*$/, {
        error: 'website_invalid',
      }),
  );

/**
 * A company's bank account, printed on its documents for payment (BLUEPRINT §7: sensitive). Stored
 * only sealed by the field cipher (`entities.bank_json`), never logged, and audited as which of its
 * parts changed, never what they are.
 */
export const BankDetailsSchema = z
  .object({
    bankName: words(2, 80, 'bank_name_invalid'),
    /** An Indian bank account number: 9 to 18 digits. */
    accountNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{9,18}$/, { error: 'account_number_invalid' }),
    /** The branch's IFSC: four letters, a zero, then six letters or digits. */
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, { error: 'ifsc_invalid' }),
    branch: words(2, 80, 'bank_branch_invalid'),
  })
  .strict();
export type BankDetails = z.infer<typeof BankDetailsSchema>;

/** The parts of a bank account, as the activity log names the ones that changed. */
export const BANK_PARTS = {
  bankName: 'bank_name',
  accountNumber: 'account_number',
  ifsc: 'ifsc',
  branch: 'branch',
} as const satisfies Record<keyof BankDetails, string>;

/**
 * What the bank account form showed (`seen`, AGENTS.md §5): one mark for each part of the account
 * (`markOf()`), null where none is recorded. A mark tells whether a part changed and never what it
 * is, so a refusal has no digit of an account in it.
 */
const BankMark = z.string().min(1).max(64).nullable();
export const BankSeenSchema = z.object({
  bankName: BankMark,
  accountNumber: BankMark,
  ifsc: BankMark,
  branch: BankMark,
} satisfies Record<keyof BankDetails, typeof BankMark>);
export type BankSeen = z.infer<typeof BankSeenSchema>;

/**
 * Fields an Executive may change on an entity from Settings › Companies: the brand name, the UPI
 * id, the GSTIN, the registered address (workshop pack SALE-2) and how to reach the company: its
 * phone, email and website, printed on its papers once recorded. The GSTIN starts with the
 * company's GST state code; when only one of the two is sent, the command checks it against the
 * other as stored. `null` clears a field that may be empty. `bankDetails` replaces the bank account
 * as a whole, or clears it with `null`, and comes with what the form showed of it (`seen`).
 */
export const UpdateEntityInput = z
  .object({
    entityId: EntityIdSchema,
    brandName: words(2, 80, 'brand_name_invalid').optional(),
    upiId: UpiIdSchema.nullable().optional(),
    gstin: EntityGstinSchema.nullable().optional(),
    stateCode: GstStateCodeSchema.optional(),
    addressLine1: AddressLineSchema.nullable().optional(),
    addressLine2: AddressLineSchema.nullable().optional(),
    city: words(2, 60, 'city_invalid').nullable().optional(),
    pin: z
      .string()
      .trim()
      .regex(/^[1-9][0-9]{5}$/, { error: 'pin_invalid' })
      .nullable()
      .optional(),
    phone: PhoneInputSchema.nullable().optional(),
    email: EmailSchema.nullable().optional(),
    website: CompanyWebsiteSchema.nullable().optional(),
    bankDetails: BankDetailsSchema.nullable().optional(),
    seen: BankSeenSchema.strict().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.gstin === undefined ||
      v.gstin === null ||
      v.stateCode === undefined ||
      v.gstin.startsWith(v.stateCode),
    { path: ['gstin'], error: 'gstin_state_mismatch' },
  )
  .refine((v) => (v.bankDetails === undefined) === (v.seen === undefined), {
    path: ['seen'],
    error: 'the bank account goes with what its form showed',
  });

export type UpdateEntityInput = z.infer<typeof UpdateEntityInput>;

/** `readCompanyBankDetails`: the company whose bank account an Executive opens to change it. */
export const ReadBankDetailsInput = z.object({ entityId: EntityIdSchema }).strict();
export type ReadBankDetailsInput = z.infer<typeof ReadBankDetailsInput>;

/** A company's bank account in clear, for an Executive and the print loader only; null when unset. */
export const EntityBankDetailsDto = z
  .object({
    entityId: EntityIdSchema,
    bankDetails: BankDetailsSchema.nullable(),
    /** Sent back with the change, so that an older form never replaces a newer account. */
    seen: BankSeenSchema,
  })
  .strict();
export type EntityBankDetailsDto = z.infer<typeof EntityBankDetailsDto>;
