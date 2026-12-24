import { describe, expect, it } from 'vitest';
import { sqlUse } from './sql-writes';

describe('sqlUse', () => {
  it.each([
    ['insert into public.lead_sources (id) values (1)', ['lead_sources']],
    ['UPDATE only "public"."lead_sources" set name = 1', ['lead_sources']],
    ['delete\n  -- a note\n  from /* and /* one */ inside */ "lead_sources"', ['lead_sources']],
    ['truncate table price_tiers, public.lead_sources', ['price_tiers', 'lead_sources']],
    ['merge into app.scope s using x on true when matched then update set a = 1', ['app.scope']],
    ['with a as (update tasks set b = 1 returning id) select id from a', ['tasks']],
    ['insert into tags (id) values (1) on conflict (id) do update set name = 1', ['tags']],
    ['begin atomic insert into tags (id) values (1); end', ['tags']],
  ])('finds what is written: %s', (text, tables) => {
    expect(sqlUse(text)).toMatchObject({ tables, unread: [] });
  });

  it.each([
    'select id from tasks for update',
    'select id from tasks for no key update of tasks',
    "select 'insert into tasks' as note, $x$ delete from tasks $x$ as other",
    '-- update tasks\n/* delete from tasks */ select 1',
  ])('finds no write: %s', (text) => {
    expect(sqlUse(text)).toMatchObject({ tables: [], unread: [] });
  });

  it('reports a write whose table is no name', () => {
    expect(sqlUse('update $1 set name = 2').unread).toHaveLength(1);
    expect(sqlUse('delete from ? where id = 1').unread).toHaveLength(1);
  });

  it('finds the functions a text calls, never those a comment or a string names', () => {
    expect(
      sqlUse("select app.one(app.two(1)), three() -- app.four()\n, 'app.five()'").calls,
    ).toEqual(['app.one', 'app.two', 'three']);
  });
});
