import type { InboxItemDto } from '@shakti/contracts';

// Items of the Agent Inbox for its tests. No real person.

const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/** A suggestion that waits for a yes: a call to plan, unless `over` says otherwise. */
export function suggestion(
  n: number,
  customer: string | null,
  over: Partial<InboxItemDto> = {},
): InboxItemDto {
  return {
    id: id(n),
    entityId: 1,
    kind: 'agent_suggestion',
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    autonomy: 'needs_approval',
    subjectType: 'opportunity',
    subjectId: id(n + 1000),
    subjectName: customer,
    accountId: customer === null ? null : id(n + 2000),
    assigneeId: null,
    refusalReason: null,
    visitEnded: false,
    project: null,
    answers: null,
    summary: [
      { name: 'assigneeId', kind: 'person', value: id(9000), label: 'Priya' },
      { name: 'kind', kind: 'code', value: 'callback', label: null },
    ],
    fields: [
      { name: 'dueAt', kind: 'date_time', value: '2026-12-01T04:30:00.000Z', maxLength: null },
      { name: 'title', kind: 'text', value: `Call ${customer ?? 'them'}`, maxLength: 80 },
    ],
    segment: null,
    note: null,
    consentChannel: null,
    createdAt: new Date(Date.UTC(2026, 10, 30, 6, 0) - n * 60_000).toISOString(),
    ...over,
  };
}

/** A drafted WhatsApp reply to what the customer asked. */
export function reply(n: number, customer: string, over: Partial<InboxItemDto> = {}): InboxItemDto {
  return suggestion(n, customer, {
    agent: 'agent:concierge',
    actionType: 'messaging.reply.send',
    summary: [],
    answers: {
      threadId: id(n + 3000),
      body: `Is it in stock? asks ${customer}`,
      sentAt: '2026-11-30T05:00:00.000Z',
      wroteAgainAt: null,
    },
    fields: [
      { name: 'body', kind: 'text', value: `Yes, it is in stock, ${customer} ji.`, maxLength: 600 },
    ],
    ...over,
  });
}

/** An enquiry a colleague passed on. */
export function passedOn(
  n: number,
  customer: string,
  over: Partial<InboxItemDto> = {},
): InboxItemDto {
  return suggestion(n, customer, {
    kind: 'routed_work',
    agent: null,
    actionType: null,
    autonomy: null,
    subjectType: 'account',
    segment: 'farmer_pumps',
    summary: [],
    fields: [],
    ...over,
  });
}
