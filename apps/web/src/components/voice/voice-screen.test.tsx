import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { VoiceCommandDto } from '@shakti/contracts';
import type { VoiceRoom } from './room';
import { withCommands } from './voice-commands';
import { dayMinutesLeft, LiveTalk, VoiceScreen } from './voice-screen';

vi.mock('../../actions/playbook', () => ({ draftDirective: vi.fn() }));
vi.mock('../../actions/voice', () => ({
  readVoiceToday: vi.fn(),
  readVoiceCommands: vi.fn(),
  confirmVoiceCommand: vi.fn(),
  discardVoiceCommand: vi.fn(),
}));

function render(
  setUp: boolean,
  minutesLeft = 30,
  openCommands: readonly VoiceCommandDto[] = [],
  more: { stopped?: boolean; canAsk?: boolean } = {},
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <VoiceScreen
        setUp={setUp}
        stopped={more.stopped ?? false}
        canAsk={more.canAsk ?? true}
        minutesLeft={minutesLeft}
        sessionMaxMinutes={Math.min(15, minutesLeft)}
        companies={[{ id: 1, name: 'Shakti Supreme' }]}
        openCommands={openCommands}
      />
    </NextIntlClientProvider>,
  );
}

describe('/voice before a talk', () => {
  it('says plainly when talking is not set up, and offers no start', () => {
    const html = render(false);
    expect(html).toContain(en.voice.notSetUp);
    expect(html).not.toContain(en.voice.start.startButton);
    // A typed question to Ask instead, for whoever may ask.
    expect(html).toContain(en.voice.typed.heading);
    expect(render(false, 30, [], { canAsk: false })).not.toContain(en.voice.typed.heading);
  });

  it('offers no start while talks are stopped for everyone, and a typed question instead', () => {
    const html = render(true, 30, [], { stopped: true });
    expect(html).toContain(en.voice.stopped);
    expect(html).not.toContain(en.voice.start.startButton);
    expect(html).toContain(en.voice.typed.heading);
    // With the day's minutes used, typing helps too; with talks to be had, the form is alone.
    expect(render(true, 0)).toContain(en.voice.typed.heading);
    expect(render(true)).not.toContain(en.voice.typed.heading);
  });

  it('asks the recording question, with no answer chosen and the start held until there is one', () => {
    const html = render(true);
    expect(html).toContain(en.voice.start.recording);
    expect(html).not.toMatch(/name="record"[^>]*checked/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Start talking/s);
    expect(html).toContain('30 minutes left today');
    expect(html).toContain('A talk lasts at most 15 minutes.');
  });

  it('holds the start when no minutes are left today', () => {
    expect(render(true, 0)).toContain('No minutes left today');
  });
});

describe('/voice during a talk', () => {
  it("counts the day's minutes apart from the talk's: the day's at the start less the talk's used", () => {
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

describe('the text box of a talk', () => {
  const box = (mode: 'ask' | 'teach' | 'command') =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en}>
        <LiveTalk
          live={{
            room: {} as VoiceRoom,
            mode,
            state: 'push_to_talk',
            faults: ['speech'],
            reconnecting: false,
            soundBlocked: false,
            minutesLeft: 10,
            dayMinutesAtStart: 20,
            talkMinutes: 15,
            captions: [],
            cards: [],
            drafts: [],
          }}
          companies={[]}
          onEnd={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

  it('says in a Command talk, and only there, that what is typed is a task to set up', () => {
    const command = box('command');
    expect(command).toContain(`>${en.voice.live.typeRequest}<`);
    expect(command).toContain('just like what you say. Nothing is done until you tap Confirm.');
    // The words are read with the box by a screen reader.
    const [, described] = /<textarea[^>]*aria-describedby="([^"]*)"/.exec(command) ?? [];
    expect(described).toBeDefined();
    expect(command).toContain(`id="${described ?? ''}"`);
    for (const mode of ['ask', 'teach'] as const) {
      expect(box(mode)).toContain(`>${en.voice.live.typeLabel}<`);
      expect(box(mode)).not.toContain(en.voice.live.typeRequest);
    }
  });
});

/** A proposal as `listVoiceCommands` answers it. */
function proposal(over: Partial<VoiceCommandDto> = {}): VoiceCommandDto {
  return {
    id: '01a00000-0000-7000-8000-000000000001',
    groupId: '01a00000-0000-7000-8000-0000000000a1',
    entityId: 1,
    actionType: 'crm.task.create',
    state: 'proposed',
    expired: false,
    expiresAt: '2026-12-01T04:45:00.000Z',
    createdAt: '2026-12-01T04:30:00.000Z',
    opportunityId: '01a00000-0000-7000-8000-0000000000b1',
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

describe('/voice in Command mode (VC1)', () => {
  it('offers Command beside Ask and Teach', () => {
    const html = render(true);
    expect(html).toContain(en.voice.start.command);
    expect(html).toMatch(/name="mode" value="command"/);
  });

  it('puts a proposal in words with the names read for the viewer, and its two buttons', () => {
    const html = render(true, 30, [proposal()]);
    expect(html).toContain(
      'A callback for Suresh Kumar on Ramesh Patel&#x27;s lead in Sikar, Wednesday 2 December at 10:00.',
    );
    expect(html).toContain('>Confirm<');
    expect(html).toContain('>Discard<');
  });

  it('offers a choice between readings, and says when one expired or was decided', () => {
    const two = render(true, 30, [
      proposal(),
      proposal({ id: '01a00000-0000-7000-8000-000000000002', customerName: 'Ramesh Pal' }),
    ]);
    expect(two).toContain(en.voice.command.choose);
    expect(two.match(/name="voice-command-[^"]*"/g)).toHaveLength(2);
    expect(render(true, 30, [proposal({ expired: true })])).toContain(en.voice.command.expired);
    expect(render(true, 30, [proposal({ state: 'confirmed' })])).toContain(
      en.voice.command.confirmed,
    );
    const mine = render(true, 30, [
      proposal({
        actionType: 'crm.opportunity.assign',
        forSelf: true,
        taskKind: null,
        dueAt: null,
      }),
    ]);
    expect(mine).toContain('Give Ramesh Patel&#x27;s lead in Sikar to you.');
  });

  it('takes a group read again in place of its earlier readings', () => {
    const old = proposal();
    const other = proposal({
      id: '01a00000-0000-7000-8000-000000000009',
      groupId: '01a00000-0000-7000-8000-0000000000a9',
    });
    const fresh = { ...old, state: 'discarded' as const };
    expect(withCommands([old, other], [fresh])).toEqual([fresh, other]);
  });
});
