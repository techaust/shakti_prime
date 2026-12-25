// @vitest-environment jsdom
import {
  VOICE_END_REASONS,
  type VoiceCommandDto,
  type VoiceDraft,
  type VoicePageMessage,
  type VoiceRoomMessage,
} from '@shakti/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import type { VoiceConnection, VoiceRoom } from './room';

const voice = vi.hoisted(() => ({
  readVoiceToday: vi.fn(),
  readVoiceCommands: vi.fn(),
  readVoiceCommandLinks: vi.fn(),
  confirmVoiceCommand: vi.fn(),
  discardVoiceCommand: vi.fn(),
}));
const playbook = vi.hoisted(() => ({ draftDirective: vi.fn() }));
vi.mock('../../actions/voice', () => voice);
vi.mock('../../actions/playbook', () => playbook);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const { VoiceScreen } = await import('./voice-screen');

const words = en.voice;
const COMPANIES = [{ id: 1, name: 'Shakti Supreme' }];

/** The room of a talk: what the page sent to it, and the ways to speak as the worker. */
interface FakeRoom {
  sent: VoicePageMessage[];
  microphone: boolean[];
  left: number;
  say: (message: VoiceRoomMessage) => Promise<void>;
  connection: (state: VoiceConnection) => Promise<void>;
}

function fakeRoom(more: { microphone?: () => Promise<void>; send?: () => Promise<void> } = {}) {
  let onMessage: (message: VoiceRoomMessage) => void = () => undefined;
  let onConnection: (state: VoiceConnection) => void = () => undefined;
  const fake: FakeRoom = {
    sent: [],
    microphone: [],
    left: 0,
    say: (message) =>
      acted(() => {
        onMessage(message);
      }),
    connection: (state) =>
      acted(() => {
        onConnection(state);
      }),
  };
  const room: VoiceRoom = {
    onMessage: (handler) => {
      onMessage = handler;
    },
    onConnection: (handler) => {
      onConnection = handler;
    },
    onWeakConnection: () => undefined,
    onSoundBlocked: () => undefined,
    startSound: () => Promise.resolve(),
    send: (message) => {
      fake.sent.push(message);
      return more.send?.() ?? Promise.resolve();
    },
    setMicrophone: (on) => {
      fake.microphone.push(on);
      return more.microphone?.() ?? Promise.resolve();
    },
    leave: () => {
      fake.left += 1;
      return Promise.resolve();
    },
  };
  window.shaktiVoiceRoom = () => Promise.resolve(room);
  return fake;
}

const page = () => document.body.textContent;
const title = () => document.querySelector('h1')?.textContent;
const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(`input[value="${value}"]`);
const start = () => button(words.start.startButton);

async function show(more: Partial<Parameters<typeof VoiceScreen>[0]> = {}): Promise<void> {
  await mount(
    <VoiceScreen
      setUp
      canAsk
      minutesLeft={30}
      sessionMaxMinutes={15}
      companies={COMPANIES}
      reader={{ playbook: true }}
      {...more}
    />,
  );
  await settled();
}

async function choose(value: string): Promise<void> {
  const input = radio(value);
  if (input === null) throw new Error(`no choice ${value}`);
  await click(input);
}

async function startTalk(mode: 'ask' | 'teach' | 'command' = 'ask', record = 'no') {
  await choose(mode);
  await choose(record);
  await click(start());
  await settled();
  await settled();
}

async function type(selector: string, text: string): Promise<void> {
  const box = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  if (box === null) throw new Error(`no box ${selector}`);
  const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await acted(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  for (const action of [...Object.values(voice), playbook.draftDirective]) action.mockReset();
  voice.readVoiceToday.mockResolvedValue({
    ok: true,
    data: { minutesLeft: 26, sessionMaxMinutes: 15, stopped: false },
  });
  voice.readVoiceCommandLinks.mockResolvedValue({ ok: true, data: [] });
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        Response.json({
          sessionId: 's',
          livekit: { url: 'wss://none.invalid', roomName: 's', participantToken: 'none' },
          limits: { minutesRemainingToday: 30, maxSessionMinutes: 15 },
        }),
      ),
    ),
  );
});

// The parts of the page that load when used are there at once.
beforeAll(() =>
  Promise.all([
    import('./live-talk'),
    import('./talk-drafts'),
    import('./talk-ended'),
    import('./typed-question'),
    import('./voice-commands'),
  ]),
);

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  delete window.shaktiVoiceRoom;
});

