import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createLead } from '../../src/commands/crm/create-lead';
import { ingestLead } from '../../src/commands/crm/ingest-lead';
import { mergeCustomers, mergeLeads, unmergeCustomers } from '../../src/commands/crm/merges';
import {
  erasePrivacyRequest,
  logPrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { heldCommand, meets } from '../held-command';
import { seenNow } from './erasure-support';
import {
  alsoOn,
  ENTITY,
  forKnown,
  known,
  leadRow,
  nameOf,
  number,
  personOf,
  reasonOf,
  run,
  workers,
  type Known,
} from './lead-person-support';

/**
 * The person a lead names, where people and leads change customers (docs/runs/phase7/fu-lead-asker.md,
 * point 4): a join and its undoing move them together, a lead that stays without its person names
 * nobody, and a lead written while a join, an undoing or an erasure runs never names someone who is
 * not of its customer.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
beforeAll(async () => {
  exec = await createTestPrincipal('executive', [ENTITY]);
});

const one = (first: string) => known([{ name: nameOf(first), phone: number() }]);
const join = (kept: string, merged: string) =>
  run<{ id: string }>(exec, mergeCustomers, {
    entityId: ENTITY,
    keptAccountId: kept,
    mergedAccountId: merged,
  });
const undo = (mergeId: string) => run(exec, unmergeCustomers, { entityId: ENTITY, mergeId });
const ROOFTOP = 'residential_rooftop';

/** Every lead whose person is not on its customer; an erased lead keeps the link to nobody. */
async function strays(...accounts: string[]): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`
      select o.id from opportunities o
       where o.account_id = any (${accounts}::uuid[]) and o.contact_id is not null
         and not exists (select 1 from account_contacts ac
                          where ac.account_id = o.account_id and ac.contact_id = o.contact_id)`,
  );
  return rows.map((r) => r.id);
}

/** A customer with one person and that person's lead. */
async function withLead(first: string): Promise<Known & { person: string; lead: string }> {
  const k = await one(first);
  const person = k.people[0] ?? '';
  return { ...k, person, lead: (await forKnown(k.account, { contactId: person })).id };
}

describe('customers joined and parted again', () => {
  it('each lead keeps its person, joined and parted', async () => {
    const [kept, merged] = [await withLead('Ramesh'), await withLead('Suresh')];
    const { id } = await join(kept.account, merged.account);
    expect(await leadRow(merged.lead)).toEqual({ person: merged.person, account: kept.account });
    expect(await personOf(kept.lead)).toBe(kept.person);
    await undo(id);
    expect(await leadRow(merged.lead)).toEqual({ person: merged.person, account: merged.account });
    expect(await leadRow(kept.lead)).toEqual({ person: kept.person, account: kept.account });
  });

  it('a person who is on both keeps their leads on either', async () => {
    const [kept, merged] = [await withLead('Ramesh'), await withLead('Suresh')];
    await alsoOn(kept.account, merged.person);
    const { id } = await join(kept.account, merged.account);
    expect(await leadRow(merged.lead)).toEqual({ person: merged.person, account: kept.account });
    // Theirs still once they are parted, since they were on the kept customer before.
    const since = await forKnown(kept.account, { contactId: merged.person, pipelineKey: ROOFTOP });
    await undo(id);
    expect(await leadRow(merged.lead)).toEqual({ person: merged.person, account: merged.account });
    expect(await leadRow(since.id)).toEqual({ person: merged.person, account: kept.account });
  });

  it('a lead made since by a person who goes back stays, and names nobody', async () => {
    const [kept, merged] = [await withLead('Ramesh'), await withLead('Suresh')];
    const { id } = await join(kept.account, merged.account);
    const theirs = await forKnown(kept.account, { contactId: merged.person, pipelineKey: ROOFTOP });
    const own = await forKnown(kept.account, {
      contactId: kept.person,
      pipelineKey: 'commercial_epc',
    });
    await undo(id);
    expect(await leadRow(theirs.id)).toEqual({ person: null, account: kept.account });
    expect(await leadRow(own.id)).toEqual({ person: kept.person, account: kept.account });
    expect(await leadRow(merged.lead)).toEqual({ person: merged.person, account: merged.account });
    expect(await strays(kept.account, merged.account)).toEqual([]);
  });

  it('through a chain of joins every lead comes back with its person', async () => {
    const [a, b, c] = [await withLead('Asha'), await withLead('Bhanu'), await withLead('Chetan')];
    const first = await join(b.account, a.account);
    const second = await join(c.account, b.account);
    for (const x of [a, b, c]) {
      expect(await leadRow(x.lead)).toEqual({ person: x.person, account: c.account });
    }
    await undo(second.id);
    expect(await leadRow(a.lead)).toEqual({ person: a.person, account: b.account });
    await undo(first.id);
    for (const x of [a, b, c]) {
      expect(await leadRow(x.lead)).toEqual({ person: x.person, account: x.account });
    }
  });

  it('a lead that names nobody stays so', async () => {
    const [kept, merged] = [await one('Ramesh'), await withLead('Suresh')];
    await alsoOn(merged.account, (await one('Third')).people[0] ?? '');
    const unnamed = (await forKnown(merged.account, { pipelineKey: ROOFTOP })).id;
    expect(await personOf(unnamed)).toBeNull();
    const { id } = await join(kept.account, merged.account);
    expect(await personOf(unnamed)).toBeNull();
    await undo(id);
    expect(await leadRow(unnamed)).toEqual({ person: null, account: merged.account });
  });
});

