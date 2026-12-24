import { describe, expect, it } from 'vitest';
import { assertOneSession } from './database';
import { madeByMigrations } from './known';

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
