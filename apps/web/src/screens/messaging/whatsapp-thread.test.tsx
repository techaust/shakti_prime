import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { WhatsAppThread } from './whatsapp-thread';

// The screen's actions reach the server; nothing here presses anything.
vi.mock('../../actions/messaging', () => ({}));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/concierge', () => ({}));
vi.mock('../../actions/visits', () => ({}));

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
  mediaSummary: null,
  status: 'queued',
  refusal: null,
  sentBy: null,
  sentByName: 'Kiran Joshi',
  createdAt: NOW,
  statusAt: null,
  ...over,
});

function render(messages: WhatsAppMessageDto[], offersHeld = false): string {
  const view: ThreadViewDto = {
    thread: {
      id: ID,
      entityId: 1,
      number: '+919876540051',
      customerName: 'Sunita Meena',
      accountId: ID,
      opportunityId: null,
      assigneeId: null,
      windowOpenUntil: null,
      windowOpen: false,
      optedOut: false,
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
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <WhatsAppThread entityId={1} threadId={ID} initial={view} />
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
}

const { offerHeld: held, offerWaiting, updateHeld } = en.messaging.thread;

describe('a WhatsApp chat', () => {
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

  it('names what the customer sent, and plays a sound or a video where it opens a photo', () => {
    const file = (fileKind: WhatsAppMessageDto['fileKind']) =>
      render([
        message(1, {
          direction: 'inbound',
          kind: 'media',
          isOffer: false,
          templateName: null,
          templateLabel: null,
          templateParams: null,
          status: null,
          fileId: ID,
          fileKind,
        }),
      ]);
    for (const kind of ['sound', 'video'] as const) {
      expect(file(kind)).toContain(en.messaging.thread.fileKind[kind]);
      expect(file(kind)).toContain('>Play<');
    }
    for (const kind of ['photo', 'pdf', 'sticker'] as const) {
      expect(file(kind)).toContain(en.messaging.thread.fileKind[kind]);
      expect(file(kind)).toContain('>Open<');
    }
    expect(file(null)).toContain(en.messaging.thread.file);
  });
});
