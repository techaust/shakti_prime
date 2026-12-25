import { STAFF_ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asMigrator, asPrincipal, closeDb, principalFor, testGstin } from '../../src/testing/index';

// Which other company of the group has a GSTIN (docs/05-database.md §3): one per company, and the
// one that has it named only to who may change a company for the whole group.

const { gstin } = testGstin('08');
const HOLDER = 4;
let before: { gstin: string | null; legal_name: string } | undefined;

const holder = (principal: Principal, asked = gstin, entity = 1) =>
  asPrincipal(principal, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select app.company_with_gstin(${asked}, ${entity}::smallint) as name`,
    )) as unknown as { name: string | null }[];
    return rows[0]?.name;
  });

/** The database's code for a refusal, or that it answered. */
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'answered';
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return (cause as { code?: string }).code ?? String(cause);
  }
}

beforeAll(async () => {
  [before] = await asMigrator(
    (m) => m<{ gstin: string | null; legal_name: string }[]>`
      select gstin, legal_name from entities where id = ${HOLDER}`,
  );
  await asMigrator((m) => m`update entities set gstin = ${gstin} where id = ${HOLDER}`);
});
afterAll(async () => {
  await asMigrator(
    (m) => m`update entities set gstin = ${before?.gstin ?? null} where id = ${HOLDER}`,
  );
  await closeDb();
});

describe('a GSTIN another company of the group has', () => {
  it('names that company to an Executive who acts for another one', async () => {
    const executive = principalFor('executive', [1]);
    await expect(holder(executive)).resolves.toBe(before?.legal_name);
    await expect(holder(executive, gstin, HOLDER)).resolves.toBeNull();
    await expect(holder(executive, testGstin('08').gstin)).resolves.toBeNull();
  });

  it('is told to no other role, nor to an agent or the workers', async () => {
    const others = STAFF_ROLE_KEYS.filter((role) => role !== 'executive');
    for (const role of [...others, 'agent:triage', 'system:workers'] as const) {
      expect(await codeOf(holder(principalFor(role, [1]))), role).toBe('42501');
    }
  });

  it('is kept by one company alone, whoever writes it', async () => {
    expect(
      await codeOf(asMigrator((m) => m`update entities set gstin = ${gstin} where id = 3`)),
    ).toBe('23505');
  });
});
