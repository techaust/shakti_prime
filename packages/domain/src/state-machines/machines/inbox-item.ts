import { INBOX_ITEM_STATES, type InboxItemState } from '@shakti/contracts';
import { defineMachine } from '../define-machine';

export type InboxItemEvent = 'file' | 'decide' | 'route' | 'complete' | 'assign';

export interface InboxItemRecord {
  state: InboxItemState | null;
}

/**
 * An item of a person's Agent Inbox (docs/03-roadmap-appendix/phase1.md §7.1): open until someone it is for
 * decides on it. An agent's suggestion is done when it is approved, edited, rejected or dismissed;
 * routed work (an enquiry passed to the colleague who looks after the customer, §8.1) when its
 * person marks it done, or when the lead it is about is given to somebody.
 */
export const inboxItemMachine = defineMachine<
  InboxItemState,
  InboxItemEvent,
  InboxItemRecord,
  Record<string, never>
>({
  name: 'inbox_item',
  title: 'Inbox item',
  summary:
    '`inbox_items.state`. An agent’s suggestion, or work routed to someone, in the Agent Inbox of the person, team or company it is for; scope follows `agents.inbox.act` with the assignee as the owner, and routed work is only for its person and for who may give its lead to somebody.',
  sources: [
    'docs/03-roadmap-appendix/phase1.md §7.1',
    'docs/03-roadmap-appendix/phase1.md §8.1',
    'PRD AI-04',
    'PRD RPT-04',
    'DATABASE §6.9',
  ],
  states: INBOX_ITEM_STATES,
  initial: 'open',
  terminal: ['done'],
  stored: { table: 'inbox_items', stateColumn: 'state', changedAtColumn: 'done_at' },
  transitions: [
    {
      from: 'new',
      event: 'file',
      to: 'open',
      permission: null,
      permissionByInput: 'the permission of the command the suggestion runs (`agents.run.record`)',
      note: 'Filed by an agent with the action it proposes; only an agent files a suggestion.',
    },
    {
      from: 'new',
      event: 'route',
      to: 'open',
      permission: 'crm.lead.write',
      note: 'An enquiry refused because a colleague looks after the customer, filed by the person who took it as routed work for that colleague (`crm.enquiry.route`).',
    },
    {
      from: ['open'],
      event: 'decide',
      to: 'done',
      permission: 'agents.inbox.act',
      note: 'With the decision on its action: approved, edited, rejected or dismissed.',
    },
    {
      from: ['open'],
      event: 'complete',
      to: 'done',
      permission: 'agents.inbox.act',
      note: 'Routed work dealt with by the person it was handed to, or by who may give its lead to somebody (`agents.inbox.complete`).',
    },
    {
      from: ['open'],
      event: 'assign',
      to: 'done',
      permission: null,
      permissionByInput: 'the permission of the command that gives the lead',
      note: 'Routed work about a lead, closed as the lead is given to somebody (`crm.opportunity.assign`, `crm.opportunity.hand_over`).',
    },
  ],
});
