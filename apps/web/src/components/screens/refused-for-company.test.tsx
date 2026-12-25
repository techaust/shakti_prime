// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { AskScreen } from '../ask/ask-screen';
import { useOpenDocument } from '../documents/use-open-document';
import { useOpenFile } from '../files/use-open-file';
import { useSendFile } from '../files/send-file';
import { useOwnPresences } from '../shell/own-presences';
import type { VoiceRoom } from '../voice/room';
import { VoiceScreen } from '../voice/voice-screen';
import { CompaniesInViewProvider, COMPANY_LOOK } from './opened-for';
import { workInHand } from './work-in-hand';

// What a screen sends without `useCommand()`, in a tab that did not hear of the company chosen in
// another one (docs/07-security.md §3.1): it says which companies the screen was opened for, and a
// refusal for the company has the tab look, so that the person gets the way on and not only the
// sentence. The server's side of each is in `tests/two-tabs.test.ts`.

const answers = vi.hoisted(() => {
  const refused = { ok: false, error: 'company_changed' };
  const action = () =>
    vi.fn<(...sent: unknown[]) => Promise<typeof refused>>(() => Promise.resolve(refused));
  return {
    refused,
    startUpload: action(),
    openDocument: action(),
    openKnowledgeFile: action(),
    savePresence: action(),
  };
});
vi.mock('../../actions/ask', () => ({
  deleteAskConversation: vi.fn(),
  listAskConversations: vi.fn(),
  readAskConversation: vi.fn(),
}));
vi.mock('../../actions/voice', () => ({
  readVoiceToday: () => Promise.resolve(answers.refused),
  readVoiceCommands: vi.fn(),
  confirmVoiceCommand: vi.fn(),
  discardVoiceCommand: vi.fn(),
}));
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../actions/playbook', () => ({ draftDirective: vi.fn() }));
vi.mock('../../actions/files', () => ({ startUpload: answers.startUpload, openFile: vi.fn() }));
vi.mock('../../actions/documents', () => ({ openDocument: answers.openDocument }));
vi.mock('../../actions/handover', () => ({
  savePresence: answers.savePresence,
  ownPresences: () => Promise.resolve({ ok: true, data: [{ entityId: 1, presence: 'away' }] }),
}));

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(
    Response.json(
      { error: { code: 'forbidden', details: { reason: 'company_changed' } } },
      { status: 403 },
    ),
  ),
);
/** The companies a call by `fetch` said it was made for. */
const companiesFetchedFor = () =>
  new Headers(fetched.mock.lastCall?.[1].headers).get('x-shakti-opened-for');