describe('/voice before a talk', () => {
  it('says plainly when talking is not set up, and offers no start', async () => {
    await show({ setUp: false });
    expect(page()).toContain(words.notSetUp);
    expect(page()).not.toContain(words.start.startButton);
    // A typed question to Ask instead, for whoever may ask.
    expect(page()).toContain(words.typed.heading);
    await unmount();
    await show({ setUp: false, canAsk: false });
    expect(page()).not.toContain(words.typed.heading);
    expect(page()).not.toContain(words.write);
  });

  it('offers no start while talks are stopped for everyone, and a typed question instead', async () => {
    await show({ stopped: true });
    expect(page()).toContain(words.stopped.title);
    expect(page()).not.toContain(words.start.startButton);
    expect(page()).toContain(words.typed.heading);
  });

  it('says when what waits for a yes could not be read, and still offers a talk', async () => {
    const openFailure = { error: 'internal' as const, sentence: en.errors.internal, attempt: 0 };
    await show({ openFailure });
    expect(page()).toContain(words.command.notRead);
    expect(page()).toContain(en.errors.internal);
    expect(start()).toBeDefined();
  });

  it('names three talks and asks the recording question, with no answer filled in', async () => {
    await show();
    for (const talk of ['ask', 'command', 'teach'] as const)
      expect(page()).toContain(words.start[talk]);
    expect(page()).toContain(words.start.recording);
    expect(radio('yes')?.checked).toBe(false);
    expect(radio('no')?.checked).toBe(false);
    expect(start().disabled).toBe(true);
    expect(page()).toContain(words.start.answerFirst);
    expect(page()).toContain('30 minutes left today. A talk lasts at most 15 minutes.');
    // With talks to be had, the form is alone.
    expect(page()).not.toContain(words.typed.heading);
    await choose('no');
    expect(start().disabled).toBe(false);
    expect(page()).not.toContain(words.start.answerFirst);
  });

  it('holds the start when no minutes are left today, says so, and lets the person write', async () => {
    await show({ minutesLeft: 0 });
    await choose('no');
    expect(start().disabled).toBe(true);
    expect(page()).toContain(words.start.noMinutes);
    expect(page()).toContain('No minutes left today');
    expect(page()).toContain(words.typed.heading);
  });

  it.each([
    ['NotAllowedError', 'refused'],
    ['NotFoundError', 'none'],
    ['NotReadableError', 'busy'],
  ] as const)(
    'says what to do when the microphone is not given (%s), and asks about the recording again',
    async (name, problem) => {
      const room = fakeRoom({
        microphone: () => Promise.reject(Object.assign(new Error('no'), { name })),
      });
      await show();
      // On a phone the button stands a screen below the top, where the reason is.
      document.documentElement.scrollTop = 300;
      await startTalk();
      expect(document.documentElement.scrollTop).toBe(0);
      const alert = document.querySelector('[role="alert"]')?.textContent;
      expect(alert).toContain(words.microphone[problem].title);
      expect(alert).toContain(words.microphone[problem].detail);
      expect(room.left).toBe(1);
      expect(title()).toBe(words.title);
      expect(radio('no')?.checked).toBe(false);
      expect(start().disabled).toBe(true);
      expect(page()).toContain(words.typed.heading);
    },
  );

  it('says why a start was refused, in the words of its reason', async () => {
    fakeRoom();
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'forbidden', details: { reason: 'voice_stopped' } } },
            { status: 403 },
          ),
        ),
      ),
    );
    await show();
    await startTalk();
    expect(page()).toContain(en.errors.voice_stopped);
    expect(title()).toBe(words.title);
  });
});

