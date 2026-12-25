import { describe, expect, it } from 'vitest';
import { NotForMadeUpData } from '@shakti/db/made-up-data';
import {
  DemoTargetRefused,
  demoTarget,
  madeUpDataTarget,
  type AskTheDatabase,
} from './demo-data-target';

const PRE_LAUNCH = 'abcdefghijklmnopqrst';
// A project the person running the loader names to keep it out (made up here).
const PRODUCTION_PROJECT_REF = 'productionrefmadeupx';
const pooler = (role: string, ref: string) =>
  `postgresql://${role}.${ref}:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres`;

const local = {
  DATABASE_URL: 'postgres://app_user:pw@127.0.0.1:54322/postgres',
  DATABASE_URL_AUTH: 'postgres://auth_service:pw@localhost:54322/postgres',
  DATABASE_URL_MIGRATOR: 'postgres://postgres:pw@127.0.0.1:54322/postgres',
  BETTER_AUTH_URL: 'http://localhost:3000',
};

const hosted = (ref: string) => ({
  DATABASE_URL: pooler('app_user', ref),
  DATABASE_URL_AUTH: pooler('auth_service', ref),
  DATABASE_URL_OUTBOX: pooler('outbox_publisher', ref),
  BETTER_AUTH_URL: 'https://shaktiprime.com',
});

function refusal(env: Record<string, string | undefined>, ref?: string): string {
  try {
    demoTarget(env, ref);
  } catch (error) {
    expect(error).toBeInstanceOf(DemoTargetRefused);
    return (error as Error).message;
  }
  throw new Error('the target was not refused');
}

