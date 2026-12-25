import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { uploadKey } from '../files/limits';
import { maskInputIdentity, maskTypedIdentity } from '../privacy/input-masking';
import { commands } from './registry';

/** A valid Aadhaar number (its Verhoeff check digit is 4). */
const AADHAAR = '234567890124';
/** The same twelve digits as a quantity and as a rate, with their decimals. */
const QTY_12 = '234567890.124';
const RATE_12 = '23456789.0124';
/** 91 and a mobile number whose twelve digits are a valid Aadhaar number too. */
const MOBILE_91 = '919876543216';
/** A SHA-256 in hexadecimal with a valid Aadhaar number among its digits. */
const HEX = `ab${AADHAAR}${'c'.repeat(50)}`;
/** A digest of 32 hexadecimal characters, as Postgres's `md5()` writes one, with one among them. */
const HEX_32 = `ab${AADHAAR}${'c'.repeat(18)}`;
/** A Tally connector's key (43 base64url characters) with a valid Aadhaar number among them. */
const TALLY_KEY = `ab${AADHAAR}${'c'.repeat(29)}`;

interface ZodNode {
  _zod: { def: { type: string } & Record<string, unknown> };
}

/** The schema of the field at a dot path, arrays passed through, or undefined when it has none. */
function fieldAt(schema: z.ZodType, path: string): z.ZodType | undefined {
  const step = (node: ZodNode, keys: readonly string[]): ZodNode | undefined => {
    const def = node._zod.def;
    const inner = (name: string) => def[name] as ZodNode;
    switch (def.type) {
      case 'optional':
      case 'nullable':
      case 'default':
      case 'prefault':
      case 'readonly':
      case 'catch':
      case 'nonoptional':
        return step(inner('innerType'), keys);
      case 'pipe':
        // A field parsed then transformed (a phone) is the whole pipe.
        if (keys.length === 0) return node;
        return step(inner('in'), keys) ?? step(inner('out'), keys);
      case 'array':
        return step(inner('element'), keys);
      case 'union':
        for (const option of def.options as ZodNode[]) {
          const found = step(option, keys);
          if (found !== undefined) return found;
        }
        return undefined;
      case 'object': {
        const [key, ...rest] = keys;
        if (key === undefined) return node;
        const field = (def.shape as Record<string, ZodNode | undefined>)[key];
        return field === undefined ? undefined : step(field, rest);
      }
      default:
        return keys.length === 0 ? node : undefined;
    }
  };
  return step(schema as unknown as ZodNode, path.split('.')) as z.ZodType | undefined;
}

/**
 * The fields under a schema, each at its own path: an object's fields at any depth, arrays and
 * wrappers passed through; a field that is no object is its own one leaf.
 */
function leavesOf(schema: z.ZodType, at = ''): { path: string; schema: z.ZodType }[] {
  const node = schema as unknown as ZodNode;
  const def = node._zod.def;
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'readonly':
    case 'catch':
    case 'nonoptional':
      return leavesOf(def.innerType as z.ZodType, at);
    case 'array':
      return leavesOf(def.element as z.ZodType, at);
    case 'object':
      return Object.entries(def.shape as Record<string, z.ZodType>).flatMap(([key, field]) =>
        leavesOf(field, at === '' ? key : `${at}.${key}`),
      );
    default:
      return [{ path: at, schema }];
  }
}

/**
 * For every field a command leaves whole, a value it holds by design that the masker would change:
 * the proof that the field needs its exemption. A new exemption brings its example here, and its
 * schema must refuse free text (`FREE_TEXT`), so a person can never type a note into it.
 */
