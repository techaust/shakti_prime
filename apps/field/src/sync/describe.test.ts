import { describeConflict } from './describe';

// What the Conflicts screen shows of a site edit the office kept fields of (ADR 0012): the kept
// fields first, the address included, then the person's other changes, never a field they did
// not change.

const at = '2026-11-28T06:00:00.000Z';
const server = {
  accountId: '01990000-0000-7000-8000-000000000f01',
  type: 'rooftop',
  village: 'Theirs',
  tehsil: null,
  district: 'Ajmer',
  pin: '305801',
  stateCode: '08',
  lat: 26.5,
  lng: 74.85,
  archived: false,
};

describe('a site edit the office kept fields of', () => {
  it('shows the kept fields first, the address included, then the other changes', () => {
    const view = describeConflict({
      name: 'crm.site.upsert',
      status: 'conflict',
      reason: 'field_newer_on_server',
      input: {
        type: 'borewell',
        village: 'Mine',
        address: 'Near the old well',
        pin: '305802',
        editedAt: { village: at, address: at, pin: at },
      },
      server,
      kept: ['village', 'address'],
    });
    expect(view.rows).toEqual([
      {
        label: 'conflicts.fields.address',
        mine: { text: 'Near the old well' },
        office: { key: 'conflicts.notOnPhone' },
      },
      { label: 'conflicts.fields.village', mine: { text: 'Mine' }, office: { text: 'Theirs' } },
      { label: 'conflicts.fields.pin', mine: { text: '305802' }, office: { text: '305801' } },
    ]);
    expect(view.canSendAgain).toBe(true);
  });
});
