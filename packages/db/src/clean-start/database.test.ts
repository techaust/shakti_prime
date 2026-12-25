import { describe, expect, it } from 'vitest';
import { assertOneSession, compareLocks, untilNone } from './database';
import { APP_SCHEMAS } from '../app-schemas';
import { KEPT_SCHEMAS, madeByMigrations, migrationTexts } from './known';

describe('assertOneSession', () => {
  it('holds only when every transaction had the same session', () => {
    expect(() => {
      assertOneSession([71, 71, 71]);
    }).not.toThrow();
    // What a transaction pooler on any port gives, and an answer that is missing.
    for (const sessions of [[71, 72, 71], [71, 71, 72], [71], []]) {
      expect(() => {
        assertOneSession(sessions);
      }).toThrow('another session for each step');
    }
  });
});

describe('compareLocks', () => {
  it('refuses when the server plans for fewer, and says what to raise to what', () => {
    expect(() => {
      compareLocks(3000, 64, 60);
    }).not.toThrow();
    expect(() => {
      compareLocks(3000, 64, 30);
    }).toThrow('max_locks_per_transaction from 64 to 100');
  });
});

describe('untilNone', () => {
  it('goes on once no session is open, and refuses when one stays open', async () => {
    const left = [2, 1, 0];
    await untilNone(() => Promise.resolve(left.shift() ?? 0), 5, 0);
    expect(left).toEqual([]);
    await expect(untilNone(() => Promise.resolve(1), 3, 0)).rejects.toMatchObject({
      code: 'logins-open',
    });
  });
});

describe('the schemas', () => {
  it('that any migration makes, on a hosted project alone too, are emptied or kept, by name', () => {
    const made = migrationTexts().flatMap((text) =>
      [
        ...text
          .replace(/--[^\n]*/g, '')
          .matchAll(/create\s+schema\s+(?:if\s+not\s+exists\s+)?"?(\w+)/gi),
      ].map(([, name = '']) => name),
    );
    expect(made).toContain('bos_realtime');
    const known: readonly string[] = [...APP_SCHEMAS, ...KEPT_SCHEMAS];
    expect(made.filter((name) => !known.includes(name))).toEqual([]);
  });

  /** What a migration does only where something of Supabase's stands: the rehearsal has them all. */
  it('and no migration asks for a thing of Supabase’s that the rehearsal does not have', () => {
    const asked = migrationTexts().flatMap((text) =>
      [
        ...text
          .replace(/--[^\n]*/g, '')
          .matchAll(/to_reg(?:class|procedure|proc|type|namespace|role)\(\s*'([^']+)'/gi),
      ].map(([, name = '']) => name),
    );
    expect([...new Set(asked)].sort()).toEqual([
      'realtime.messages',
      'realtime.send(jsonb,text,text,boolean)',
    ]);
  });
});

describe('madeByMigrations', () => {
  it('reads each way a migration makes a thing by name, and nothing in a comment', () => {
    const made = madeByMigrations([
      `CREATE TABLE "quotes" ("id" uuid);
       create or replace function app.lead_ok(id uuid) returns boolean;
       create table if not exists audit_archive.kept (id int);
       create materialized view "app"."totals" as select 1;
       -- create table never_made (id int);
       select cron.schedule('nightly', '0 3 * * *', 'select 1');`,
    ]);
    expect([...made].sort()).toEqual([
      'app.lead_ok',
      'app.totals',
      'audit_archive.kept',
      'drizzle.__drizzle_migrations',
      'job nightly',
      'public.quotes',
    ]);
  });
});