describe('demoTarget', () => {
  it('refuses the project named to be kept out, in any address, whatever else holds', () => {
    expect(
      refusal({ ...hosted(PRODUCTION_PROJECT_REF), PRODUCTION_PROJECT_REF }, PRE_LAUNCH),
    ).toMatch(/names the project in PRODUCTION_PROJECT_REF/);
    expect(
      refusal(
        {
          ...hosted(PRE_LAUNCH),
          DATABASE_URL_MIGRATOR: `postgresql://postgres:pw@db.${PRODUCTION_PROJECT_REF}.supabase.co:5432/postgres`,
          PRODUCTION_PROJECT_REF,
        },
        PRE_LAUNCH,
      ),
    ).toMatch(/DATABASE_URL_MIGRATOR names the project in PRODUCTION_PROJECT_REF/);
    expect(
      refusal(
        { ...hosted(PRODUCTION_PROJECT_REF), PRODUCTION_PROJECT_REF },
        PRODUCTION_PROJECT_REF,
      ),
    ).toMatch(/names the project in PRODUCTION_PROJECT_REF/);
  });

  it('refuses a malformed name of the project to keep out', () => {
    expect(refusal({ ...hosted(PRE_LAUNCH), PRODUCTION_PROJECT_REF: 'x' }, PRE_LAUNCH)).toMatch(
      /PRODUCTION_PROJECT_REF is not a Supabase project ref/,
    );
  });

  it('refuses BOS_ENVIRONMENT=production, even on a local database', () => {
    expect(refusal({ ...local, BOS_ENVIRONMENT: 'production' })).toMatch(/production/);
    expect(refusal({ ...hosted(PRE_LAUNCH), BOS_ENVIRONMENT: 'production' }, PRE_LAUNCH)).toMatch(
      /production/,
    );
  });

  it('allows a database on this machine', () => {
    expect(demoTarget(local, undefined)).toEqual({ kind: 'local' });
    expect(demoTarget({ ...local, BOS_ENVIRONMENT: 'local' }, undefined)).toEqual({
      kind: 'local',
    });
  });

  it('allows a hosted project only when it is named, every address is on it and no environment is set', () => {
    expect(demoTarget({ ...hosted(PRE_LAUNCH) }, PRE_LAUNCH)).toEqual({
      kind: 'hosted',
      projectRef: PRE_LAUNCH,
    });
    for (const ref of [undefined, '', 'short']) {
      expect(refusal(hosted(PRE_LAUNCH), ref)).toMatch(/--pre-launch-ref/);
    }
    for (const BOS_ENVIRONMENT of ['dev', 'staging', 'local']) {
      expect(refusal({ ...hosted(PRE_LAUNCH), BOS_ENVIRONMENT }, PRE_LAUNCH)).toMatch(
        /BOS_ENVIRONMENT must not be set/,
      );
    }
    expect(
      refusal(
        {
          ...hosted(PRE_LAUNCH),
          DATABASE_URL_READER: pooler('app_reader', 'z'.repeat(20)),
        },
        PRE_LAUNCH,
      ),
    ).toMatch(/DATABASE_URL_READER is not an address of the project/);
    expect(
      refusal(
        {
          ...hosted(PRE_LAUNCH),
          DATABASE_URL_AUTH: pooler('auth_service', 'zyxwvutsrqponmlkjihg'),
        },
        PRE_LAUNCH,
      ),
    ).toMatch(/DATABASE_URL_AUTH is not an address of the project/);
  });

  it('refuses any other host, a mix of local and remote, and an address it cannot read', () => {
    expect(
      refusal(
        {
          DATABASE_URL: 'postgres://app_user:pw@db.example.net:5432/postgres',
          DATABASE_URL_AUTH: 'postgres://auth_service:pw@db.example.net:5432/postgres',
          PRODUCTION_PROJECT_REF,
        },
        PRE_LAUNCH,
      ),
    ).toMatch(/not an address of the project/);
    expect(refusal({ ...local, DATABASE_URL_AUTH: pooler('auth_service', PRE_LAUNCH) })).toMatch(
      /Some database addresses/,
    );
    expect(refusal({ ...local, DATABASE_URL: 'not an address' })).toMatch(/cannot be read/);
  });

  it('needs the application and auth addresses', () => {
    expect(refusal({ DATABASE_URL: local.DATABASE_URL })).toMatch(/DATABASE_URL_AUTH is not set/);
    expect(refusal({})).toMatch(/DATABASE_URL is not set/);
  });

  it('refuses an address that names more than one host, or another one in its settings', () => {
    const listed = `postgresql://app_user.${PRE_LAUNCH}:pw@a.example.com,aws-0-ap-south-1.pooler.supabase.com:6543/postgres`;
    expect(refusal({ ...hosted(PRE_LAUNCH), DATABASE_URL: listed }, PRE_LAUNCH)).toMatch(
      /DATABASE_URL cannot be read as a database address with one host/,
    );
    expect(
      refusal({
        ...local,
        DATABASE_URL: 'postgres://app_user:pw@127.0.0.1,db.example.net/postgres',
      }),
    ).toMatch(/one host and no settings/);
  });

  it('refuses `?host=`, which sends the driver elsewhere, on this machine and hosted', () => {
    expect(
      refusal({ ...local, DATABASE_URL: `${local.DATABASE_URL}?host=db.example.net` }),
    ).toMatch(/no settings of its own/);
    const elsewhere = `${pooler('app_user', PRE_LAUNCH)}?host=db.example.net`;
    expect(refusal({ ...hosted(PRE_LAUNCH), DATABASE_URL: elsewhere }, PRE_LAUNCH)).toMatch(
      /no settings of its own/,
    );
  });

  it('refuses a links site that does not belong to the target', () => {
    expect(refusal({ ...local, BETTER_AUTH_URL: 'https://shaktiprime.com' })).toMatch(
      /BETTER_AUTH_URL is not on this machine/,
    );
    expect(refusal({ ...local, BETTER_AUTH_URL: undefined })).toMatch(/BETTER_AUTH_URL/);
    for (const site of [
      'http://localhost:3000',
      'https://www.shaktiprime.com',
      'http://shaktiprime.com',
      undefined,
    ]) {
      expect(refusal({ ...hosted(PRE_LAUNCH), BETTER_AUTH_URL: site }, PRE_LAUNCH)).toMatch(
        /BETTER_AUTH_URL must be https:/,
      );
    }
  });
});

