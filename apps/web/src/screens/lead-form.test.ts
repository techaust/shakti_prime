import {
  AccountTypeSchema,
  CreateLeadInput,
  CustomerLanguageSchema,
  SiteTypeSchema,
  type PipelineDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { SEGMENTS } from './contract-values';
import { leadProblems } from './lead-check';
import {
  ACCOUNT_TYPES,
  asksPlace,
  buildLeadInput,
  CUSTOMER_LANGUAGES,
  IMPLIED_KINDS,
  pipelinesFor,
  SITE_TYPES,
  type LeadFormFields,
} from './lead-form';

const typed: LeadFormFields = {
  entityId: '3',
  pipelineKey: 'farmer_pumps',
  segment: 'farmer_pumps',
  name: 'Ramesh Kumar',
  phone: '98123 45678',
  accountType: '',
  accountName: '',
  language: 'hinglish',
  village: '',
  siteType: '',
  pin: '',
  sourceCode: '',
  referralCode: '',
};

describe('what the New lead form sends', () => {
  it('is only what was filled in, with the kinds that what they want implies', () => {
    const input = buildLeadInput(typed);
    expect(input).toEqual({
      entityId: 3,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Ramesh Kumar', phone: '98123 45678', preferredLanguage: 'hinglish' },
      account: { type: 'farm' },
    });
    expect(CreateLeadInput.parse(input).contact?.phone).toBe('+919812345678');
    expect(buildLeadInput({ ...typed, village: 'Chomu', pin: '303702' })).toMatchObject({
      site: { type: 'borewell', village: 'Chomu', pin: '303702' },
    });
    // Hinglish is the language of calls unless another is chosen.
    expect(buildLeadInput({ ...typed, language: '' })).toMatchObject({
      contact: { preferredLanguage: 'hinglish' },
    });
  });

  it('is what was chosen where the person said otherwise', () => {
    const input = buildLeadInput({
      ...typed,
      accountType: 'business',
      accountName: 'Kumar Farms',
      village: 'Chomu',
      siteType: 'factory',
      sourceCode: 'walk_in',
      language: 'en',
      referralCode: 'SP42',
    });
    expect(input).toMatchObject({
      account: { type: 'business', name: 'Kumar Farms' },
      contact: { preferredLanguage: 'en' },
      site: { type: 'factory', village: 'Chomu' },
      sourceCode: 'walk_in',
      referralCode: 'SP42',
    });
    expect(CreateLeadInput.safeParse(input).success).toBe(true);
  });

  it('enters a dealer as a business without a place, for an Executive to make a dealer later', () => {
    const dealer = {
      ...typed,
      pipelineKey: 'dealer_wholesale',
      segment: 'dealer_wholesale',
    } as const;
    expect(asksPlace(dealer)).toBe(false);
    const input = buildLeadInput({ ...dealer, village: 'Ozar', pin: '422206' });
    expect(input).toMatchObject({ account: { type: 'business' } });
    expect(input).not.toHaveProperty('site');
    // A dealer's shop roof is a place once its kind is chosen.
    const roof = buildLeadInput({ ...dealer, siteType: 'rooftop', village: 'Ozar' });
    expect(roof).toMatchObject({ site: { type: 'rooftop', village: 'Ozar' } });
  });

  it('records a ticked consent as given at the counter', () => {
    const input = buildLeadInput({
      ...typed,
      consent: { textVersion: 'v1', channel: 'call', purpose: 'service' },
    });
    expect(input).toMatchObject({
      consent: { textVersion: 'v1', channel: 'call', purpose: 'service', source: 'walk_in_form' },
    });
    expect(CreateLeadInput.safeParse(input).success).toBe(true);
  });

  it('is the enquiry alone for a customer we know', () => {
    const customer = '01990000-0000-7000-8000-00000000d001';
    const input = buildLeadInput({ ...typed, name: '', phone: '', village: 'Chomu' }, customer);
    expect(input).toEqual({
      entityId: 3,
      pipelineKey: 'farmer_pumps',
      existingAccountId: customer,
      site: { type: 'borewell', village: 'Chomu' },
    });
    expect(CreateLeadInput.safeParse(input).success).toBe(true);
  });
});

describe('what is wrong with the form', () => {
  it('is said of every box at once', () => {
    expect(
      leadProblems({ ...typed, entityId: '', name: 'R', phone: '98290', pipelineKey: '' }),
    ).toEqual({
      entityId: { key: 'company' },
      name: { key: 'name' },
      phone: { key: 'phoneDigits', count: 5 },
      pipelineKey: { key: 'wants' },
    });
    expect(leadProblems(typed)).toEqual({});
  });

  it('knows a mobile number however it is typed, and leaves another country’s to the server', () => {
    const phone = (value: string) => leadProblems({ ...typed, phone: value }).phone;
    for (const good of ['9812345678', '+91 98123 45678', '098123-45678', '0091 9812345678']) {
      expect(phone(good), good).toBeUndefined();
    }
    expect(phone('')).toEqual({ key: 'phone' });
    expect(phone('1412345678')).toEqual({ key: 'phoneStart' });
    expect(phone('+977 9841234567')).toBeUndefined();
    expect(phone('981234567890')).toEqual({ key: 'phoneDigits', count: 12 });
  });

  it('asks for the village of a PIN, and for the whole of either', () => {
    expect(leadProblems({ ...typed, pin: '303702' })).toEqual({
      village: { key: 'villageForPin' },
    });
    expect(leadProblems({ ...typed, pin: '30370', village: 'Chomu' })).toEqual({
      pin: { key: 'pin' },
    });
    expect(leadProblems({ ...typed, village: 'C' })).toEqual({ village: { key: 'villageShort' } });
    // Boxes the form does not show are not wrong.
    expect(leadProblems({ ...typed, segment: 'dealer_wholesale', pin: '1' })).toEqual({});
  });

  it('asks no name and number of a customer we know, and has a sentence for each', () => {
    expect(leadProblems({ ...typed, name: '', phone: '' }, true)).toEqual({});
    expect(Object.keys(en.leadNew.problem).sort()).toEqual([
      'company',
      'name',
      'phone',
      'phoneDigits',
      'phoneStart',
      'pin',
      'villageForPin',
      'villageShort',
      'wants',
    ]);
  });
});

describe('the choices of the form', () => {
  it('imply a kind of customer for every kind of work', () => {
    expect(Object.keys(IMPLIED_KINDS).sort()).toEqual([...SEGMENTS].sort());
  });

  it('offers every customer type, site kind and call language the contract knows', () => {
    expect([...ACCOUNT_TYPES].sort()).toEqual([...AccountTypeSchema.options].sort());
    expect([...SITE_TYPES].sort()).toEqual([...SiteTypeSchema.options].sort());
    expect([...CUSTOMER_LANGUAGES].sort()).toEqual([...CustomerLanguageSchema.options].sort());
  });

  it('offers the shared pipelines and the chosen company’s own', () => {
    const pipeline = (key: string, entityId: number | null) =>
      ({ key, entityId }) as unknown as PipelineDto;
    const all = [pipeline('shared', null), pipeline('one', 1), pipeline('two', 2)];
    expect(pipelinesFor(all, 2).map((p) => p.key)).toEqual(['shared', 'two']);
    // Until a company is chosen, those of every company.
    expect(pipelinesFor(all, undefined).map((p) => p.key)).toEqual(['shared']);
  });
});