describe('/voice during a talk', () => {
  it('says in the title what Shakti is doing, and tells each speaker by name', async () => {
    const room = fakeRoom();
    await show();
    await startTalk();
    expect(title()).toBe(words.live.listening);
    expect(room.microphone).toEqual([true]);
    await room.say({ type: 'caption', speaker: 'person', text: 'Who owes the most?', final: true });
    await room.say({ type: 'state', state: 'thinking' });
    expect(title()).toBe(words.live.thinking);
    // A customer's words may be read out: they stay text.
    await room.say({
      type: 'caption',
      speaker: 'shakti',
      text: '<b>Shree</b> Traders',
      final: true,
    });
    const lines = [...document.querySelectorAll('ol > li')].map((li) => li.textContent);
    expect(lines[0]).toBe(`${words.live.you}Who owes the most?`);
    expect(lines[1]).toBe(`${words.live.shakti}<b>Shree</b> Traders`);
    expect(document.querySelector('ol b')).toBeNull();
    await room.say({ type: 'minutes', minutesLeft: 12 });
    expect(page()).toContain('12 minutes left in this talk. 27 minutes left today.');
  });

  it('waits for the microphone in words while the browser asks', async () => {
    let give: () => void = () => undefined;
    const room = fakeRoom({
      microphone: () =>
        new Promise((resolve) => {
          give = resolve;
        }),
    });
    await show();
    await startTalk();
    // The worker listens as soon as the person is in the room, and hears nothing yet.
    await room.say({ type: 'state', state: 'listening' });
    expect(title()).toBe(words.live.asking.title);
    expect(page()).toContain(words.live.asking.detail);
    await acted(() => {
      give();
    });
    expect(title()).toBe(words.live.listening);
  });

  it.each(['ask', 'command', 'teach'] as const)(
    'keeps the box to type in there in every talk (%s)',
    async (mode) => {
      const room = fakeRoom();
      await show();
      await startTalk(mode);
      expect(document.querySelector('label[for="voice-text"]')?.textContent).toBe(
        mode === 'command' ? words.live.typeRequest : words.live.typeLabel,
      );
      const box = document.querySelector('#voice-text');
      // In a Command talk the box says, with it for a screen reader, that nothing is done yet.
      const helper = document.getElementById(box?.getAttribute('aria-describedby') ?? 'none');
      expect(helper?.textContent).toBe(mode === 'command' ? words.live.typeRequestHint : undefined);
      await type('#voice-text', '  Kal das baje  ');
      await click(button(words.live.send));
      expect(room.sent).toEqual([{ type: 'text', text: 'Kal das baje' }]);
      expect(document.querySelector<HTMLTextAreaElement>('#voice-text')?.value).toBe('');
    },
  );

  it('puts typed words back when they could not be sent', async () => {
    fakeRoom({ send: () => Promise.reject(new Error('no line')) });
    await show();
    await startTalk();
    await type('#voice-text', 'Which orders wait?');
    await click(button(words.live.send));
    await settled();
    expect(document.querySelector<HTMLTextAreaElement>('#voice-text')?.value).toBe(
      'Which orders wait?',
    );
    expect(page()).toContain(words.live.notSent);
  });

  it('speaks by the held button on a weak line, and never closes the microphone under it', async () => {
    const room = fakeRoom();
    await show();
    await startTalk();
    expect(page()).not.toContain(words.live.holdToTalk);
    await room.say({ type: 'faults', faults: ['network'] });
    await room.say({ type: 'state', state: 'push_to_talk' });
    expect(title()).toBe(words.live.push_to_talk);
    expect(page()).toContain(words.live.fault.network);
    expect(page()).toContain(words.live.holdOrType);
    expect(room.microphone).toEqual([true, false]);
    // The button stays while Shakti answers, so the person can cut in.
    await room.say({ type: 'state', state: 'speaking' });
    const hold = button(words.live.holdToTalk);
    await acted(() => {
      hold.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    });
    expect(room.microphone.at(-1)).toBe(true);
    expect(room.sent.at(-1)).toEqual({ type: 'push_to_talk', held: true });
    // The answer it cut off ends now: the held microphone stays on.
    await room.say({ type: 'state', state: 'push_to_talk' });
    expect(room.microphone.at(-1)).toBe(true);
    await acted(() => {
      hold.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });
    expect(room.microphone.at(-1)).toBe(false);
    expect(room.sent.at(-1)).toEqual({ type: 'push_to_talk', held: false });
  });

  it('never opens the microphone for a page that was left while the room was opening', async () => {
    const fake = fakeRoom();
    const connect = window.shaktiVoiceRoom;
    if (connect === undefined) throw new Error('no room');
    let opens: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      opens = resolve;
    });
    window.shaktiVoiceRoom = async (session) => {
      await gate;
      return connect(session);
    };
    await show();
    await startTalk();
    await unmount();
    opens();
    await settled();
    expect(fake.microphone).toEqual([]);
    expect(fake.left).toBe(1);
  });

  it('leaves the room when the page is left', async () => {
    const room = fakeRoom();
    await show();
    await startTalk();
    await unmount();
    expect(room.left).toBe(1);
  });
});

