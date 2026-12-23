import { describe, expect, it } from 'vitest';
import { judge, type Verdict } from './policy-logic';

/** Texts as PostgreSQL prints them; the company of the row is not in the request. */
const COMPANY = '(entity_id = ANY (( SELECT app.entity_ids() AS entity_ids)::integer[]))';
const PERMISSION = "( SELECT app.has_perm('crm.lead.assign:all'::text) AS has_perm)";
const refused = (text: string, readable: string[] = []) =>
  judge(text, {
    condition: (c): Verdict =>
      /^(\w+\.)?entity_id = ANY\(app\.entity_ids\(\)\)$/.test(c) ? 'false' : 'open',
    reads: (table) => (readable.includes(table) ? 'open' : 'false'),
  }) === 'false';

describe('a policy whose company is refused', () => {
  it.each([
    ['the company alone', COMPANY],
    ['the company and a permission', `(${COMPANY} AND ${PERMISSION})`],
    ['the company in both arms', `((${COMPANY} AND ${PERMISSION}) OR (${COMPANY} AND (id > 0)))`],
    ['the company in a sub-select', `( SELECT (${COMPANY} AND true))`],
    ['every branch of a case', `CASE WHEN (kind = 'user'::text) THEN ${COMPANY} ELSE false END`],
    [
      'a parent row nobody may read',
      '(EXISTS ( SELECT 1 FROM projects p WHERE (p.id = project_milestones.project_id)))',
    ],
    [
      'a parent of a refused company',
      `(EXISTS ( SELECT 1 FROM projects p WHERE ((p.id = m.project_id) AND (p.entity_id = ANY (( SELECT app.entity_ids() AS entity_ids)::integer[])))))`,
      ['projects'],
    ],
    ['a key found in no row', '(project_id IN ( SELECT p.id FROM projects p))'],
  ])('is refused: %s', (_name, text, readable: string[] = []) => {
    expect(refused(text, readable)).toBe(true);
  });

  it.each([
    ['the company or a permission', `(${COMPANY} OR ${PERMISSION})`],
    ['a permission alone', PERMISSION],
    ['one arm without the company', `((${COMPANY} AND ${PERMISSION}) OR (id > 0))`],
    [
      'a branch without the company',
      `CASE WHEN (kind = 'user'::text) THEN true ELSE ${COMPANY} END`,
    ],
    ['the company turned round', `(NOT ${COMPANY})`],
    ['the company inside a function', `COALESCE(${COMPANY}, true)`],
    ['the company in a string', "(name = 'entity_id = ANY (app.entity_ids())'::text)"],
    [
      'a parent row anyone may read',
      '(EXISTS ( SELECT 1 FROM items i WHERE (i.id = kits.item_id)))',
      ['items'],
    ],
    [
      'a sub-select with no tie to the row',
      `(EXISTS ( SELECT 1 FROM projects p WHERE (p.entity_id = ANY (( SELECT app.entity_ids() AS entity_ids)::integer[]))))`,
      ['projects'],
    ],
  ])('is open: %s', (_name, text, readable: string[] = []) => {
    expect(refused(text, readable)).toBe(false);
  });
});