describe('madeUpDataTarget', () => {
  const lines: string[] = [];
  const say = (line: string) => lines.push(line);

  it('asks a hosted database for its mark, and says the project and the mark before anything is written', async () => {
    lines.length = 0;
    const asked: string[] = [];
    const target = await madeUpDataTarget(hosted(PRE_LAUNCH), PRE_LAUNCH, say, {
      madeUpOnly: (url) => {
        asked.push(url);
        return Promise.resolve();
      },
      notLive: () => Promise.reject(new Error('asked for the go-live mark alone')),
    });
    expect(target).toEqual({ kind: 'hosted', projectRef: PRE_LAUNCH });
    expect(asked).toEqual([hosted(PRE_LAUNCH).DATABASE_URL]);
    expect(lines).toEqual([
      `target: the project ${PRE_LAUNCH}, whose database says: made-up data only`,
    ]);
  });

  it('refuses, and says nothing, when the database does not say so or cannot be asked', async () => {
    lines.length = 0;
    const ask: AskTheDatabase = {
      madeUpOnly: () => Promise.reject(new NotForMadeUpData('made-up data never goes there')),
      notLive: () => Promise.reject(new Error('asked for the go-live mark alone')),
    };
    await expect(madeUpDataTarget(hosted(PRE_LAUNCH), PRE_LAUNCH, say, ask)).rejects.toThrow(
      DemoTargetRefused,
    );
    expect(lines).toEqual([]);
    // Without a certificate no hosted database is even reached: no request is made here.
    await expect(madeUpDataTarget(hosted(PRE_LAUNCH), PRE_LAUNCH, say)).rejects.toThrow(
      /could not be asked/,
    );
  });

  // A database at an address of this machine may be production's own, through a tunnel, or a copy of
  // it: it is asked whether the group works in it, and nothing else, since no local one carries the
  // pre-launch mark.
  it('asks every database at an address of this machine whether the group works in it', async () => {
    lines.length = 0;
    const asked: string[] = [];
    const ask: AskTheDatabase = {
      madeUpOnly: () => Promise.reject(new Error('asked for the pre-launch mark')),
      notLive: (url) => {
        asked.push(url);
        return Promise.resolve();
      },
    };
    const tunnel = 'postgres://outbox_publisher:pw@127.0.0.1:6543/postgres';
    const env = { ...local, DATABASE_URL_OUTBOX: tunnel };
    expect(await madeUpDataTarget(env, undefined, say, ask)).toEqual({ kind: 'local' });
    // `localhost` and 127.0.0.1 can be two servers, so each is asked; the same one is asked once.
    expect(asked).toEqual([local.DATABASE_URL, local.DATABASE_URL_AUTH, tunnel]);
    expect(lines).toEqual(['target: the database on this machine']);
  });

  it('refuses one at an address of this machine that the group works in, or that cannot be asked', async () => {
    lines.length = 0;
    const tunnel = 'postgres://outbox_publisher:pw@127.0.0.1:6543/postgres';
    const ask: AskTheDatabase = {
      madeUpOnly: () => Promise.reject(new Error('asked for the pre-launch mark')),
      notLive: (url) =>
        url === tunnel
          ? Promise.reject(new NotForMadeUpData('the group works in it'))
          : Promise.resolve(),
    };
    await expect(
      madeUpDataTarget({ ...local, DATABASE_URL_OUTBOX: tunnel }, undefined, say, ask),
    ).rejects.toThrow(DemoTargetRefused);
    // Nothing listens on port 1.
    const nobody = 'postgres://app_user:pw@127.0.0.1:1/postgres';
    await expect(
      madeUpDataTarget({ ...local, DATABASE_URL: nobody }, undefined, say),
    ).rejects.toThrow(/could not be asked/);
    expect(lines).toEqual([]);
  });

  it('asks none at an address that is refused', async () => {
    const asked = () => Promise.reject(new Error('asked'));
    const ask: AskTheDatabase = { madeUpOnly: asked, notLive: asked };
    await expect(madeUpDataTarget(hosted(PRE_LAUNCH), undefined, say, ask)).rejects.toThrow(
      DemoTargetRefused,
    );
  });
});