describe('/voice after a talk', () => {
  it('keeps what was asked with its links, says it goes, and asks about the recording again', async () => {
    const room = fakeRoom();
    await show();
    await startTalk('ask', 'yes');
    await room.say({ type: 'caption', speaker: 'person', text: 'Who owes the most?', final: true });
    await room.say({ type: 'caption', speaker: 'shakti', text: 'Shree Traders.', final: true });
    await room.say({
      type: 'cards',
      cards: [{ id: 'a1', kind: 'account', label: 'Shree Traders', entityId: 1, accountId: 'a1' }],
    });
    await click(button(words.live.end));
    await settled();
    expect(room.left).toBe(1);
    expect(title()).toBe(words.ended.title);
    expect(page()).toContain(words.ended.asked);
    expect(page()).toContain('Who owes the most?');
    expect(
      document.querySelector('a[href="/customers/a1?company=1"]')?.getAttribute('target'),
    ).toBe('_blank');
    expect(page()).toContain(words.ended.gone);
    // Only a talk that teaches is ever kept, whatever the answer was.
    expect(page()).toContain(words.ended.noRecording);
    expect(page()).toContain('26 minutes left today');
    await click(button(words.ended.againButton));
    expect(title()).toBe(words.title);
    expect(radio('yes')?.checked).toBe(false);
    expect(start().disabled).toBe(true);
    expect(page()).not.toContain('Who owes the most?');
  });

  it('says when the connection was lost, and lets the person ask in writing', async () => {
    const room = fakeRoom();
    await show();
    await startTalk();
    await room.connection('reconnecting');
    expect(page()).toContain(words.live.reconnecting.title);
    await room.connection('lost');
    await settled();
    expect(page()).toContain(words.ended.lost);
    expect(page()).toContain(words.ended.nothing);
    expect(page()).toContain(words.typed.heading);
  });
});

describe('the rules of a Teach talk', () => {
  const draft: VoiceDraft = {
    id: 'd1',
    type: 'policy',
    audience: 'staff',
    title: 'No price before the depth',
    text: 'Offer a visit first.',
  };

  it('are read, changed and kept or left out, also after the talk', async () => {
    const room = fakeRoom();
    playbook.draftDirective.mockImplementation((input: { title: string }) =>
      Promise.resolve({ ok: true, data: { id: 'r1', title: input.title } }),
    );
    await show();
    await startTalk('teach', 'yes');
    await click(button(words.live.makeDrafts));
    expect(room.sent).toEqual([{ type: 'make_drafts' }]);
    await room.say({ type: 'draft', draft });
    await room.say({ type: 'draft', draft: { ...draft, id: 'd2', title: 'A visit in two days' } });
    await settled();
    await settled();
    expect(page()).toContain('2 rules to check');
    await click(button(words.live.end));
    await settled();
    // Agreed to, in a talk that teaches: this one is kept.
    expect(page()).toContain(words.ended.recording);
    expect(page()).toContain('2 rules to check');
    await type('#voice-draft-title-d1', 'Depth first');
    await click(button(words.drafts.keep));
    await settled();
    expect(playbook.draftDirective.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      type: 'policy',
      audience: 'staff',
      title: 'Depth first',
      text: 'Offer a visit first.',
    });
    expect(page()).toContain('“Depth first” waits in the Playbook.');
    await click(button(words.drafts.leaveOut));
    expect(page()).toContain('“A visit in two days” is left out.');
    expect(page()).toContain(words.drafts.allChecked);
    expect(playbook.draftDirective).toHaveBeenCalledTimes(1);
  });

  it('keep what was typed when the Playbook refuses, and need a name and a rule', async () => {
    const room = fakeRoom();
    await show();
    await startTalk('teach');
    await room.say({ type: 'draft', draft });
    await settled();
    await settled();
    await type('#voice-draft-text-d1', ' ');
    await click(button(words.drafts.keep));
    expect(playbook.draftDirective).not.toHaveBeenCalled();
    expect(page()).toContain(words.drafts.textMissing);
    await type('#voice-draft-text-d1', 'My own words');
    playbook.draftDirective.mockResolvedValue({ ok: false, error: 'forbidden' });
    await click(button(words.drafts.keep));
    await settled();
    expect(page()).toContain(en.errors.forbidden);
    expect(document.querySelector<HTMLTextAreaElement>('#voice-draft-text-d1')?.value).toBe(
      'My own words',
    );
  });
});

/** A proposal as `listVoiceCommands` answers it. */
function proposal(over: Partial<VoiceCommandDto> = {}): VoiceCommandDto {
  return {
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
  };
}

const callback =
  'A callback for Suresh Kumar on Ramesh Patel’s lead in Sikar, Wednesday 2 December at 10:00.';
const confirm = () => button(words.command.confirmCommand);
/** Past the half second in which a press was meant for the request before. */
const ready = () => new Promise((resolve) => setTimeout(resolve, 520)).then(settled);