const EXEMPT_EXAMPLES: Record<string, Record<string, unknown>> = {
  'org.entity.update': {
    'bankDetails.accountNumber': AADHAAR,
    upiId: `${MOBILE_91}@okaxis`,
  },
  // A provider's ids of a lead from an integration, kept whole as attribution.
  'crm.lead.ingest': {
    externalId: AADHAAR,
    'attribution.campaignId': AADHAAR,
    'attribution.adsetId': AADHAAR,
    'attribution.adId': AADHAAR,
    'attribution.formId': AADHAAR,
    'attribution.pageId': AADHAAR,
    'attribution.gclid': `Cj${AADHAAR}_BwE`,
    'attribution.ctwaClid': `ARA${AADHAAR}kLkA`,
    'attribution.referralSourceId': AADHAAR,
    'qualification.discomConsumerNo': AADHAAR,
  },
  'crm.lead.qualification.set': { 'facts.discomConsumerNo': AADHAAR },
  // A form or Page id, the Page's token and a key's hash are matched or sealed whole.
  'crm.source.set': { externalId: AADHAAR, pageToken: `EAAG${AADHAAR}ZCZBxyzw` },
  'crm.ingest_key.create': { keyHash: HEX },
  // A WhatsApp phone_number_id is a long number; an Aadhaar-shaped one stays whole.
  'org.channel.set': { providerRef: AADHAAR, 'seen.providerRef': AADHAAR },
  // WhatsApp's ids for a company number, a customer number and a message stay whole.
  'messaging.inbound.record': {
    phoneNumberId: AADHAAR,
    waId: MOBILE_91,
    providerMessageId: `wamid.${AADHAAR}`,
  },
  'messaging.status.record': { providerMessageId: `wamid.${AADHAAR}` },
  'messaging.message.record_send': { providerMessageId: `wamid.${AADHAAR}` },
  'messaging.media.attach': { sha256: HEX },
  'catalogue.item.create': { sku: AADHAAR, barcode: AADHAAR },
  'catalogue.item.update': {
    sku: AADHAAR,
    barcode: AADHAAR,
    'seen.sku': AADHAAR,
    'seen.barcode': AADHAAR,
  },
  'catalogue.kit.create': { sku: AADHAAR },
  'catalogue.kit.update': { sku: AADHAAR, 'seen.sku': AADHAAR, 'seen.components.sku': AADHAAR },
  'files.upload.begin': { sha256: HEX },
  'files.upload.complete': { 'stored.sha256': HEX },
  'files.file.mark_ready': { 'stored.sha256': HEX },
  // J7: the masked copy of a customer's WhatsApp document, kept as their document.
  'documents.intake.mask': { 'stored.sha256': HEX },
  'files.document.record': { sha256: HEX },
  // HP1: a guide's edition, the SHA-256 of its printed page.
  'help.guide.request': { edition: HEX },
  // HR4: the stored workbook's SHA-256, recorded with a version of the sheet for the CA.
  'hr.salary_sheet.file.record': { sha256: HEX },
  // The rows of the month as the check showed them, one word of 43 characters.
  'hr.salary_sheet.issue': { 'seen.figures': TALLY_KEY },
  // DP1: a person's export, its stored archive's SHA-256.
  'privacy.export.record': { sha256: HEX },
  // fu-erase-own: the digest of what the last question before an erasure showed.
  'privacy.request.erase': { 'seen.version': HEX_32 },
  // The digest of the records a held daily check's page listed: 43 characters too.
  'tally.snapshot.confirm': { 'shown.mark': TALLY_KEY },
  // The provider's id of a call and a copied recording's SHA-256.
  'calls.provider_call.record': { callSid: HEX },
  'calls.inbound_call.record': { callSid: HEX },
  'calls.recording.attach': { sha256: HEX },
  'calls.transcript.attach': { sha256: HEX },
  'calls.transcript.reserve': { sha256: HEX },
  'knowledge.playbook.record_check': { wordingSha256: HEX },
  'admin.role.permissions.set': { expectedVersion: HEX },
  'crm.lead.create': { referralCode: AADHAAR },
  'crm.enquiry.take': { referralCode: AADHAAR },
  'crm.referral_partner.set': { code: AADHAAR },
  'crm.referral_partner.create': { code: AADHAAR },
  'crm.commission_rule.set': { amount: AADHAAR },
  'crm.contact.update': {
    email: `${MOBILE_91}@gmail.com`,
    'seen.email': `${MOBILE_91}@gmail.com`,
  },
  'admin.user.invite': { email: `${MOBILE_91}@gmail.com` },
  'notifications.push.subscribe': {
    endpoint: `https://fcm.googleapis.com/fcm/send/${AADHAAR}`,
    'keys.p256dh': `B${AADHAAR}${'x'.repeat(80)}`,
    'keys.auth': `a${AADHAAR}bcd`,
  },
  'notifications.push.unsubscribe': { endpoint: `https://fcm.googleapis.com/fcm/send/${AADHAAR}` },
  // A cell of a phone column, which the command's own masking keeps as the phone it is.
  'imports.job.create': { rows: MOBILE_91 },
  // TC2: a connector key's hash.
  'tally.connector.register': { key: TALLY_KEY },
  'tally.connector.rotate': { key: TALLY_KEY },
  // TC4: a release's SHA-256 in hex and CI's signature in base64.
  'tally.release.publish': {
    sha256: `${AADHAAR}${'a'.repeat(52)}`,
    signature: `${AADHAAR}${'A'.repeat(74)}==`,
  },
  // J2: a lender's reference for a loan application or account is a long number by design.
  'crm.loan.create': { reference: AADHAAR },
  'crm.loan.sanction': { reference: AADHAAR },
  'crm.loan.disburse': { reference: AADHAAR },
  // J4: the portal's application number and the electricity consumer number are long numbers.
  // Both as they are typed and as the form was opened on them, which are held to be the same.
  'projects.subsidy.application.update': {
    portalApplicationNo: AADHAAR,
    consumerNo: AADHAAR,
    'shown.portalApplicationNo': AADHAAR,
    'shown.consumerNo': AADHAAR,
  },
  // D2: an e-way bill number is twelve digits by law, and the invoice or challan it names may be
  // a long number.
  'inventory.dispatch.eway_record': { ewbNo: AADHAAR, linkedRef: AADHAAR },
  // R2: a supplier return's e-way bill number, twelve digits by law.
  // The serials a page showed are matched whole against the ones in stock.
  'inventory.return.send': { ewbNo: AADHAAR, 'seen.lines.serialNos': [AADHAAR] },
  'inventory.return.receive': { 'seen.lines.serialNos': [AADHAAR] },
  'inventory.return.update': { 'seen.lines.serialNos': [AADHAAR] },
  // J8: a manufacturer's DCR certificate number is a reference, typed at receipt or corrected.
  'inventory.serial.dcr_certificate.set': { certificateNo: AADHAAR },
  'procurement.grn.post': { 'lines.dcrCertificateNo': AADHAAR },
  // A quantity of nine digits and three decimals, and a rate of eight and four, are twelve digits:
  // masked, they would not be the ones the page showed.
  'procurement.po.create': {
    'lines.qty': QTY_12,
    'lines.rate': RATE_12,
    'seen.packs.factor': QTY_12,
  },
  'procurement.po.update': {
    'lines.qty': QTY_12,
    'lines.rate': RATE_12,
    'seen.packs.factor': QTY_12,
    'seen.lines.qty': QTY_12,
    'seen.lines.unitFactor': QTY_12,
    'seen.lines.unitRate': RATE_12,
  },
  'procurement.quote.record': { rate: RATE_12, moq: QTY_12, 'seen.factor': QTY_12 },
};

