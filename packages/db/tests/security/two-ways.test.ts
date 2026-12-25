import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  closeDb,
  emptied,
  emptiedBy,
  ONE_PLACE,
  ONE_PLACE_TABLES,
  ONE_WAY_ONLY,
  oneWayOnly,
  sqlUse,
  TWO_WAYS,
  type Way,
} from '../../src/testing';

afterAll(closeDb);

/**
 * A person's records go two ways: an erasure somebody asked for and the clean-up of customers gone
 * quiet. What the assistants wrote and what was said on WhatsApp both empty in one place, and all
 * the rest is compared here, read from the functions as the database holds them: a table or a
 * column given to one way alone fails until the other has it, or `ONE_WAY_ONLY` says why not.
 */

let bodies: Map<string, string>;
beforeAll(async () => {
  const rows = await asMigrator(
    (m) => m<{ name: string; body: string }[]>`
      select n.nspname || '.' || p.proname as name, p.prosrc as body
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app' and p.prokind = 'f'`,
  );
  bodies = new Map(rows.map((r) => [r.name, r.body]));
});

const WAYS = Object.keys(TWO_WAYS) as Way[];
const declared = (way: Way) => Object.keys(ONE_WAY_ONLY[way]).sort();
const bodyOf = (name: string): string => {
  const body = bodies.get(name);
  if (body === undefined) throw new Error(`${name} is not in the database`);
  return body;
};
/** The functions as they would stand with one more statement at the end of this one. */
const with_ = (name: string, statement: string) => {
  const body = bodyOf(name);
  const end = body.lastIndexOf('\nend');
  return new Map(bodies).set(name, `${body.slice(0, end)}\n  ${statement}${body.slice(end)}`);
};

describe('the erasure asked for and the clean-up', () => {
  it('empty the same tables and columns, but for those that say why not', () => {
    const only = oneWayOnly(bodies);
    for (const way of WAYS) {
      expect(only[way], `add it to the other way too, or to ONE_WAY_ONLY.${way}`).toEqual(
        declared(way),
      );
    }
    // The list is read whole: what everybody expects to go is on it, both ways.
    for (const way of WAYS) {
      const all = [...emptiedBy(TWO_WAYS[way], bodies).keys()];
      expect(all).toEqual(
        expect.arrayContaining([
          'accounts.name',
          'activities (rows)',
          'agent_actions.decided_input_json',
          'agent_actions.input_json',
          'agent_run_traces (rows)',
          'audit_logs.input_json',
          'contact_phones (rows)',
          'documents (rows)',
          'files.name',
          'inbox_items.note',
          'whatsapp_messages.body_masked',
          'whatsapp_messages.media_summary',
          'whatsapp_messages.template_params',
          'whatsapp_threads.wa_id',
        ]),
      );
    }
  });

  it.each(WAYS)('fails when only the %s is given something new to empty', (way) => {
    for (const [statement, what] of [
      ['update public.whatsapp_messages x set sent_by = null;', 'whatsapp_messages.sent_by'],
      ['delete from public.agent_runs r where r.id = v_run;', 'agent_runs (rows)'],
    ] as const) {
      const only = oneWayOnly(with_(TWO_WAYS[way], statement));
      expect(only[way]).toEqual([...declared(way), what].sort());
      const other = way === 'erasure' ? 'cleanUp' : 'erasure';
      expect(only[other]).toEqual(declared(other));
      // Given in the one place, both ways have it.
      const both = oneWayOnly(with_(ONE_PLACE, statement));
      for (const w of WAYS) expect(both[w]).toEqual(declared(w));
    }
  });

  it('empty what the assistants wrote and what was said on WhatsApp in one place', () => {
    for (const way of WAYS) {
      const name = TWO_WAYS[way];
      expect(sqlUse(bodyOf(name)).calls.filter((c) => c === ONE_PLACE)).toHaveLength(1);
      const found = emptiedBy(name, bodies);
      for (const table of ONE_PLACE_TABLES) {
        const by = [...found].filter(([what]) => what.startsWith(table));
        expect(by.length).toBeGreaterThan(1);
        expect([...new Set(by.flatMap(([, functions]) => functions))]).toEqual([ONE_PLACE]);
      }
    }
  });

  it('empty a chat with no customer, of which no lead tells the clean-up, as they do any other', () => {
    const chats = [
      ...ONE_PLACE_TABLES,
      'agent_run_traces',
      'document_intakes',
      'files',
      'visit_offers',
      'whatsapp_threads',
    ];
    const ofAChat = (name: string) =>
      [...emptiedBy(name, bodies).keys()]
        .filter((what) => chats.some((t) => what.startsWith(`${t}.`) || what.startsWith(`${t} `)))
        .sort();
    const alone = ofAChat('app.anonymise_stale_chats');
    expect(alone).toEqual(ofAChat(TWO_WAYS.cleanUp));
    expect(alone.length).toBeGreaterThan(chats.length);
    expect(
      sqlUse(bodyOf('app.anonymise_stale_chats')).calls.filter((c) => c === ONE_PLACE),
    ).toHaveLength(1);
  });
});

describe('emptied', () => {
  it('reads each column set and each table deleted from, and nothing else', () => {
    expect(
      emptied(`
        -- update public.notes set gone = null
        update public.a x set one = null, two = coalesce(x.two, f(1, 2)),
               three = case when x.k then array[1, 2] else x.three end, "Four" = 'set five = 1'
         where x.id = 1;
        delete from only_here where id = 2;
        select 1 from public.b for update;
        insert into public.c (id) values (1) on conflict (id) do update set d = 1;
        update app.e set f = f - 'g' from public.h where h.id = e.id`),
    ).toEqual(['a.one', 'a.two', 'a.three', 'a.Four', 'only_here (rows)', 'app.e.f']);
  });
});
