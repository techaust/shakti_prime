import { t } from '../i18n';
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
    // The two the office kept are the person's to choose; the PIN went in.
    expect(view.rows.map((r) => [r.field, r.asked, r.mineAt])).toEqual([
      ['address', true, at],
      ['village', true, at],
      ['pin', false, at],
    ]);
    expect(view.rows.map(({ label, mine, office }) => ({ label, mine, office }))).toEqual([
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

describe('a step the office moved first', () => {
  const step = (state: string) =>
    describeConflict({
      name: 'projects.milestone.complete',
      status: 'conflict',
      reason: 'state_changed',
      input: {},
      server: { state },
    });

  it('already done says so, with no two sides that read the same', () => {
    expect(step('done')).toMatchObject({ why: 'conflicts.reasons.step_already_done', rows: [] });
  });

  it('skipped still shows both sides', () => {
    expect(step('skipped')).toMatchObject({
      why: 'conflicts.reasons.state_changed',
      rows: [
        { mine: { key: 'conflicts.states.done' }, office: { key: 'conflicts.states.skipped' } },
      ],
    });
  });
});

describe('a check-in or a claim the office refused', () => {
  const refused = (name: string, input: Record<string, unknown>, reason: string) =>
    describeConflict({ name, status: 'rejected', reason, input, server: null });

  it('says which it was, and why', () => {
    const checkIn = 'hr.attendance.check_in';
    for (const [type, title] of [
      ['office_in', 'checkIn'],
      ['site_in', 'checkIn'],
      ['office_out', 'checkOut'],
      ['site_out', 'checkOut'],
    ] as const) {
      expect(refused(checkIn, { type }, 'attendance_visit_missing')).toMatchObject({
        title: `conflicts.commands.${title}`,
        why: 'conflicts.refused.attendance_visit_missing',
      });
    }
    for (const [name, title, why] of [
      ['finance.expense.claim.create', 'saveClaim', 'expense_receipt_missing'],
      ['finance.expense.claim.update', 'saveClaim', 'expense_change_receipt_missing'],
      ['finance.expense.claim.submit', 'sendClaim', 'expense_receipt_missing'],
    ] as const) {
      expect(refused(name, {}, 'expense_receipt_missing')).toMatchObject({
        title: `conflicts.commands.${title}`,
        why: `conflicts.refused.${why}`,
      });
    }
  });

  it('asks only for what the person can still do with the claim', () => {
    const says = (command: string, reason: string) =>
      t(refused(`finance.expense.claim.${command}`, {}, reason).why);
    // Said over the button that opens it and on the claim once it is open: what to do in it.
    for (const [reason, todo] of [
      ['expense_receipt_missing', 'Take a new photo of the receipt.'],
      ['expense_project_missing', 'Choose another job, or office spending.'],
    ] as const) {
      for (const command of ['create', 'update']) {
        expect(says(command, reason)).toContain(todo);
        expect(says(command, reason)).not.toContain('Make the claim again');
      }
    }
  });
});
