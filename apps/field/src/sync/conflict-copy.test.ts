import {
  answerSyncFailure,
  SYNC_CONFLICT_REASONS,
  SYNC_REFUSALS,
  syncAnswerRule,
  type SyncCommandName,
} from '@shakti/contracts';
import en from '../../messages/en.json';
import { t, type MessageKey } from '../i18n';
import { describeConflict } from './describe';

// The app words what the office answers to a change it did not make, by the list the office itself
// answers by (`SYNC_REFUSALS`): each has its sentence here, and none is only "not accepted".

/** What the screen says of a command refused for a reason, as the push would answer it. */
function said(name: SyncCommandName, reason: string, readable: boolean): MessageKey {
  const { reasons } = SYNC_REFUSALS[name];
  const { code } = (reasons as Record<string, { code: 'conflict' }>)[reason] ?? {
    code: 'conflict',
  };
  const answer = answerSyncFailure(
    { code, reason },
    syncAnswerRule(name),
    readable ? { state: 'draft' } : null,
  );
  return describeConflict({
    name,
    status: answer.status,
    reason: answer.reason ?? null,
    input: {},
    server: null,
  }).why;
}
const REFUSED = (Object.keys(SYNC_REFUSALS) as SyncCommandName[]).flatMap((name) =>
  Object.keys(SYNC_REFUSALS[name].reasons).map((reason): [SyncCommandName, string] => [
    name,
    reason,
  ]),
);

describe('the conflict reasons', () => {
  it('has a sentence for every reason the conflict rules give', () => {
    for (const reason of SYNC_CONFLICT_REASONS) {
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

  it.each(REFUSED)('says what %s was refused for: %s', (name, reason) => {
    for (const readable of [true, false]) {
      const why = said(name, reason, readable);
      expect(why).not.toBe('conflicts.refused.other');
      expect(t(why)).not.toBe(why);
    }
  });

  // Every refusal of a claim can be put right in the claim itself, and is told so.
  it.each(REFUSED.filter(([name]) => name.startsWith('finance.expense.claim.')))(
    'says what to put right in a claim: %s, %s',
    (name, reason) => {
      if (reason === 'own_employee_missing') {
        expect(t(said(name, reason, true))).toMatch(/ask HR/);
      } else if (['expense_claim_lines_differ', 'changed_since_read'].includes(reason)) {
        // Two versions of a draft: the person chooses. Sent already, nothing changes it.
        expect(said(name, reason, true)).toBe('conflicts.reasons.claim_changed');
        expect(said(name, reason, false)).toBe('conflicts.refused.expense_claim_not_draft');
      } else if (/_not_draft$|_transition_not_allowed$/.test(reason)) {
        expect(said(name, reason, true)).toBe('conflicts.refused.expense_claim_not_draft');
      } else {
        expect(t(said(name, reason, false))).toMatch(
          / (Take|Choose|Remove|Type|Add|Open) [^.]+\.$/,
        );
      }
    },
  );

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