/** What a person might type into a text field: never valid in a field left whole. */
const FREE_TEXT = 'Aadhaar 2345 6789 0124 near the well';

/**
 * The one exemption whose field takes free text: an import's cells, which `imports.job.create`
 * masks itself, knowing each column (`maskLongNumberCells()`: every Aadhaar-shaped number, valid
 * or not, except 91 and a mobile number in a column of phones).
 */
const MASKED_BY_THE_COMMAND = ['imports.job.create rows'];

/**
 * Free-text fields that hold a long number now and then, left masked on purpose: an all-digit
 * invoice number or a push address that passes the check digit loses all but its last four digits,
 * an accepted cost (docs/07-security.md §5).
 */
const MASKED_ON_PURPOSE: readonly { command: string; path: string }[] = [
  { command: 'sales.dealer_outstanding.record', path: 'oldestUnpaidInvoiceNo' },
  { command: 'notifications.push.record', path: 'gone' },
  { command: 'notifications.push.record', path: 'delivered' },
];

/**
 * Fields that hold a long number or a code by design and need no exemption: a valid value of each,
 * as the input schema parses it, comes through the masker unchanged.
 */
const KEPT_EXAMPLES: readonly { command: string; path: string; value: unknown }[] = [
  { command: 'org.entity.update', path: 'gstin', value: '08ABCDE1234F1Z0' },
  { command: 'org.entity.update', path: 'bankDetails.ifsc', value: 'SBIN0001234' },
  { command: 'org.entity.update', path: 'pin', value: '302001' },
  { command: 'crm.account.update', path: 'gstin', value: '08ABCDE1234F1Z0' },
  { command: 'tax.rate.set', path: 'hsn', value: '85414300' },
  { command: 'pricing.price.set', path: 'price', value: `${AADHAAR}.00` },
  { command: 'sales.dealer_terms.set', path: 'creditLimit', value: `${AADHAAR}.00` },
  { command: 'sales.dealer_outstanding.record', path: 'outstanding', value: `${AADHAAR}.00` },
  { command: 'catalogue.pump_curve.set', path: 'points.flowLph', value: '2345678901.24' },
  { command: 'admin.user.invite', path: 'phone', value: '+919876543216' },
  { command: 'crm.contact.update', path: 'addPhones.phone', value: MOBILE_91 },
  { command: 'crm.contact.update', path: 'addPhones.phone', value: '+91 98765 43216' },
  { command: 'crm.lead.create', path: 'contact.phone', value: MOBILE_91 },
  { command: 'crm.enquiry.route', path: 'phone', value: MOBILE_91 },
  { command: 'calls.inbound_call.record', path: 'from', value: MOBILE_91 },
  { command: 'calls.inbound_call.record', path: 'dialWhom', value: '+91 98765 43216' },
  {
    command: 'files.document.record',
    path: 'key',
    value: uploadKey(1, 'quote_pdf', `0190a1b2-c3d4-7e5f-8a9b-${AADHAAR}`, 'application/pdf'),
  },
  {
    command: 'crm.task.create',
    path: 'dueAt',
    value: '2026-11-09T15:45:30.123+05:30',
  },
  { command: 'crm.lead.anonymise', path: 'after.at', value: '2026-11-09T10:15:30.123456Z' },
  { command: 'sales.target.set', path: 'startsOn', value: '2026-11-01' },
];