describe('what waits for the person in a Command talk (VC1)', () => {
  const second = proposal({
    id: 'c2',
    groupId: 'g2',
    customerName: 'Geeta Devi',
    createdAt: '2026-12-01T04:31:00.000Z',
  });

  it('shows one request at a time in words, above the talk, and says how many come after', async () => {
    await show({ openCommands: [second, proposal()] });
    expect(page()).toContain(callback);
    expect(page()).toContain('One more after this.');
    expect(page()).not.toContain('Geeta Devi');
  });

  it('moves a confirmed one to Done with the way to its customer, and shows the next', async () => {
    voice.confirmVoiceCommand.mockResolvedValue({
      ok: true,
      data: { groupId: 'g1', confirmedId: 'c1' },
    });
    voice.readVoiceCommandLinks.mockResolvedValue({
      ok: true,
      data: [{ commandId: 'c1', entityId: 1, opportunityId: 'o1', accountId: 'a1', taskId: 't1' }],
    });
    await show({ openCommands: [second, proposal()] });
    // A press meant for something else as the request comes up does nothing.
    expect(confirm().disabled).toBe(true);
    await ready();
    await click(confirm());
    await click(confirm());
    await settled();
    expect(voice.confirmVoiceCommand).toHaveBeenCalledTimes(1);
    expect(voice.confirmVoiceCommand.mock.calls[0]?.[0]).toEqual({ id: 'c1', entityIds: [1] });
    expect(voice.readVoiceCommandLinks).toHaveBeenCalledWith({ commandIds: ['c1'] });
    expect(page()).toContain(words.command.doneHeading);
    expect(document.querySelector('a[href="/customers/a1?company=1"]')).not.toBeNull();
    expect(page()).toContain('Geeta Devi');
    // The next one is not confirmed by the press that settled the first.
    expect(confirm().disabled).toBe(true);
  });

  it('keeps a refused request, says why, and shows it as it stands when it was decided elsewhere', async () => {
    voice.confirmVoiceCommand.mockResolvedValue({
      ok: false,
      error: 'voice_command_not_allowed',
    });
    voice.readVoiceCommands.mockResolvedValueOnce({ ok: true, data: [proposal()] });
    await show({ openCommands: [proposal()] });
    await ready();
    await click(confirm());
    await settled();
    expect(page()).toContain(en.errors.voice_command_not_allowed);
    expect(page()).toContain(callback);
    expect(page()).not.toContain(words.command.doneHeading);
    voice.confirmVoiceCommand.mockResolvedValue({ ok: false, error: 'voice_command_expired' });
    voice.readVoiceCommands.mockResolvedValueOnce({
      ok: true,
      data: [proposal({ expired: true })],
    });
    await click(confirm());
    await settled();
    expect(page()).toContain(words.command.expired);
    expect(page()).not.toContain(words.command.heading);
  });

  it('leaves one alone, and says that nothing was done', async () => {
    voice.discardVoiceCommand.mockResolvedValue({
      ok: true,
      data: { groupId: 'g1', confirmedId: null },
    });
    await show({ openCommands: [proposal()] });
    await ready();
    await click(button(words.command.leaveIt));
    await settled();
    expect(voice.discardVoiceCommand.mock.calls[0]?.[0]).toEqual({ id: 'g1', entityIds: [1] });
    expect(page()).toContain(words.command.discarded);
    expect(voice.confirmVoiceCommand).not.toHaveBeenCalled();
  });

  it('asks which one was meant, with none chosen', async () => {
    await show({
      openCommands: [proposal(), proposal({ id: 'c3', customerName: 'Ramesh Pal' })],
    });
    await ready();
    expect(page()).toContain(words.command.choose);
    expect(confirm().disabled).toBe(true);
    await choose('c3');
    expect(confirm().disabled).toBe(false);
  });

  it('says when one was not confirmed in time, and who a lead is given to', async () => {
    await show({
      openCommands: [
        proposal({ expired: true }),
        proposal({
          id: 'c4',
          groupId: 'g4',
          actionType: 'crm.opportunity.assign',
          forSelf: true,
          taskKind: null,
          dueAt: null,
        }),
      ],
    });
    expect(page()).toContain(words.command.expired);
    expect(page()).toContain('Give Ramesh Patel’s lead in Sikar to you.');
  });

  it('reads a filed request under the person’s own sign-in, and keeps it when the talk ends', async () => {
    const room = fakeRoom();
    voice.readVoiceCommands.mockResolvedValue({ ok: true, data: [proposal()] });
    await show();
    await startTalk('command');
    await room.say({ type: 'command', groupId: 'g1' });
    await settled();
    await settled();
    expect(voice.readVoiceCommands).toHaveBeenCalledWith({ groupId: 'g1' });
    expect(page()).toContain(callback);
    const [timeUp] = VOICE_END_REASONS;
    await room.say({ type: 'ended', reason: timeUp });
    await settled();
    expect(page()).toContain(words.ended.time_up);
    expect(page()).toContain(callback);
  });
});