let looks: number;
/** Uploads whose refusal was as it should be. */
let tried: number;
const looked = () => {
  looks += 1;
};
beforeEach(() => {
  looks = 0;
  window.addEventListener(COMPANY_LOOK, looked);
  vi.stubGlobal('fetch', fetched);
  vi.spyOn(window, 'open').mockReturnValue(null);
});
afterEach(async () => {
  await unmount();
  window.removeEventListener(COMPANY_LOOK, looked);
  delete window.shaktiVoiceRoom;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (screen: ReactNode) =>
  mount(<CompaniesInViewProvider companies={[1]}>{screen}</CompaniesInViewProvider>);

async function type(words: string) {
  // The box of a talk that cannot be held comes a moment after the page.
  const box = await vi.waitFor(() => {
    const found = document.querySelector('textarea');
    if (found === null) throw new Error('no box yet');
    return found;
  });
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, words);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const voice = (minutesLeft: number) => (
  <VoiceScreen
    setUp
    stopped={false}
    canAsk
    minutesLeft={minutesLeft}
    sessionMaxMinutes={15}
    reader={{ playbook: false }}
    companies={[{ id: 1, name: 'Shakti Supreme' }]}
  />
);
async function startTalking() {
  await click(document.querySelector<HTMLElement>('input[name="record"]') ?? document.body);
  await click(button(en.voice.start.startButton));
  await settled();
}

describe('a refusal for the company has the tab look, and the screen said its own', () => {
  it('for a question to the assistant', async () => {
    await open(
      <AskScreen
        initial={{ conversations: [], nextCursor: null }}
        asked={undefined}
        initialOpen={undefined}
        companyNames={{ 1: 'Shakti Supreme' }}
      />,
    );
    await type('How many leads?');
    await click(button(en.ask.composer.askButton));
    await settled();
    expect(companiesFetchedFor()).toBe('1');
    expect(looks).toBe(1);
  });

  it('for a question typed in place of a talk', async () => {
    await open(voice(0));
    await type('How many leads?');
    await click(button(en.ask.composer.askButton));
    await vi.waitFor(() => {
      expect(looks).toBe(1);
    });
    await settled();
    expect(companiesFetchedFor()).toBe('1');
  });

  it('for a talk', async () => {
    window.shaktiVoiceRoom = () => Promise.reject(new Error('never reached'));
    await open(voice(30));
    await startTalking();
    expect(fetched.mock.lastCall?.[0]).toBe('/api/v1/voice/session');
    expect(companiesFetchedFor()).toBe('1');
    expect(looks).toBe(1);
  });

  const text = { checking: '', checkingLong: '', ready: '', failed: '', error: () => '' };
  const controls = {
    onProgress: () => undefined,
    onWaiting: () => undefined,
    signal: new AbortController().signal,
  };
  const pressing = (use: () => () => unknown) =>
    function Press() {
      const run = use();
      return (
        <button type="button" onClick={() => void run()}>
          Press
        </button>
      );
    };
  const sent: [string, ReturnType<typeof vi.fn>, number, ReturnType<typeof pressing>][] = [
    [
      'an upload',
      answers.startUpload,
      1,
      pressing(() => {
        const send = useSendFile();
        // jsdom's file reads no bytes.
        const file = Object.assign(new File(['x'], 'leads.csv', { type: 'text/csv' }), {
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
        });
        return async () => {
          // The company may be back by then ("Go on here"), so it can be sent again.
          expect(
            await send(file, { entityId: 1, purpose: 'import' }, controls, text),
          ).toMatchObject({
            status: 'failed',
            canRetry: true,
          });
          tried += 1;
        };
      }),
    ],
    [
      'a paper opened',
      answers.openDocument,
      1,
      pressing(() => {
        const { open: openIt } = useOpenDocument();
        return () => {
          openIt(1, 'paper');
        };
      }),
    ],
    [
      'a vault file opened',
      answers.openKnowledgeFile,
      2,
      pressing(() => {
        const { open: openIt } = useOpenFile(
          answers.openKnowledgeFile as unknown as Parameters<typeof useOpenFile>[0],
        );
        return () => {
          openIt('file');
        };
      }),
    ],
    [
      'taking new leads',
      answers.savePresence,
      1,
      pressing(() => {
        const { set } = useOwnPresences();
        return () => {
          set(1, 'present');
        };
      }),
    ],
  ];
  it.each(sent)('for %s', async (name, action, at, Press) => {
    tried = 0;
    await open(<Press />);
    await settled();
    await click(button('Press'));
    await vi.waitFor(() => {
      expect(looks).toBe(1);
    });
    expect(action.mock.lastCall?.[at]).toMatchObject({ openedFor: [1] });
    await settled();
    expect(tried).toBe(name === 'an upload' ? 1 : 0);
  });
});

it('a talk is work in hand from its start until it ends', async () => {
  const nothing = () => undefined;
  const room: VoiceRoom = {
    onMessage: nothing,
    onConnection: nothing,
    onWeakConnection: nothing,
    onSoundBlocked: nothing,
    startSound: () => Promise.resolve(),
    send: () => Promise.resolve(),
    setMicrophone: () => Promise.resolve(),
    leave: () => Promise.resolve(),
  };
  window.shaktiVoiceRoom = () => Promise.resolve(room);
  fetched.mockResolvedValueOnce(
    Response.json({
      livekit: {},
      limits: { minutesRemainingToday: 30, maxSessionMinutes: 15 },
    }),
  );
  await open(voice(30));
  expect(workInHand()).toBe(false);
  await startTalking();
  expect(workInHand()).toBe(true);
  await click(button(en.voice.live.end));
  await settled();
  expect(workInHand()).toBe(false);
});
