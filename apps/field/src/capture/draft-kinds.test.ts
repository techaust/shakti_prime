import { NO_CLAIM, type ClaimWork, type DraftLine } from './capture';
import { carriedOver, leftUnsaved, surveyAnswer, type WaitingCommand } from './draft-kinds';

// A draft an earlier run of the app left beside the command that holds it (the app was closed
// between the two): what the command holds is not unsaved, and what it does not hold stays.

const JOB = 'job-a';
const left = (kind: string, value: unknown, waiting: WaitingCommand[], projectId = JOB) =>
  leftUnsaved({ kind, projectId, value }, waiting);
const command = (name: string, input: Record<string, unknown>, projectId = JOB) => ({
  name,
  input: { projectId, ...input },
});

describe('what is left of a draft beside the waiting commands', () => {
  it('keeps the survey answers no save holds, by what was typed', () => {
    const at = 1;
    const typed = {
      staticLevelM: { text: '30,5', at },
      drawdownM: { text: '7', at },
      drive: { text: 'solar', at },
      remarks: { text: ' Gate ', at },
    };
    const saves = [
      command('projects.survey.save', { answers: { staticLevelM: 12, drawdownM: 6 } }),
      command('projects.survey.save', { answers: { staticLevelM: 30.5, drive: 'solar' } }),
      command('projects.survey.save', { answers: { remarks: 'Gate' } }),
    ];
    expect(left('survey', typed, saves)).toEqual({ drawdownM: typed.drawdownM });
    expect(left('survey', { drive: typed.drive }, saves)).toBeUndefined();
    // Another job's save holds nothing of this one's.
    expect(left('survey', typed, saves, 'job-b')).toEqual(typed);
  });

  it('knows what an earlier version sent of a comma, and keeps 1,200 that it sent as 1.2', () => {
    const at = 1;
    const typed = {
      staticLevelM: { text: '30,5', at },
      flowLph: { text: '1,200', at },
      drawdownM: { text: '6,5', at },
    };
    const save = command('projects.survey.save', {
      answers: { staticLevelM: 30.5, flowLph: 1.2 },
    });
    // The first is what was meant; the second is saved again, as 1200; the third waits, as typed.
    expect(left('survey', typed, [save])).toEqual({
      flowLph: typed.flowLph,
      drawdownM: typed.drawdownM,
    });
    expect(surveyAnswer('flowLph', typed.flowLph.text)).toBe(1200);
  });

  it('keeps what a number box holds that is no number, as typed, whatever waits', () => {
    const at = 1;
    const typed = {
      staticLevelM: { text: '40-45', at },
      drawdownM: { text: '12.5.3', at },
      // Emptied: no save can hold that, so the old number does not come back in the box.
      flowLph: { text: '', at },
    };
    const saved = { deliveryHeightM: { text: '30', at }, remarks: { text: 'Gate', at } };
    expect(left('survey', typed, [])).toEqual(typed);
    // A save of other fields, and one of an earlier number in the same box.
    const others = command('projects.survey.save', {
      answers: { deliveryHeightM: 30, remarks: 'Gate' },
    });
    const earlier = command('projects.survey.save', { answers: { staticLevelM: 40, flowLph: 9 } });
    expect(left('survey', { ...typed, ...saved }, [others])).toEqual(typed);
    expect(left('survey', { ...typed, ...saved }, [others, earlier])).toEqual(typed);
    expect(left('survey', saved, [others])).toBeUndefined();
  });

  it('drops the checklist of a step that waits to be sent, and of no other', () => {
    const value = { answers: { earthing: true }, typed: {} };
    const sent = [command('projects.qc.submit', { milestoneKey: 'install' })];
    expect(left('checklist:install', value, sent)).toBeUndefined();
    expect(left('checklist:commission', value, sent)).toBe(value);
  });

  it('drops the signature accepted, never one drawn after it', () => {
    const sent = [command('projects.handover.sign', { signatureId: 's-1' })];
    expect(left('signature', { strokes: [], name: 'A', signatureId: 's-1' }, sent)).toBeUndefined();
    const next = { strokes: [], name: 'B' };
    expect(left('signature', next, sent)).toBe(next);
  });

  it('drops the photo of an arrival recorded, never one taken again for the same delivery', () => {
    const sent = [
      command('inventory.dispatch.arrive', { dispatchId: 'd-1', arrivalPhotoFileId: 'p-1' }),
    ];
    expect(left('arrival', { 'd-1': 'p-1' }, sent)).toBeUndefined();
    expect(left('arrival', { 'd-1': 'p-2' }, sent)).toEqual({ 'd-1': 'p-2' });
    expect(left('arrival', { 'd-1': 'p-1', 'd-2': 'p-3' }, sent)).toEqual({ 'd-2': 'p-3' });
  });

  it('drops a claim sent, and knows one saved', () => {
    const line: DraftLine = {
      id: 'l-1',
      category: 'fuel',
      spentOn: '27-11-2026',
      amount: '640.5',
      description: ' Diesel ',
      receiptFileId: null,
      projectId: null,
    };
    const claim = { id: 'c-1', entityId: 2, known: false, lines: [line] };
    const work: ClaimWork = { claim, saved: { ...claim, lines: [] }, localPhotos: [] };
    const kept = { ...line, spentOn: '2026-11-27', amount: '640.50', description: 'Diesel' };
    const create = { name: 'finance.expense.claim.create', input: { id: 'c-1', lines: [kept] } };
    const submit = { name: 'finance.expense.claim.submit', input: { id: 'c-1' } };
    const of = (value: ClaimWork, waiting: WaitingCommand[]) =>
      leftUnsaved({ kind: 'claim', projectId: null, value }, waiting);
    expect(of(work, [create, submit])).toBeUndefined();
    const known = { ...claim, known: true };
    expect(of(work, [create])).toEqual({ claim: known, saved: known, localPhotos: [] });
    // Changed since: known to the office, and still not saved.
    const changed = { ...work, claim: { ...claim, lines: [{ ...line, amount: '700' }] } };
    expect(of(changed, [create])).toMatchObject({
      claim: { known: true, lines: [{ amount: '700' }] },
      saved: work.saved,
    });
    expect(of(work, [{ ...submit, input: { id: 'c-2' } }])).toBe(work);
    expect(of(NO_CLAIM, [create])).toBe(NO_CLAIM);
  });

  it('drops a check-in whose command waits, and of no other', () => {
    const draft = { id: 'in-1', type: 'office_in', entityId: 2, at: 'then', photoId: 'p-1' };
    const sent = [{ name: 'hr.attendance.check_in', input: { id: 'in-1' } }];
    expect(left('check-in:in-1', draft, sent)).toBeUndefined();
    expect(left('check-in:in-2', { ...draft, id: 'in-2' }, sent)).toMatchObject({ id: 'in-2' });
  });

  it('drops an answer that waits as emptied, and keeps one emptied since', () => {
    // L3: the save holds it as null, and the box is blank.
    const emptied = { remarks: { text: ' ', at: 1, emptied: true } };
    const saved = [command('projects.survey.save', { answers: { remarks: null } })];
    expect(left('survey', emptied, saved)).toBeUndefined();
    const written = [command('projects.survey.save', { answers: { remarks: 'Gate' } })];
    expect(left('survey', emptied, written)).toEqual(emptied);
  });

  it('lets go of a box an earlier version emptied, which it said the office keeps', () => {
    const at = 1;
    const kept = (value: unknown) => carriedOver({ kind: 'survey', projectId: JOB, value })?.value;
    const depth = { text: '30', at };
    expect(kept({ remarks: { text: '', at }, staticLevelM: depth })).toEqual({
      staticLevelM: depth,
    });
    expect(kept({ remarks: { text: ' ', at } })).toBeUndefined();
    // Emptied in this version, which says that it is sent, it stays emptied.
    const emptied = { remarks: { text: '', at, emptied: true } };
    expect(kept(emptied)).toEqual(emptied);
  });

  it('carries the one claim an earlier version kept over to its own id', () => {
    const claim = { id: 'c-1', entityId: 2, known: false, lines: [] };
    const one = { kind: 'claim', projectId: null, value: { ...NO_CLAIM, claim } };
    expect(carriedOver(one)).toEqual({ ...one, kind: 'claim:c-1' });
    expect(carriedOver({ ...one, value: NO_CLAIM })).toBeUndefined();
    const own = { ...one, kind: 'claim:c-2' };
    expect(carriedOver(own)).toBe(own);
    // Its days were kept as the office writes them; the form shows them as the person does.
    const line = { id: 'l-1', category: 'fuel', spentOn: '2026-11-27', amount: '640' };
    const work = { claim: { ...claim, lines: [line] }, saved: null, localPhotos: [] };
    expect(carriedOver({ ...one, value: work })?.value).toMatchObject({
      claim: { lines: [{ spentOn: '27-11-2026', amount: '640' }] },
    });
  });
});
