import type { ChecklistDraft } from '../capture/draft-kinds';
import { t } from '../i18n';
import { checklistRecord, ENTITY } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import {
  answeredCount,
  answersOf,
  earlierAnswers,
  formOf,
  NOTHING_ANSWERED,
  officePhotos,
  problemOf,
} from './checklist-answers';
import type { checklistOf, JobRecords, LocalSurvey } from './job-records';
import { forgetSignerNames, noteSigned, notSigned, readSigned } from './signed';
import { surveyLeft, surveyProblem, surveyReady, surveyShown, surveyWords } from './survey-answers';

// What a form holds and what is wrong with it: the rules behind the survey's and the checklist's
// boxes, and the phone's note of the jobs that are signed.

type Checklist = NonNullable<ReturnType<typeof checklistOf>>;
type Inspection = JobRecords['inspections'][number];
const LIST = checklistRecord('list 1', 'install');
const checklist = {
  ...LIST,
  id: 'c1',
  items: [
    ...(LIST.items as object[]),
    { key: 'volts', label: 'Voltage', kind: 'number', min: 200, max: 500 },
    { key: 'shown', label: 'What was shown', kind: 'text', min: null, max: null },
  ],
} as unknown as Checklist;
const item = (key: string) => {
  const found = checklist.items.find((i) => i.key === key);
  if (found === undefined) throw new Error(key);
  return found;
};
const FULL: ChecklistDraft = {
  answers: { earthing: false, panel_photo: ['file-1'] },
  typed: { volts: '402.5', shown: ' The switch. ' },
};
const inspection = (extra: Partial<Inspection> = {}): Inspection => ({
  id: 'i1',
  entityId: ENTITY,
  projectId: 'job',
  milestoneId: 'install',
  checklistId: 'list 1',
  state: 'rejected',
  answers: answersOf(checklist.items, FULL),
  submittedAt: '2026-11-27T06:00:00.000Z',
  submittedBy: 'me',
  decidedAt: null,
  rejectReason: null,
  ...extra,
});

describe('a checklist’s answers', () => {
  it('counts an answer once it is right, No among them, and sends a number as a number', () => {
    expect(answeredCount(checklist.items, NOTHING_ANSWERED)).toBe(0);
    expect(answeredCount(checklist.items, FULL)).toBe(4);
    expect(answersOf(checklist.items, FULL)).toEqual([
      { key: 'earthing', value: false },
      { key: 'panel_photo', value: ['file-1'] },
      { key: 'volts', value: 402.5 },
      { key: 'shown', value: 'The switch.' },
    ]);
  });

  it.each<[string, ChecklistDraft, string | undefined]>([
    ['earthing', NOTHING_ANSWERED, t('checklist.wrong.choice')],
    ['panel_photo', { answers: { panel_photo: [] }, typed: {} }, t('checklist.wrong.photo')],
    ['shown', { answers: {}, typed: { shown: '  ' } }, t('checklist.wrong.words')],
    ['volts', NOTHING_ANSWERED, t('checklist.wrong.number')],
    ['volts', { answers: {}, typed: { volts: 'about 400' } }, t('survey.notNumber')],
    [
      'volts',
      { answers: {}, typed: { volts: '4020' } },
      t('checklist.wrong.between', { min: 200, max: 500 }),
    ],
    ['volts', { answers: {}, typed: { volts: '200' } }, undefined],
    // A decimal comma, as the keypad of many phones gives it: asked for again, never guessed.
    [
      'volts',
      { answers: {}, typed: { volts: '402,5' } },
      t('number.withPoint', { number: '402.5' }),
    ],
    ['volts', { answers: {}, typed: { volts: '402,5,0' } }, t('number.noCommas')],
    ['volts', { answers: {}, typed: { volts: '  ' } }, t('checklist.wrong.number')],
    [
      'volts',
      { answers: {}, typed: { volts: '500.5' } },
      t('checklist.wrong.between', { min: 200, max: 500 }),
    ],
  ])('says on %s what is wrong with it', (key, draft, words) => {
    expect(problemOf(item(key), draft)).toBe(words);
  });

  it('come back filled in when it was sent back, each as it was sent', () => {
    expect(earlierAnswers(checklist, inspection(), 'me')).toEqual({
      answers: { earthing: false, panel_photo: ['file-1'] },
      typed: { volts: '402.5', shown: 'The switch.' },
    });
  });

  it('come back without a colleague’s photos, which the office takes from nobody else', () => {
    const { answers, typed } = earlierAnswers(checklist, inspection(), 'a colleague');
    expect(answers).toEqual({ earthing: false });
    expect(Object.keys(typed)).toEqual(['volts', 'shown']);
  });

  it('do not come back from another version of the list, nor from one that was not sent back', () => {
    for (const other of [
      undefined,
      inspection({ checklistId: 'list 0' }),
      inspection({ state: 'submitted' }),
      inspection({ state: 'signed_off' }),
    ]) {
      expect(earlierAnswers(checklist, other, 'me')).toEqual(NOTHING_ANSWERED);
    }
  });

  it('are the ones that came back until the person changes one, and then what they left', () => {
    const earlier = earlierAnswers(checklist, inspection(), 'me');
    expect(formOf(NOTHING_ANSWERED, earlier)).toBe(earlier);
    // Every photo taken off, and nothing else left: it stays off.
    const emptied: ChecklistDraft = { answers: {}, typed: {}, at: 1 };
    expect(formOf(emptied, earlier)).toBe(emptied);
  });

  it('name every photo the office has, so that none is sent to it again', () => {
    const second = inspection({ answers: [{ key: 'panel_photo', value: ['file-2'] }] });
    expect(officePhotos([inspection(), second])).toEqual(['file-1', 'file-2']);
  });
});

