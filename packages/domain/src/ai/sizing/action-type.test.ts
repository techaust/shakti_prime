import { describe, expect, it } from 'vitest';
import {
  AGENT_ACTION_TYPES,
  applyEdits,
  automaticAvailable,
  editableFields,
  startingAutonomy,
  summaryFields,
  wasEdited,
} from '../action-types';
import { reversalOf } from '../reversals';
import { SIZING_ACTION_TYPE } from './run-sizing';

// The Sizing & Quote agent's action type (AG1, design points 6, 7 and 9): `sales.quote.create`, about
// the lead, its scheme shown, its lines and scheme open to a person's edit, Automatic only with the
// withdraw as its undo, starting at Suggest.

const type = AGENT_ACTION_TYPES[SIZING_ACTION_TYPE];
if (type === undefined) throw new Error('sales.quote.create is an action type');
const ITEM = '01990000-0000-7000-8000-00000000b012';
const KIT = '01990000-0000-7000-8000-00000000b020';
const OTHER = '01990000-0000-7000-8000-00000000b014';
const proposed = {
  entityId: 1,
  opportunityId: '01990000-0000-7000-8000-00000000b001',
  scheme: 'none',
  sizingId: '01990000-0000-7000-8000-00000000b002',
  lines: [
    { itemId: ITEM, qty: '5', worksContract: false },
    { kitId: KIT, qty: '1', worksContract: false },
  ],
};

describe('the sizing action type', () => {
  it('is the quote command, for the Sizing & Quote agent, about the lead, starting at Suggest', () => {
    expect(type.command?.name).toBe('sales.quote.create');
    expect(type.agents).toEqual(['agent:sizing']);
    expect([type.subjectType, type.subjectKey]).toEqual(['opportunity', 'opportunityId']);
    expect(type.assigneeKey).toBeUndefined();
    expect(type.input.safeParse(proposed).success).toBe(true);
    expect(startingAutonomy('agent:sizing')).toBe('suggest');
  });

  it('runs on its own only with the withdraw as its undo', () => {
    expect(automaticAvailable(type)).toBe(true);
    expect(reversalOf(SIZING_ACTION_TYPE)).toEqual({
      resultKey: 'id',
      reversedBy: 'sales.quote.withdraw',
      requirement: { permission: 'sales.quote.send', minScope: 'own' },
    });
  });

  it('shows the scheme, and the lines and scheme a person may change', () => {
    expect(summaryFields(type, proposed, new Map())).toEqual([
      { name: 'scheme', kind: 'code', value: 'none', label: null },
    ]);
    expect(editableFields(type, proposed)).toEqual([
      {
        name: 'lines',
        kind: 'quote_lines',
        value: JSON.stringify(proposed.lines),
        maxLength: null,
      },
      {
        name: 'scheme',
        kind: 'choice',
        value: 'none',
        maxLength: null,
        options: ['none', 'pm_surya_ghar', 'pm_kusum'],
      },
    ]);
  });
});

describe('editing a proposed quote', () => {
  it('takes lines as JSON quote lines and a scheme of the list', () => {
    const lines = [{ itemId: OTHER, qty: '2' }];
    expect(
      applyEdits(type, proposed, { lines: JSON.stringify(lines), scheme: 'pm_surya_ghar' }),
    ).toEqual({
      ...proposed,
      scheme: 'pm_surya_ghar',
      lines: [{ itemId: OTHER, qty: '2', worksContract: false }],
    });
  });

  it('refuses lines that are not quote lines, a price on a line, and a scheme off the list', () => {
    for (const lines of [
      'not json',
      '[]',
      '{}',
      JSON.stringify([{ itemId: OTHER, qty: '0' }]),
      JSON.stringify([{ itemId: OTHER, kitId: KIT, qty: '1' }]),
      JSON.stringify([{ itemId: OTHER, qty: '1', price: '100.00' }]),
      '',
    ]) {
      expect(() => applyEdits(type, proposed, { lines }), lines).toThrow(
        expect.objectContaining({ code: 'validation_failed' }) as Error,
      );
    }
    expect(() => applyEdits(type, proposed, { scheme: 'free' })).toThrow(
      expect.objectContaining({ code: 'validation_failed' }) as Error,
    );
    expect(() => applyEdits(type, proposed, { sizingId: OTHER })).toThrow(
      expect.objectContaining({
        details: expect.objectContaining({ reason: 'agent_field_not_editable' }) as unknown,
      }) as Error,
    );
  });

  it('counts the same lines in another order or written another way as unedited', () => {
    const same = JSON.stringify([
      { kitId: KIT, qty: '1.000' },
      { itemId: ITEM, qty: '5', worksContract: false },
    ]);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, { lines: same }))).toBe(false);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, { scheme: 'none' }))).toBe(false);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, {}))).toBe(false);
  });

  it('counts a changed quantity, item, works contract mark or scheme as edited', () => {
    for (const lines of [
      [
        { kitId: KIT, qty: '1' },
        { itemId: ITEM, qty: '6' },
      ],
      [
        { kitId: KIT, qty: '1' },
        { itemId: OTHER, qty: '5' },
      ],
      [
        { kitId: KIT, qty: '1' },
        { itemId: ITEM, qty: '5', worksContract: true },
      ],
      [{ itemId: ITEM, qty: '5' }],
      [
        { kitId: KIT, qty: '1' },
        { itemId: ITEM, qty: '5' },
        { itemId: OTHER, qty: '1' },
      ],
    ]) {
      const decided = applyEdits(type, proposed, { lines: JSON.stringify(lines) });
      expect(wasEdited(type, proposed, decided), JSON.stringify(lines)).toBe(true);
    }
    expect(wasEdited(type, proposed, applyEdits(type, proposed, { scheme: 'pm_surya_ghar' }))).toBe(
      true,
    );
  });
});
