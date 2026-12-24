import en from '../../messages/en.json';
import { t, type MessageKey } from '../i18n';
import { describeConflict } from './describe';

// The app words the conflict reasons the server gives (packages/domain/src/sync/conflicts.ts, which
// the website's catalogue test leaves to this one): each has its sentence here.

const fs = jest.requireActual('node:fs') as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
// Jest runs in the app's folder (`pnpm --filter @shakti/field test`).
const rules = fs.readFileSync(
  `${(process as unknown as { cwd(): string }).cwd()}/../../packages/domain/src/sync/conflicts.ts`,
  'utf8',
);

describe('the conflict reasons', () => {
  it('has a sentence for every reason the conflict rules give', () => {
    const reasons = [...rules.matchAll(/reason: '([a-z_]+)'/g)].map((m) => m[1] ?? '');
    expect(reasons.length).toBeGreaterThanOrEqual(4);
    for (const reason of reasons) {
      expect(en.conflicts.reasons).toHaveProperty(reason);
      const view = describeConflict({
        name: 'projects.milestone.complete',
        status: 'conflict',
        reason,
        input: {},
        server: null,
      });
      expect(view.why).toBe(`conflicts.reasons.${reason}`);
    }
  });

  it('names every key the conflict screen can show from the catalogue', () => {
    const keys: MessageKey[] = [];
    for (const name of [
      'projects.milestone.complete',
      'crm.site.upsert',
      'hr.attendance.check_in',
      'finance.expense.claim.create',
      'finance.expense.claim.submit',
      'other.command.name',
    ]) {
      for (const [status, reason] of [
        ['conflict', 'state_changed'],
        ['conflict', 'field_newer_on_server'],
        ['rejected', 'forbidden'],
        ['rejected', 'own_employee_missing'],
        ['rejected', 'attendance_visit_missing'],
        ['rejected', 'attendance_site_left_out'],
        ['rejected', 'attendance_not_checked_in'],
        ['rejected', 'attendance_selfie_missing'],
        ['rejected', 'expense_receipt_missing'],
        ['rejected', 'expense_project_missing'],
        ['rejected', 'expense_receipts_missing'],
        ['rejected', 'expense_claim_missing'],
        ['rejected', 'expense_claim_not_draft'],
        ['rejected', 'expense_claim_lines_differ'],
        ['rejected', 'changed_since_read'],
        ['rejected', 'qc_not_signed_off'],
        ['rejected', 'something_new'],
      ] as const) {
        const view = describeConflict({
          name,
          status,
          reason,
          input: {
            type: 'rooftop',
            village: 'Kishangarh',
            location: { lat: 26.5, lng: 74.85 },
            pin: null,
          },
          server: {
            type: 'borewell',
            village: null,
            lat: 26.4,
            lng: 74.8,
            pin: '305801',
            state: 'done',
          },
        });
        keys.push(view.title, view.why);
        for (const row of view.rows) {
          keys.push(row.label);
          for (const value of [row.mine, row.office]) if ('key' in value) keys.push(value.key);
        }
      }
    }
    for (const key of keys) expect(t(key)).not.toBe(key);
  });

  it('has a sentence of its own for each refusal of a check-in and of a changed claim', () => {
    for (const [name, reason] of [
      ['hr.attendance.check_in', 'attendance_visit_missing'],
      ['hr.attendance.check_in', 'attendance_site_left_out'],
      ['hr.attendance.check_in', 'attendance_not_checked_in'],
      ['hr.attendance.check_in', 'attendance_selfie_missing'],
      ['finance.expense.claim.create', 'expense_claim_lines_differ'],
      ['finance.expense.claim.update', 'changed_since_read'],
    ] as const) {
      const view = describeConflict({ name, status: 'rejected', reason, input: {}, server: null });
      expect(view.why).toBe(`conflicts.refused.${reason}`);
    }
  });
});
