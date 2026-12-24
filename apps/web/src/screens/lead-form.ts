import type {
  AccountType,
  ConsentChannel,
  ConsentPurpose,
  CustomerLanguage,
  PipelineDto,
  Segment,
  SiteType,
} from '@shakti/contracts';

// The form's choices, in the order they are offered; `lead-form.test.ts` keeps them equal to the
// contract's lists, without sending the contract's schemas to the browser.
export const ACCOUNT_TYPES = [
  'farm',
  'household',
  'business',
  'dealer',
  'referral_partner',
] as const satisfies readonly AccountType[];
export const SITE_TYPES = ['borewell', 'rooftop', 'factory'] as const satisfies readonly SiteType[];
export const CUSTOMER_LANGUAGES = ['hinglish', 'en'] as const satisfies readonly CustomerLanguage[];

/**
 * The kind of customer and of place that what they want implies, so nobody is asked either unless
 * they differ. A dealer's enquiry enters as a business, since only an Executive makes a customer a
 * dealer (the owner's decision of 13-10-2026), when their credit terms are set; it has no place of
 * its own, so the form asks no village for it.
 */
export const IMPLIED_KINDS: Record<Segment, { account: AccountType; site: SiteType | undefined }> =
  {
    farmer_pumps: { account: 'farm', site: 'borewell' },
    residential_rooftop: { account: 'household', site: 'rooftop' },
    commercial_epc: { account: 'business', site: 'rooftop' },
    dealer_wholesale: { account: 'business', site: undefined },
  };

/** The lead source of a customer who came to the counter (`lead_sources.code`). */
export const WALK_IN_SOURCE = 'walk_in';

/** A consent wording the counter shows: its version and what it covers (workshop LAW-1). */
export interface WalkInConsent {
  textVersion: string;
  channel: ConsentChannel;
  purpose: ConsentPurpose;
}

/** The form's boxes as typed, each trimmed. */
export interface LeadFormFields {
  entityId: string;
  pipelineKey: string;
  /** What the chosen kind of work is, once one is chosen. */
  segment: Segment | undefined;
  name: string;
  phone: string;
  /** Empty for the kind that what they want implies; the same for the place's. */
  accountType: string;
  siteType: string;
  accountName: string;
  /** The language of the customer's calls; Hinglish unless another is chosen. */
  language: string;
  village: string;
  pin: string;
  sourceCode: string;
  referralCode: string;
  /** The consent the customer ticked at the counter; undefined when none was given. */
  consent?: WalkInConsent | undefined;
}

/** The kind of place the village is, chosen or implied; undefined where the form asks no village. */
export const placeKind = (f: Pick<LeadFormFields, 'segment' | 'siteType'>): string | undefined =>
  f.siteType !== ''
    ? f.siteType
    : f.segment === undefined
      ? undefined
      : IMPLIED_KINDS[f.segment].site;

/** Whether the form asks where the work is: for every kind of work but one without a place. */
export const asksPlace = (f: Pick<LeadFormFields, 'segment' | 'siteType'>): boolean =>
  f.segment === undefined || placeKind(f) !== undefined;

/**
 * What `crm.enquiry.take` is sent. Boxes left empty are left out, so an optional box never sends an
 * empty text; the site is sent once a village is given. The phone goes as typed: the contract turns
 * it into E.164. For a customer who is known (`customerId`) only the enquiry is sent: their name,
 * number and kind stand on their own record.
 */
export function buildLeadInput(f: LeadFormFields, customerId?: string): Record<string, unknown> {
  const site = asksPlace(f) ? placeKind(f) : undefined;
  return {
    entityId: Number(f.entityId),
    pipelineKey: f.pipelineKey,
    ...(customerId === undefined
      ? {
          contact: { name: f.name, phone: f.phone, preferredLanguage: f.language || 'hinglish' },
          account: {
            type:
              f.accountType !== '' || f.segment === undefined
                ? f.accountType
                : IMPLIED_KINDS[f.segment].account,
            ...(f.accountName === '' ? {} : { name: f.accountName }),
          },
        }
      : { existingAccountId: customerId }),
    ...(f.village === '' || !asksPlace(f)
      ? {}
      : { site: { type: site, village: f.village, ...(f.pin === '' ? {} : { pin: f.pin }) } }),
    ...(f.sourceCode === '' ? {} : { sourceCode: f.sourceCode }),
    ...(f.referralCode === '' ? {} : { referralCode: f.referralCode }),
    ...(f.consent === undefined ? {} : { consent: { ...f.consent, source: 'walk_in_form' } }),
  };
}

/** The boxes the form checks before it is sent, in the order they stand. */
export const CHECKED_BOXES = [
  'entityId',
  'name',
  'phone',
  'pipelineKey',
  'village',
  'pin',
] as const;
export type CheckedBox = (typeof CHECKED_BOXES)[number];

/** What is wrong with a box, by the name of its sentence, with the number the sentence says. */
export interface BoxProblem {
  key:
    | 'company'
    | 'name'
    | 'phone'
    | 'phoneDigits'
    | 'phoneStart'
    | 'wants'
    | 'villageForPin'
    | 'villageShort'
    | 'pin';
  count?: number;
}

/** The digits of an Indian mobile as people type it, without the country's or the trunk's. */
function mobileDigits(typed: string): string {
  const digits = typed.replaceAll(/\D/g, '').replace(/^00/, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
}

/**
 * What is wrong with a mobile number as it was typed, as far as a form can tell. A number of
 * another country (a leading +) is left to the command.
 */
export function phoneProblem(
  typed: string,
): (BoxProblem & { key: 'phone' | 'phoneDigits' | 'phoneStart' }) | undefined {
  const digits = mobileDigits(typed);
  if (digits === '') return { key: 'phone' };
  if (/^(\+|00)(?!91)/.test(typed.replaceAll(/[\s().-]/g, ''))) return undefined;
  if (digits.length !== 10) return { key: 'phoneDigits', count: digits.length };
  return /^[6-9]/.test(digits) ? undefined : { key: 'phoneStart' };
}

/**
 * Every box that is wrong, all at once (N1), as far as the form can tell; the command checks again
 * and answers what only it knows.
 */
export function leadProblems(
  f: LeadFormFields,
  known = false,
): Partial<Record<CheckedBox, BoxProblem>> {
  const problems: Partial<Record<CheckedBox, BoxProblem>> = {};
  if (f.entityId === '') problems.entityId = { key: 'company' };
  if (!known) {
    if (f.name.length < 2) problems.name = { key: 'name' };
    const phone = phoneProblem(f.phone);
    if (phone !== undefined) problems.phone = phone;
  }
  if (f.pipelineKey === '') problems.pipelineKey = { key: 'wants' };
  if (asksPlace(f)) {
    if (f.pin !== '' && !/^[1-9][0-9]{5}$/.test(f.pin)) problems.pin = { key: 'pin' };
    if (f.pin !== '' && f.village === '') problems.village = { key: 'villageForPin' };
    else if (f.village.length === 1) problems.village = { key: 'villageShort' };
  }
  return problems;
}

/** The pipelines to choose from: the company's, or those of every company until one is chosen. */
export function pipelinesFor(
  pipelines: readonly PipelineDto[],
  entityId: number | undefined,
): PipelineDto[] {
  return pipelines.filter((p) => p.entityId === null || p.entityId === entityId);
}
/** The company the form's list stands on; undefined while none is chosen. */
export function chosenCompany(value: string): number | undefined {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}