describe('two leads of a customer joined', () => {
  it('each keeps its own person, the one that names nobody too', async () => {
    const k = await known([
      { name: nameOf('Ramesh'), phone: number() },
      { name: nameOf('Sita'), phone: number() },
    ]);
    const first = (await forKnown(k.account, { contactId: k.people[0] })).id;
    // Straight into the table: the form would attach a second enquiry to the first lead.
    const direct = async (person: string | null) => {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into opportunities (id, entity_id, account_id, contact_id, pipeline_id, stage_id, owner_id, created_by)
          select ${id}, entity_id, account_id, ${person}, pipeline_id, stage_id, owner_id, created_by
            from opportunities where id = ${first}`,
      );
      return id;
    };
    const [second, third] = [await direct(k.people[1] ?? ''), await direct(null)];
    for (const merged of [second, third]) {
      await run(exec, mergeLeads, {
        entityId: ENTITY,
        keptOpportunityId: first,
        mergedOpportunityId: merged,
      });
    }
    expect(await personOf(first)).toBe(k.people[0]);
    expect(await personOf(second)).toBe(k.people[1]);
    expect(await personOf(third)).toBeNull();
  });
});

describe('at the same moment', () => {
  const lead = (account: string, contactId: string) => ({
    entityId: ENTITY,
    pipelineKey: ROOFTOP,
    existingAccountId: account,
    contactId,
  });
  const arrival = (phone: string) => ({
    entityId: ENTITY,
    channel: 'missed_call',
    pipelineKey: ROOFTOP,
    externalId: newId(),
    contact: { phone },
  });
  const merge = (kept: string, merged: string) => ({
    entityId: ENTITY,
    keptAccountId: kept,
    mergedAccountId: merged,
  });

  it('a lead typed in while its customer is joined into another waits, and is refused', async () => {
    const [kept, merged] = [await one('Ramesh'), await one('Suresh')];
    const met = await meets(
      await heldCommand(exec, mergeCustomers, merge(kept.account, merged.account)),
      () => run(exec, createLead, lead(merged.account, merged.people[0] ?? '')),
    );
    expect(met).toMatchObject({ waited: true, refused: 'account_missing' });
    expect(await strays(kept.account, merged.account)).toEqual([]);
  });

  it('a lead typed in first goes with its person into the join that waited', async () => {
    const [kept, merged] = [await one('Ramesh'), await one('Suresh')];
    const met = await meets(
      await heldCommand<{ id: string }>(
        exec,
        createLead,
        lead(merged.account, merged.people[0] ?? ''),
      ),
      () => run<{ id: string }>(exec, mergeCustomers, merge(kept.account, merged.account)),
    );
    expect(met.waited).toBe(true);
    expect(await leadRow(met.held.id)).toEqual({ person: merged.people[0], account: kept.account });
    await undo(met.other?.id ?? '');
    expect(await leadRow(met.held.id)).toEqual({
      person: merged.people[0],
      account: merged.account,
    });
  });

  // One person has the number, and a family has it, whose lead names nobody and so is not held back
  // by its person having gone.
  it.each([1, 2])(
    'a call that arrives during a join makes no lead on the customer joined away, and one tried again finds the kept (%i with the number)',
    async (holders) => {
      const phone = number();
      const kept = await one('Ramesh');
      const merged = await known(
        ['Suresh', 'Sita'].slice(0, holders).map((name) => ({ name: nameOf(name), phone })),
      );
      const input = arrival(phone);
      const met = await meets(
        await heldCommand(exec, mergeCustomers, merge(kept.account, merged.account)),
        () => run(workers(), ingestLead, input),
      );
      expect(met.waited).toBe(true);
      expect(met.other).toBeUndefined();
      const again = await run<{ leadId: string }>(workers(), ingestLead, input);
      expect(await leadRow(again.leadId)).toEqual({
        person: holders === 1 ? merged.people[0] : null,
        account: kept.account,
      });
      const [left] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from opportunities where account_id = ${merged.account}`,
      );
      expect(left?.n).toBe(0);
    },
  );

  it('a lead by a person who goes back, made while the join is undone, names nobody or is refused', async () => {
    const [kept, merged] = [await withLead('Ramesh'), await withLead('Suresh')];
    const { id } = await join(kept.account, merged.account);
    const met = await meets(
      await heldCommand(exec, unmergeCustomers, { entityId: ENTITY, mergeId: id }),
      () => run(exec, createLead, lead(kept.account, merged.person)),
    );
    expect(met).toMatchObject({ waited: true, refused: 'contact_missing' });
    // The other order: the lead first, then the undoing.
    const second = await join(kept.account, merged.account);
    const first = await meets(
      await heldCommand<{ id: string }>(exec, createLead, lead(kept.account, merged.person)),
      () => undo(second.id),
    );
    expect(first.waited).toBe(true);
    expect(first.refused).toBeUndefined();
    expect(await leadRow(first.held.id)).toEqual({ person: null, account: kept.account });
    expect(await strays(kept.account, merged.account)).toEqual([]);
  });

  it('a lead of a person who is erased meanwhile is refused, and one made first is erased once the question counts it', async () => {
    const family = async () =>
      known([
        { name: nameOf('Ramesh'), phone: number() },
        { name: nameOf('Sita'), phone: number() },
      ]);
    const requestFor = async (person: string) => {
      const made = await run<{ id: string }>(exec, logPrivacyRequest, {
        entityId: ENTITY,
        kind: 'erasure',
        subject: { kind: 'contact', id: person },
        receivedOn: '2026-11-25',
        details: 'Asked by letter',
      });
      await run(exec, startPrivacyRequest, { entityId: ENTITY, requestId: made.id });
      return {
        entityId: ENTITY,
        requestId: made.id,
        confirm: true,
        seen: await seenNow(made.id, exec),
      };
    };
    const k = await family();
    const sita = k.people[1] ?? '';
    const met = await meets(
      await heldCommand(exec, erasePrivacyRequest, await requestFor(sita)),
      () => run(exec, createLead, lead(k.account, sita)),
    );
    expect(met).toMatchObject({ waited: true, refused: 'contact_missing' });

    const other = await family();
    const asker = other.people[1] ?? '';
    const request = await requestFor(asker);
    const first = await meets(
      await heldCommand<{ id: string }>(exec, createLead, lead(other.account, asker)),
      () => run(exec, erasePrivacyRequest, request),
    );
    // The lead is new since the last question, so nothing is erased until it is asked again.
    expect(first).toMatchObject({ waited: true, refused: 'privacy_erasure_changed' });
    await run(exec, erasePrivacyRequest, {
      ...request,
      seen: await seenNow(request.requestId, exec),
    });
    const [row] = await asMigrator(
      (m) => m<{ gone: boolean; person: string | null }[]>`
        select anonymised_at is not null as gone, contact_id as person
          from opportunities where id = ${first.held.id}`,
    );
    expect(row).toEqual({ gone: true, person: asker });
  });

  it('two calls from one new number make one customer, and one person is on both leads', async () => {
    const phone = number();
    const met = await meets(
      await heldCommand<{ leadId: string; accountId: string; contactId: string }>(
        workers(),
        ingestLead,
        arrival(phone),
      ),
      () =>
        run<{ leadId: string; accountId: string }>(workers(), ingestLead, {
          ...arrival(phone),
          pipelineKey: 'farmer_pumps',
        }),
    );
    expect(met.waited).toBe(true);
    expect(met.other?.accountId).toBe(met.held.accountId);
    expect(await personOf(met.held.leadId)).toBe(met.held.contactId);
    expect(await personOf(met.other?.leadId ?? '')).toBe(met.held.contactId);
  });
});

it('a stranger named on a customer is refused before anything is written', async () => {
  const [k, stranger] = [await one('Ramesh'), await one('Mohan')];
  expect(await reasonOf(forKnown(k.account, { contactId: stranger.people[0] }))).toBe(
    'contact_missing',
  );
  expect(await strays(k.account, stranger.account)).toEqual([]);
});
