import { NotForMadeUpData } from '@shakti/db/made-up-data';
import { describe, expect, it } from 'vitest';
import { DemoTargetRefused, type AskTheDatabase } from '../demo-data-target';
import { assertMeasureTarget } from './target';

const REF = 'abcdefghijklmnopqrst';
const SITE = 'https://shaktiprime.com';
const pooler = (role: string) =>
  `postgresql://${role}.${REF}:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres`;
const hosted = {
  DATABASE_URL: pooler('app_user'),
  DATABASE_URL_AUTH: pooler('auth_service'),
  BETTER_AUTH_URL: SITE,
};
const local = {
  DATABASE_URL: 'postgres://app_user:pw@127.0.0.1:54322/postgres',
  DATABASE_URL_AUTH: 'postgres://auth_service:pw@127.0.0.1:54322/postgres',
  BETTER_AUTH_URL: 'http://localhost:3000',
};
/** A database that carries the mark for made-up data, one that does not, and one the group works in. */
const yes: AskTheDatabase = {
  madeUpOnly: () => Promise.resolve(),
  notLive: () => Promise.resolve(),
};
const no: AskTheDatabase = {
  madeUpOnly: () => Promise.reject(new NotForMadeUpData('does not say so')),
  notLive: () => Promise.reject(new NotForMadeUpData('the group works in it')),
};
const say = () => undefined;

describe('where a measure may write', () => {
  it('goes to the hosted site only while its database says that it holds made-up data', async () => {
    const to = { baseUrl: SITE, preLaunchRef: REF };
    await assertMeasureTarget(hosted, to, say, yes);
    await expect(assertMeasureTarget(hosted, to, say, no)).rejects.toThrow('does not say so');
    await expect(
      assertMeasureTarget(hosted, { ...to, preLaunchRef: undefined }, say, yes),
    ).rejects.toThrow(/--pre-launch-ref/);
  });

  it('goes to no other hosted address, and never to one environment with the other’s database', async () => {
    for (const baseUrl of ['https://www.shaktiprime.com', 'https://main.d1.amplifyapp.com']) {
      await expect(
        assertMeasureTarget(hosted, { baseUrl, preLaunchRef: REF }, say, yes),
      ).rejects.toThrow(/--base-url must be/);
    }
    const mixed = [
      [local, SITE],
      [hosted, 'http://localhost:3000'],
      [hosted, undefined],
    ] as const;
    for (const [env, baseUrl] of mixed) {
      await expect(
        assertMeasureTarget(env, { baseUrl, preLaunchRef: REF }, say, yes),
      ).rejects.toThrow(/not the same environment/);
    }
  });

  it('runs on this machine, but not on a database here that the group works in', async () => {
    for (const baseUrl of [undefined, 'http://localhost:3032', 'http://127.0.0.1:3000']) {
      await assertMeasureTarget(local, { baseUrl, preLaunchRef: undefined }, say, yes);
      await expect(
        assertMeasureTarget(local, { baseUrl, preLaunchRef: undefined }, say, no),
      ).rejects.toThrow(DemoTargetRefused);
    }
  });
});
