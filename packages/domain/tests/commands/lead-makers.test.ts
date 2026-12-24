import { INGEST_CHANNELS, IdSchema, newId, type IngestChannel } from '@shakti/contracts';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineCommand } from '../../src/command/define-command';
import { recordInboundCall } from '../../src/commands/calls/inbound-calls';
import { takeEnquiry } from '../../src/commands/crm/take-enquiry';
import { createLead } from '../../src/commands/crm/create-lead';
import { commitLeadBatch } from '../../src/imports/commit-leads';
import { importRowKey } from '../../src/imports/row-key';
import {
  arrives,
  auditOf,
  ENTITY,
  forKnown,
  gm,
  known,
  leadRow,
  nameOf,
  number,
  run,
  typed,
  workers,
} from './lead-person-support';

/**
 * Each way of `LEAD_MAKERS` run once with somebody new (docs/runs/phase7/fu-lead-asker.md, point
 * 3): the lead names the contact made with it. The channels are the contract's own list, so a new
 * one does not compile without its case.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

/** The people of a lead's customer, whom a way that makes a new one has just made. */
async function madeWith(lead: string): Promise<{ person: string | null; people: string[] }> {
  const row = await leadRow(lead);
  const people = await asMigrator(
    (m) => m<{ id: string }[]>`
      select contact_id as id from account_contacts where account_id = ${row.account}`,
  );
  return { person: row.person, people: people.map((p) => p.id) };
}

const newcomer = () => ({ name: nameOf('Newcomer'), phone: number() });

/** How each channel's lead comes: with a name, or with none. */
const BY_CHANNEL: Record<IngestChannel, () => { name?: string; phone: string }> = {
  meta_ads: newcomer,
  google_ads: newcomer,
  website: newcomer,
  whatsapp: () => ({ phone: number() }),
  ivr: () => ({ phone: number() }),
  missed_call: () => ({ phone: number() }),
};

const Rows = z
  .object({ rows: z.array(z.object({ rowNo: z.number(), input: z.unknown() })) })
  .strict();
const Ids = z.array(IdSchema);
const LEAD_WRITE = [
  { permission: 'crm.lead.write', minScope: 'own' },
  { permission: 'crm.account.write', minScope: 'own' },
] as const;
const shared = {
  permission: 'imports.write',
  minScope: 'entity',
  alsoRequires: LEAD_WRITE,
  auditFields: [],
  input: Rows,
  output: Ids,
} as const;
/** An import's batch, and its rows one by one, as `imports.job.commit_batch` runs them. */
const batch = defineCommand({
  ...shared,
  name: 'test.lead_makers.batch',
  handler: async (ctx, input) =>
    (await commitLeadBatch(ctx, ctx.tx, newId(), input.rows)).map((m) => m.id),
});
const alone = defineCommand({
  ...shared,
  name: 'test.lead_makers.alone',
  async handler(ctx, input) {
    const job = newId();
    const ids: string[] = [];
    for (const row of input.rows) {
      const options = {
        idempotencyKey: importRowKey(job, row.rowNo),
        auditedByCaller: true,
        inImportBatch: true,
      };
      ids.push((await ctx.run(createLead, row.input, options)).id);
    }
    return ids;
  },
});

/** The paths of the source's two statements. */
const BY_HAND: Record<string, () => Promise<string[]>> = {
  'New lead, for a new customer': async () => [(await typed(newcomer())).id],
  'the enquiry form, for a new customer': async () => [
    (
      await run<{ id: string }>(await gm(), takeEnquiry, {
        entityId: ENTITY,
        pipelineKey: 'farmer_pumps',
        contact: newcomer(),
        account: { type: 'farm' },
      })
    ).id,
  ],
  'New lead, for a customer the group knows': async () => [
    (await forKnown((await known([newcomer()])).account)).id,
  ],
  'an import batch': async () => run<string[]>(await gm(), batch, { rows: fileRows() }),
  'import rows that go alone': async () => run<string[]>(await gm(), alone, { rows: fileRows() }),
};
const fileRows = () =>
  [2, 3].map((rowNo) => ({
    rowNo,
    input: {
      entityId: ENTITY,
      pipelineKey: 'farmer_pumps',
      contact: newcomer(),
      account: { type: 'farm' },
    },
  }));

describe('a lead made with its customer names the person made with it', () => {
  it.each(Object.entries(BY_HAND))('%s', async (_way, make) => {
    for (const lead of await make()) {
      const { person, people } = await madeWith(lead);
      expect(people).toHaveLength(1);
      expect(person).toBe(people[0]);
    }
  });

  it.each(INGEST_CHANNELS)('%s', async (channel) => {
    const out = await arrives(channel, BY_CHANNEL[channel]());
    expect(out.outcome).toBe('created');
    const { person, people } = await madeWith(out.leadId);
    expect(people).toEqual([out.contactId]);
    expect(person).toBe(out.contactId);
    // The audit row says who by the id alone.
    const row = await auditOf(out.leadId, 'crm.lead.ingest');
    expect(row.after.contactId).toBe(person);
  });

  it('a missed call, recorded with its call', async () => {
    const out = await run<{ leadId: string }>(workers(), recordInboundCall, {
      entityId: ENTITY,
      series: 'missed_call',
      callSid: `asker${newId().replaceAll('-', '')}`,
      from: number(),
    });
    const { person, people } = await madeWith(out.leadId);
    expect(person).toBe(people[0]);
  });
});