/**
 * What a machine writes to say "this is still what it was": a digest in hexadecimal at each usual
 * length, and in base64url as `markOf()` writes one. About one in a thousand holds twelve digits
 * the masker takes for an Aadhaar number, and a masked one never matches again.
 */
const MACHINE_WORDS = [
  HEX_32,
  `ab${AADHAAR}${'c'.repeat(26)}`,
  HEX,
  TALLY_KEY,
  `${TALLY_KEY.slice(0, 42)}=`,
];

/** Codes a person or the code names things by (a step, a template, a bucket): no digest is one. */
const CODES = ['first_call', 'first-call'];

/** The words of a field's name that say it holds one (`expectedVersion`, `wordingSha256`). */
const MACHINE_NAME =
  /^(?:version|fingerprint|digest|checksum|hash|etag|signature|sha\d*|md5|mark)s?$/;
const namesMachineWord = (field: string) =>
  field
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[ _]/)
    .some((word) => MACHINE_NAME.test(word));

/**
 * Fields a name or a schema makes look like one, and why each is safe masked. A new line here is a
 * claim to check: the field never holds a digest, a mark or a version made by a machine.
 */
const NO_MACHINE_WORD: Record<string, string> = {
  'crm.consent.record textVersion': 'the name of a consent text, as `v1`, that the code sets',
  'crm.enquiry.route consent.textVersion': 'the same',
  'crm.enquiry.take consent.textVersion': 'the same',
  'crm.lead.create consent.textVersion': 'the same',
  'crm.lead.ingest consent.textVersion': 'the same',
  'tally.heartbeat.record heartbeat.tallyVersion': 'the release Tally says it is, only shown',
};

