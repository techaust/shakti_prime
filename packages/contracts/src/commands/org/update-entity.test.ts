import { describe, expect, it } from 'vitest';
import { CompanyWebsiteSchema, UpdateEntityInput } from './update-entity';

describe('a company’s website', () => {
  it('is kept as papers print it: no https, no last slash, the site in small letters', () => {
    for (const [typed, kept] of [
      ['ShaktiPrime.com', 'shaktiprime.com'],
      [' https://www.ShaktiPrime.com/ ', 'www.shaktiprime.com'],
      ['http://shaktiprime.com/Pumps/solar', 'shaktiprime.com/Pumps/solar'],
      ['rcref.org.in', 'rcref.org.in'],
    ]) {
      expect(CompanyWebsiteSchema.parse(typed), typed).toBe(kept);
    }
  });

  it('refuses what is no website', () => {
    for (const typed of [
      '',
      'shaktiprime',
      'shakti prime.com',
      'office@shaktiprime.com',
      'ftp://shaktiprime.com',
      'javascript:alert(1)',
      '-shakti.com',
      'shaktiprime.com/a b',
      `${'a'.repeat(60)}.${'b'.repeat(60)}.com`,
      `https://shaktiprime.com/${'/'.repeat(400)}`,
    ]) {
      expect(CompanyWebsiteSchema.safeParse(typed).success, typed).toBe(false);
    }
  });
});

describe('how to reach a company (org.entity.update)', () => {
  it('takes a mobile or an office line as people type it, and clears each with null', () => {
    const parse = (input: Record<string, unknown>) =>
      UpdateEntityInput.parse({ entityId: 1, ...input });
    expect(parse({ phone: '98123 45678' }).phone).toBe('+919812345678');
    expect(parse({ phone: '0141-2345678' }).phone).toBe('+911412345678');
    expect(parse({ email: ' Office@Shakti.in ' }).email).toBe('office@shakti.in');
    expect(parse({ phone: null, email: null, website: null })).toEqual({
      entityId: 1,
      phone: null,
      email: null,
      website: null,
    });
  });
});