describe('a survey’s answers', () => {
  const survey = {
    kind: 'pump',
    state: 'open',
    answers: { staticLevelM: 42, drive: 'solar' },
  } as unknown as LocalSurvey;
  const typed = (text: string) => ({ text, at: 1 });

  it('are shown as typed over what was saved, an emptied box as empty', () => {
    expect(surveyShown(survey, {}, 'staticLevelM')).toBe('42');
    expect(surveyShown(survey, { staticLevelM: typed('') }, 'staticLevelM')).toBe('');
    expect(surveyShown(survey, {}, 'flowLph')).toBe('');
  });

  it('are read with what each is counted in, a large number with its comma', () => {
    expect(surveyWords('flowLph', '9000')).toBe('9,000 litres an hour');
    expect(surveyWords('staticLevelM', '42.5')).toBe('42.5 metres');
    expect(surveyWords('drive', 'solar')).toBe(t('survey.choices.drive.solar'));
    expect(surveyWords('drawdownM', '')).toBe(t('survey.notAnswered'));
  });

  it('still missing are the empty ones and those the survey does not take', () => {
    const left = surveyLeft(survey, { drawdownM: typed('6'), flowLph: typed('a lot') });
    expect(left).toContain('flowLph');
    expect(left).not.toContain('drawdownM');
    expect(left).not.toContain('staticLevelM');
    expect(left).toHaveLength(6);
  });

  it('are held to the office’s own limits, each with a sentence, and stay in their box', () => {
    expect(surveyProblem('staticLevelM', '42.5')).toBeUndefined();
    expect(surveyProblem('staticLevelM', '42,5')).toBe('Write 42.5, with a point.');
    expect(surveyProblem('flowLph', '1,200')).toBeUndefined();
    expect(surveyProblem('flowLph', '1,20,00')).toBe('Write the number without commas.');
    expect(surveyProblem('staticLevelM', '')).toBeUndefined();
    expect(surveyProblem('staticLevelM', '40-45')).toBe(t('survey.notNumber'));
    expect(surveyProblem('staticLevelM', '99999')).toMatch(/^Type a number up to [\d,]+\.$/);
    expect(surveyProblem('staticLevelM', '-4')).toBe(t('survey.tooLittle', { min: '0' }));
    expect(surveyProblem('flowLph', '0')).toBe(t('survey.aboveZero'));
    expect(
      surveyReady(survey, {
        staticLevelM: typed('99999'),
        drawdownM: typed('6.5'),
        deliveryHeightM: typed('12,5'),
        flowLph: typed('1,200'),
        pipeLengthM: typed(''),
        pumpType: typed('surface'),
      }),
    ).toEqual({ drawdownM: 6.5, flowLph: 1200, pumpType: 'surface' });
  });

  it('send an answer the person emptied as emptied, and nothing where there was none', () => {
    const answered = { ...survey, answers: { remarks: 'Gate at the back', drawdownM: 6 } };
    expect(
      surveyReady(answered, { remarks: typed(' '), drawdownM: typed(''), flowLph: typed('') }),
    ).toEqual({ remarks: null, drawdownM: null });
    // Emptied already, the box has nothing more to empty.
    const emptied = { ...survey, answers: { remarks: null } };
    expect(surveyReady(emptied, { remarks: typed('') })).toEqual({});
  });
});

describe('the jobs signed on this phone', () => {
  const signed = (photoId: string) => ({
    photoId,
    recordedAt: '2026-11-28T06:00:00.000Z',
    signerName: 'Ramesh Choudhary',
  });

  it('stay signed after a sign-out, without the customer’s name', async () => {
    const database = memoryDatabase('signed-names');
    await forgetSignerNames(database);
    expect(await readSigned(database)).toEqual({});
    await noteSigned(database, 'a', signed('p1'));
    await noteSigned(database, 'b', signed('p2'));
    await forgetSignerNames(database);
    expect(JSON.stringify(await readSigned(database))).not.toContain('Ramesh');
    expect(Object.keys(await readSigned(database))).toEqual(['a', 'b']);
  });

  it('are not signed any more once the office’s refusal was seen, unless signed again since', async () => {
    const database = memoryDatabase('signed-refused');
    await noteSigned(database, 'a', signed('p1'));
    await noteSigned(database, 'b', signed('p2'));
    await noteSigned(database, 'b', signed('p3'));
    await notSigned(database, ['p1', 'p2']);
    expect(await readSigned(database)).toEqual({ b: signed('p3') });
  });
});
