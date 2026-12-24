import { t } from '../i18n';
import type { JobRecords } from '../jobs/job-records';
import { changePlace, changeSubject, changeTitle, projectOf, type Change } from './change-names';
import { uuidv7 } from './uuid';

// What a change is called, and whose job it is, wherever a person reads of it: from what the
// change names (its project, visit, delivery or site) and what the phone holds of the job.

const project = {
  id: 'p-1',
  siteId: 's-1',
  customerName: 'Bhanwar Lal',
  village: 'Kishangarh',
  projectNo: 'SS/PRJ/2026-27/0001',
};
const records = {
  read: true,
  projects: [project],
  milestones: [{ projectId: 'p-1', key: 'commission', title: 'Switched on' }],
  slots: [{ id: 'v-1', projectId: 'p-1' }],
  material: [{ id: 'd-1', projectId: 'p-1' }],
} as unknown as JobRecords;
const change = (name: string, input: Record<string, unknown>, recordId = 'r-1'): Change => ({
  name,
  input,
  recordId,
});

/** Without the marks that keep a date in one piece. */
const plain = (words: string | undefined) => words?.replaceAll('\u2060', '');

describe('the name of a change', () => {
  it('finds its job by whatever it names', () => {
    for (const one of [
      change('projects.survey.save', { projectId: 'p-1' }),
      change('projects.schedule.complete', {}, 'v-1'),
      change('projects.schedule.complete', { slotId: 'v-1' }),
      change('inventory.dispatch.arrive', { dispatchId: 'd-1' }),
      change('crm.site.upsert', {}, 's-1'),
    ]) {
      expect(projectOf(one, records)).toBe(project);
      expect(changePlace(one, records)).toBe('Bhanwar Lal, Kishangarh');
    }
    // A job given to someone else since: the change still has its own name.
    const gone = change('projects.survey.save', { projectId: 'p-2' });
    expect(changePlace(gone, records)).toBeUndefined();
    expect(changeTitle(gone, records)).toBe(t('conflicts.commands.saveSurvey'));
  });

  it('calls a step and its checklist by their names, and a claim by its day and total', () => {
    const step = { projectId: 'p-1', milestoneKey: 'commission' };
    expect(changeTitle(change('projects.milestone.complete', step), records)).toBe(
      'Switched on marked done',
    );
    // Where it is said that it was not made, the step stands by its name.
    expect(changeSubject(change('projects.milestone.complete', step), records)).toBe('Switched on');
    expect(changeTitle(change('projects.qc.submit', step), records)).toContain('Switched on');
    const id = uuidv7();
    const lines = [{ amount: '640.50' }, { amount: '1240.00' }];
    expect(
      plain(changePlace(change('finance.expense.claim.create', { id, lines }), records)),
    ).toMatch(/^Claim of \d\d-\d\d-\d{4}, ₹1,880\.50$/);
    expect(plain(changePlace(change('finance.expense.claim.submit', { id }), records))).toMatch(
      /^Claim of \d\d-\d\d-\d{4}$/,
    );
    expect(changePlace(change('hr.attendance.check_in', { type: 'office_in' }), records)).toBe(
      t('checkIn.atOffice'),
    );
  });
});
