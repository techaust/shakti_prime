import type { AskSourceLabelDto, VoiceCommandDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  askedIn,
  dayMinutesLeft,
  linesToShow,
  linksById,
  microphoneProblem,
  oldestFirst,
  requestsOf,
  standingOf,
  toLink,
  withCommands,
  withSources,
  type TalkLine,
} from './talk';

const line = (id: number, speaker: TalkLine['speaker'], text = String(id)): TalkLine => ({
  id,
  speaker,
  text,
  sources: [],
});
const source = (id: string): AskSourceLabelDto => ({
  id,
  kind: 'account',
  label: id,
  entityId: 1,
  accountId: id,
});

const command = (over: Partial<VoiceCommandDto> = {}): VoiceCommandDto => ({
  id: 'c1',
  groupId: 'g1',
  entityId: 1,
  actionType: 'crm.task.create',
  state: 'proposed',
  expired: false,
  expiresAt: '2026-12-01T04:45:00.000Z',
  createdAt: '2026-12-01T04:30:00.000Z',
  opportunityId: 'o1',
  customerName: 'Ramesh Patel',
  village: 'Sikar',
  personName: 'Suresh Kumar',
  forSelf: false,
  taskKind: 'callback',
  dueAt: '2026-12-02T04:30:00.000Z',
  title: null,
  ...over,
});

describe('the lines of a talk', () => {
  it('keeps the records with the question they answer, and shows them after the whole answer', () => {
    const asked = withSources([line(1, 'person'), line(2, 'shakti')], [source('a')]);
    expect(asked[0]?.sources).toEqual([source('a')]);
    const shown = linesToShow([...asked, line(3, 'shakti'), line(4, 'person')]);
    expect(shown.map((l) => l.shows.length)).toEqual([0, 0, 1, 0]);
  });

  it('gives the records of a second answer to the second question', () => {
    const first = withSources([line(1, 'person'), line(2, 'shakti')], [source('a')]);
    const second = withSources([...first, line(3, 'person')], [source('b')]);
    expect(askedIn(second).map((l) => l.sources.map((s) => s.id))).toEqual([['a'], ['b']]);
  });

  it('takes records that come before anything was said as nothing to show', () => {
    expect(withSources([], [source('a')])).toEqual([]);
  });
});

describe('the minutes of the day during a talk', () => {
  it("counts them apart from the talk's: the day's at the start less the talk's used", () => {
    // 30 minutes left today and a 15-minute talk: at its start the day still has 30.
    expect(dayMinutesLeft({ dayMinutesAtStart: 30, talkMinutes: 15, minutesLeft: 15 })).toBe(30);
    // Three minutes in, 12 left in the talk and 27 today.
    expect(dayMinutesLeft({ dayMinutesAtStart: 30, talkMinutes: 15, minutesLeft: 12 })).toBe(27);
    // A full talk leaves 15 of the day, not none.
    expect(dayMinutesLeft({ dayMinutesAtStart: 30, talkMinutes: 15, minutesLeft: 0 })).toBe(15);
    // The last 4 minutes of the day, used up.
    expect(dayMinutesLeft({ dayMinutesAtStart: 4, talkMinutes: 4, minutesLeft: 0 })).toBe(0);
  });
});

describe('why a microphone was not given', () => {
  it.each([
    ['NotAllowedError', 'refused'],
    ['SecurityError', 'refused'],
    ['NotFoundError', 'none'],
    ['NotReadableError', 'busy'],
    ['TypeError', undefined],
  ])('reads %s as %s', (name, problem) => {
    expect(microphoneProblem(Object.assign(new Error('no'), { name }))).toBe(problem);
  });

  it('says nothing of what is no error', () => {
    expect(microphoneProblem('no')).toBeUndefined();
  });
});

describe('spoken requests', () => {
  it('lists them the oldest first, so a new one never pushes the one being read away', () => {
    const older = command();
    const newer = command({ id: 'c2', groupId: 'g2', createdAt: '2026-12-01T04:31:00.000Z' });
    expect(requestsOf(oldestFirst([newer, older])).map((r) => r[0]?.groupId)).toEqual(['g1', 'g2']);
    // One filed since comes after them, whatever its time says.
    expect(requestsOf(withCommands([newer], [older])).map((r) => r[0]?.groupId)).toEqual([
      'g2',
      'g1',
    ]);
  });

  it('tells how each one stands', () => {
    expect(standingOf([command()])).toBe('waits');
    expect(standingOf([command({ state: 'confirmed' }), command({ state: 'discarded' })])).toBe(
      'confirmed',
    );
    expect(standingOf([command({ state: 'discarded' })])).toBe('discarded');
    expect(standingOf([command({ expired: true })])).toBe('expired');
  });

  it('takes a group read again in place of its earlier readings', () => {
    const old = command();
    const other = command({ id: 'c9', groupId: 'g9' });
    const fresh = { ...old, state: 'discarded' as const };
    expect(withCommands([old, other], [fresh])).toEqual([fresh, other]);
    expect(withCommands([other], [old])).toEqual([other, old]);
  });

  it('reads the link of a confirmed one once, and of nothing else', () => {
    const confirmed = command({ state: 'confirmed' });
    expect(toLink([confirmed, command({ id: 'c2' })], {})).toEqual(['c1']);
    const known = linksById([
      { commandId: 'c1', entityId: 1, opportunityId: 'o1', accountId: 'a1', taskId: 't1' },
    ]);
    expect(toLink([confirmed], known)).toEqual([]);
  });
});