/** Every field of an input, through unions, records and tuples too, each at its own path. */
function everyField(schema: z.ZodType, at = ''): { path: string; schema: z.ZodType }[] {
  const def = (schema as unknown as ZodNode)._zod.def;
  const inner = (name: string) => def[name] as z.ZodType;
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'readonly':
    case 'catch':
    case 'nonoptional':
      return everyField(inner('innerType'), at);
    case 'array':
      return everyField(inner('element'), at);
    case 'record':
      return everyField(inner('valueType'), at);
    case 'lazy':
      return everyField((def.getter as () => z.ZodType)(), at);
    case 'tuple':
      return (def.items as z.ZodType[]).flatMap((item) => everyField(item, at));
    case 'union':
      return (def.options as z.ZodType[]).flatMap((option) => everyField(option, at));
    case 'intersection':
      return [...everyField(inner('left'), at), ...everyField(inner('right'), at)];
    case 'object':
      return Object.entries(def.shape as Record<string, z.ZodType>).flatMap(([key, field]) =>
        everyField(field, at === '' ? key : `${at}.${key}`),
      );
    default:
      return [{ path: at, schema }];
  }
}

const holds = (field: z.ZodType, value: string) => field.safeParse(value).success;

/** Whether a field takes one, and is one by its name or takes neither typed text nor a code. */
function takesMachineWord({ path, schema: field }: { path: string; schema: z.ZodType }): boolean {
  if (!MACHINE_WORDS.some((word) => holds(field, word))) return false;
  return (
    namesMachineWord(path.split('.').at(-1) ?? '') ||
    ![FREE_TEXT, ...CODES].some((text) => holds(field, text))
  );
}

/**
 * What this test reads of a command. The registry is read once, through this one narrow view: a
 * value typed as the registry's union of every command's own type makes the type-aware lint walk
 * every command's schema at each use, which outgrew the lint's heap.
 */
interface CommandView {
  name: string;
  input: z.ZodType;
  unmaskedFields?: readonly string[];
}

const registry: ReadonlyMap<string, CommandView> = new Map(
  Object.entries(commands as unknown as Record<string, CommandView>),
);

/** The registered command of a name; it throws when there is none, as `getCommand()` does. */
function commandNamed(name: string): CommandView {
  const command = registry.get(name);
  if (command === undefined) throw new Error(`no command named ${name}`);
  return command;
}

const declared = [...registry.values()].flatMap((command) =>
  (command.unmaskedFields ?? []).map((path) => ({ command, path })),
);

