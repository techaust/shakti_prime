import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { lazy, Suspense, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { WhatsAppThread } from './whatsapp-thread';

// The screen's actions reach the server; nothing here presses anything.
vi.mock('../../actions/messaging', () => ({
  loadThread: vi.fn(),
  recheckThread: vi.fn(),
  returnThread: vi.fn(),
  sendWhatsAppMessage: vi.fn(),
  takeOverThread: vi.fn(),
}));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
// A part whose code comes beside the page's is waited for, as the browser waits for it.
vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<ComponentType>) => {
    const Part = lazy(async () => ({ default: await load() }));
    return function Beside(props: object) {
      return (
        <Suspense>
          <Part {...props} />
        </Suspense>
      );
    };
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/concierge', () => ({ loadConciergeDraft: vi.fn() }));
vi.mock('../../actions/visits', () => ({ loadThreadVisitOffers: vi.fn() }));

const ID = '01990000-0000-7000-8000-00000000d001';
const NOW = '2030-03-05T10:00:00.000Z';

const message = (id: number, over: Partial<WhatsAppMessageDto>): WhatsAppMessageDto => ({
  id: `01990000-0000-7000-8000-00000000d1${String(id).padStart(2, '0')}`,
  threadId: ID,
  direction: 'outbound',
  kind: 'template',
  templateName: 'season_offer',
  templateLabel: 'Season offer',
  templateParams: [],
  isOffer: true,
  isHeld: false,
  body: null,
  fileId: null,
  fileKind: null,
  fileState: null,
  mediaSummary: null,
  status: 'queued',
  refusal: null,
  sentBy: null,
  sentByName: 'Kiran Joshi',
  createdAt: NOW,
  statusAt: null,
  ...over,
});

function chat(
  messages: WhatsAppMessageDto[],
  offersHeld = false,
  number: string | null = '+919876540051',
) {
  const view: ThreadViewDto = {
    thread: {
      id: ID,
      entityId: 1,
      number,
      customerName: 'Sunita Meena',
      accountId: ID,
      opportunityId: null,
      assigneeId: null,
      windowOpenUntil: null,
      windowOpen: false,
      // As the chat is read: a number that is gone is sent nothing.
      optedOut: number === null,
      handledBy: 'people',
      handoffReason: null,
      handedOffAt: null,
      lastInboundAt: NOW,
      needsReply: false,
      lastMessage: null,
    } as ThreadViewDto['thread'],
    messages,
    nextCursor: null,
    holders: [],
    templates: [],
    canSend: false,
    assistantOn: false,
    offersHeld,
  };
  return (
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <WhatsAppThread entityId={1} threadId={ID} initial={view} />
    </NextIntlClientProvider>
  );
}

const render = (
  messages: WhatsAppMessageDto[],
  offersHeld = false,
  number?: string | null,
): string => renderToStaticMarkup(chat(messages, offersHeld, number)).replaceAll('&#x27;', "'");

/** The page as the server sends it, with the code that a file's part waits for. */
async function renderWhole(
  messages: WhatsAppMessageDto[],
  number?: string | null,
): Promise<string> {
  const { prelude } = await prerenderToNodeStream(chat(messages, false, number));
  const parts: string[] = [];
  for await (const part of prelude) parts.push(String(part));
  return parts.join('').replaceAll('&#x27;', "'");
}

const { offerHeld: held, offerWaiting, updateHeld } = en.messaging.thread;

/** A chat with one file its customer sent. */
const file = (over: Partial<WhatsAppMessageDto>): Promise<string> =>
  renderWhole([
    message(1, {
      direction: 'inbound',
      kind: 'media',
      isOffer: false,
      templateName: null,
      templateLabel: null,
      templateParams: null,
      status: null,
      sentByName: null,
      fileId: ID,
      fileState: 'ready',
      ...over,
    }),
  ]);

describe('a WhatsApp chat', () => {
  it('says that the words were erased, theirs and ours, once its customer has none', () => {
    const { wordsErased, template } = en.messaging.thread;
    const emptied = { isOffer: false, body: null, templateName: null, templateLabel: null };
    const theirs = message(1, {
      ...emptied,
      direction: 'inbound',
      kind: 'text',
      templateParams: null,
    });
    const press = message(2, {
      ...emptied,
      direction: 'inbound',
      kind: 'button',
      templateParams: null,
    });
    const ours = message(3, { ...emptied, kind: 'text', templateParams: null });
    expect(render([theirs, press, ours], false, null).split(wordsErased)).toHaveLength(4);
    // A template we sent keeps its name, which says what it was, and a message with words has them.
    const named = render([message(4, { templateParams: null })], false, null);
    expect(named).toContain(template.replace('{name}', 'Season offer'));
    expect(named).not.toContain(wordsErased);
    expect(
      render([message(5, { ...emptied, kind: 'text', body: 'Friday at ten.' })], false, null),
    ).not.toContain(wordsErased);
    // In a chat that has its number, a message without words lost none.
    expect(render([theirs, press, ours])).not.toContain(wordsErased);
  });

  it('says that a file was erased, with nothing to open, and that nobody stopped the messages', async () => {
    const { fileErased, optedOut, optedOutNote, readOnly } = en.messaging.thread;
    const sent = (fileKind: WhatsAppMessageDto['fileKind']) =>
      message(1, {
        direction: 'inbound',
        kind: 'media',
        isOffer: false,
        templateName: null,
        templateLabel: null,
        templateParams: null,
        status: null,
        sentByName: null,
        fileId: ID,
        fileKind,
        fileState: 'ready',
      });
    for (const kind of ['photo', 'sound'] as const) {
      const emptied = await renderWhole([sent(kind)], null);
      expect(emptied).toContain(fileErased);
      expect(emptied).not.toMatch(/>(Play|Open)</);
      for (const line of [optedOut, optedOutNote, readOnly]) expect(emptied).not.toContain(line);
      const whole = await renderWhole([sent(kind)]);
      expect(whole).toMatch(/>(Play|Open)</);
      expect(whole).not.toContain(fileErased);
    }
  });

  it('says why an offer waits while the number is rated Low, on that offer alone', () => {
    const rest = [
      message(2, { isOffer: false }),
      message(3, { status: 'delivered' }),
      message(4, { kind: 'text', isOffer: false, body: 'The engineer comes on Friday.' }),
    ];
    expect(render([message(1, {}), ...rest], true).split(held)).toHaveLength(2);
    expect(render(rest, true)).not.toContain(held);
    expect(render([message(1, {}), ...rest])).not.toContain(held);
  });

  it('goes on saying a held offer does not go by itself once the rating is better', () => {
    expect(render([message(1, { isHeld: true })])).toContain(offerWaiting);
    expect(render([message(1, { isHeld: true })], true)).toContain(held);
    expect(render([message(1, { isHeld: true, status: 'sent' })])).not.toContain(offerWaiting);
    // One the system sent by itself, a quote or an order's update: staff cannot send it again.
    for (const low of [true, false]) {
      const update = render([message(1, { isHeld: true, sentByName: null })], low);
      expect(update).toContain(updateHeld);
      for (const other of [held, offerWaiting]) expect(update).not.toContain(other);
    }
  });

  it('names what the customer sent, and plays a sound or a video where it opens a photo', async () => {
    for (const kind of ['sound', 'video'] as const) {
      expect(await file({ fileKind: kind })).toContain(en.messaging.thread.fileKind[kind]);
      expect(await file({ fileKind: kind })).toContain('>Play<');
    }
    for (const kind of ['photo', 'pdf', 'sticker'] as const) {
      expect(await file({ fileKind: kind })).toContain(en.messaging.thread.fileKind[kind]);
      expect(await file({ fileKind: kind })).toContain('>Open<');
    }
    expect(await file({ fileKind: null, fileState: null })).toContain(en.messaging.thread.file);
  });

  it('offers no button for a file still in its checks or refused by them, and says so', async () => {
    const { fileChecking, fileRefused } = en.messaging.thread;
    for (const fileKind of ['photo', 'pdf', 'sound', 'video', 'sticker'] as const) {
      for (const [fileState, says] of [
        ['checking', fileChecking],
        ['refused', fileRefused],
      ] as const) {
        const shown = await file({ fileKind, fileState });
        expect(shown).toContain(says);
        expect(shown).not.toMatch(/>(Play|Open)</);
      }
    }
  });

  it('says a video came and what to ask for, where none is kept', async () => {
    const shown = await file({
      fileId: null,
      fileKind: null,
      fileState: null,
      mediaSummary: { contentType: 'video/mp4', verdict: 'not_kept' },
    });
    expect(shown).toContain(en.messaging.thread.videoNotKept);
    expect(shown).not.toContain(en.messaging.thread.removed.noticePlain);
    expect(shown).not.toMatch(/>(Play|Open)</);
  });
});