describe('the fields the Aadhaar masking leaves whole (unmaskedFields)', () => {
  it('names only fields of the command input, each once', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const { command, path } of declared) {
      expect(fieldAt(command.input, path), `${command.name}: ${path}`).toBeDefined();
    }
    for (const command of registry.values()) {
      const fields = command.unmaskedFields ?? [];
      expect(new Set(fields).size, command.name).toBe(fields.length);
    }
  });

  it('refuses a path the input does not have', () => {
    const update = commandNamed('org.entity.update');
    expect(fieldAt(update.input, 'bankDetails.accountNumber')).toBeDefined();
    expect(fieldAt(update.input, 'bankDetails.accountNo')).toBeUndefined();
    expect(fieldAt(update.input, 'accountNumber')).toBeUndefined();
    expect(fieldAt(update.input, 'brandName.length')).toBeUndefined();
  });

  it('has an example for every exemption, and none for a field that is not exempt', () => {
    const fromExamples = Object.entries(EXEMPT_EXAMPLES)
      .flatMap(([name, fields]) => Object.keys(fields).map((path) => `${name} ${path}`))
      .sort();
    const fromCommands = declared
      .flatMap(({ command, path }) => {
        const examples = Object.keys(EXEMPT_EXAMPLES[command.name] ?? {});
        // An exemption of an object covers its fields, each with its own example.
        const under = examples.filter((e) => e.startsWith(`${path}.`));
        return (under.length > 0 ? under : [path]).map((p) => `${command.name} ${p}`);
      })
      .sort();
    expect(fromExamples).toEqual(fromCommands);
  });

  it.each(
    Object.entries(EXEMPT_EXAMPLES).flatMap(([name, fields]) =>
      Object.entries(fields).map(([path, value]) => ({ name, path, value })),
    ),
  )(
    '$name leaves $path whole: the masker would change a valid value of it',
    ({ name, path, value }) => {
      const command = commandNamed(name);
      const field = fieldAt(command.input, path);
      expect(field, path).toBeDefined();
      // Arrays are passed through, so an example is one value: one cell of the import's rows.
      const parsed = field?.safeParse(value);
      expect(parsed?.success, `${name} ${path}`).toBe(true);
      const text = String(value);
      expect(maskTypedIdentity(text).text).not.toBe(text);
      // Under the command's exemptions the whole parsed value comes through as it went in.
      const nested = path
        .split('.')
        .reverse()
        .reduce<unknown>((inner, key) => ({ [key]: inner }), parsed?.data);
      expect(maskInputIdentity(nested, command.unmaskedFields).value).toEqual(nested);
    },
  );

  it('leaves whole only fields whose schema refuses free text, every field under an object too', () => {
    for (const { command, path } of declared) {
      if (MASKED_BY_THE_COMMAND.includes(`${command.name} ${path}`)) continue;
      const field = fieldAt(command.input, path);
      expect(field, `${command.name} ${path}`).toBeDefined();
      if (field === undefined) continue;
      for (const leaf of leavesOf(field, path)) {
        expect(leaf.schema.safeParse(FREE_TEXT).success, `${command.name} ${leaf.path}`).toBe(
          false,
        );
      }
    }
    const imports = commandNamed('imports.job.create');
    expect(fieldAt(imports.input, 'rows')?.safeParse(FREE_TEXT).success).toBe(true);
  });

  it('would refuse an exemption of an object that holds a free-text field', () => {
    // `unmaskedFields: ['bankDetails']` would leave the branch, typed by a person, whole.
    const bank = fieldAt(commandNamed('org.entity.update').input, 'bankDetails');
    const keys = fieldAt(commandNamed('notifications.push.subscribe').input, 'keys');
    if (bank === undefined || keys === undefined) throw new Error('the fields are missing');
    const free = leavesOf(bank, 'bankDetails')
      .filter((leaf) => leaf.schema.safeParse(FREE_TEXT).success)
      .map((leaf) => leaf.path);
    expect(free).toEqual(['bankDetails.bankName', 'bankDetails.branch']);
    // The push keys are an object whose every field refuses free text.
    expect(leavesOf(keys, 'keys').map((leaf) => leaf.path)).toEqual(['keys.p256dh', 'keys.auth']);
  });

  it('never masks a version, a fingerprint, a digest or a mark, in any command', () => {
    for (const word of MACHINE_WORDS) expect(maskTypedIdentity(word).text).not.toBe(word);
    const masked = [...registry.values()].flatMap((command) => {
      const whole = command.unmaskedFields ?? [];
      return everyField(command.input)
        .filter(takesMachineWord)
        .filter(({ path }) => !whole.some((w) => path === w || path.startsWith(`${w}.`)))
        .map(({ path }) => `${command.name} ${path}`);
    });
    expect([...new Set(masked)].sort()).toEqual(Object.keys(NO_MACHINE_WORD).sort());
  });

  it('would find a mark under any name, and one a schema leaves open', () => {
    const found = (schema: z.ZodType) =>
      everyField(schema)
        .filter(takesMachineWord)
        .map((f) => f.path);
    const mark = z.string().regex(/^[\w-]{43}$/);
    expect(found(z.object({ seen: z.object({ prices: mark }).nullable() }))).toEqual([
      'seen.prices',
    ]);
    expect(found(z.object({ seen: z.object({ version: z.string().max(64) }) }))).toEqual([
      'seen.version',
    ]);
    expect(found(z.object({ note: z.string(), id: z.uuid(), count: z.number() }))).toEqual([]);
  });

  it.each(MASKED_ON_PURPOSE)(
    '$command masks $path, a free-text field',
    ({ command: name, path }) => {
      const command = commandNamed(name);
      expect(command.unmaskedFields ?? []).not.toContain(path);
      expect(fieldAt(command.input, path)?.safeParse(FREE_TEXT).success).toBe(true);
    },
  );

  it.each(KEPT_EXAMPLES)(
    '$command keeps a valid $path through the masker: $value',
    ({ command: name, path, value }) => {
      const command = commandNamed(name);
      expect(command.unmaskedFields ?? []).not.toContain(path);
      const parsed = fieldAt(command.input, path)?.safeParse(value);
      expect(parsed?.success, `${name} ${path}`).toBe(true);
      expect(maskInputIdentity(parsed?.data).value).toEqual(parsed?.data);
    },
  );
});
