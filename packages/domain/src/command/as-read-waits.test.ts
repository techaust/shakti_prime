import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { commands } from './registry';

/*
 * What a person read is what happens (AGENTS.md §5, "What the page showed"). These commands hold a
 * press to what its page showed, and their screens do not send it yet: each is built anew on the
 * branch named. That branch sends the facts, makes them required in the contract (but for a command
 * that also runs with nothing read) and takes the line out. The list is empty when all have.
 */
const WAITS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'feat/vs-visits': {
    'projects.slot.confirm': 'The schedule: Confirm a visit',
    'projects.slot.move': 'The schedule: Move a visit',
    'projects.slot.cancel': 'The schedule: Cancel a visit',
    'projects.crew.save': 'The schedule: A crew',
  },
  'feat/vs-customers': {
    'crm.account.update': 'A customer: Edit',
    'crm.contact.update': "A customer's person: Edit",
    'crm.site.upsert': "A customer's site: Edit",
  },
  'feat/vs-leads': {
    'crm.opportunity.assign': 'A lead: Give to',
    'crm.opportunity.stage.move': 'A lead: Move to a stage',
    'messaging.message.send': 'A chat: Send',
    'calls.call.dial': 'A lead: Call',
  },
  'feat/vs-projects': {
    'projects.subsidy.gate.approve': 'A subsidy: Approve the papers',
    'documents.request.create': "A customer's papers: Ask for",
  },
  'feat/vs-settings-work': {
    'crm.commission_rule.set': 'Settings, work: Commission',
  },
  'feat/vs-settings-systems': {
    'tally.connector.rotate': "Settings, systems: Tally's key",
    'privacy.contact.set': 'Settings, systems: The privacy contact',
  },
  'feat/vs-people-hr': {
    'hr.incentive.confirm_month': 'Incentives: Confirm the month',
    'hr.salary_sheet.issue': 'Salary sheet: Make',
  },
  'feat/vs-assistants': {
    'knowledge.playbook.approve': 'A playbook rule: Approve',
    'knowledge.playbook.edit': 'A playbook rule: Edit',
    'knowledge.playbook.retire': 'A playbook rule: Retire',
    'knowledge.transcript.correct': "A recording's text: Correct",
  },
  'feat/vs-shell-panels': {
    'notifications.notice.read_all': 'Notices: Mark all as read',
  },
};

/** Of them, those that also run with nothing read: `seen` stays optional for good, and why. */
const ALSO_WITHOUT_A_PAGE: Readonly<Record<string, string>> = {
  'projects.slot.confirm': 'a visit booked from its project, in the change that proposes it',
  'crm.opportunity.stage.move': 'the result of a call, which moves its lead on',
  'crm.opportunity.assign': "an assistant's draft that a person approves, and a voice command",
  'documents.request.create': "an assistant's draft that a person approves",
  'crm.site.upsert': 'a new site, and the field app, which sends `editedAt` in its place',
  'projects.crew.save': 'a new crew, which nobody has read',
  'messaging.message.send': 'an approved template of the Caller Co-pilot',
  'knowledge.playbook.retire': 'a conflict settled by retiring the other rule',
};

type Shape = Readonly<Record<string, z.ZodType | undefined>>;

/** The fields of a command's input: of each kind of it, when it has more than one. */
function shapesOf(name: string): Shape[] {
  const input = commands[name]?.input as
    { shape?: Shape; options?: { shape: Shape }[] } | undefined;
  return input?.options?.map((o) => o.shape) ?? [input?.shape ?? {}];
}

describe('the screens that do not send yet what they showed', () => {
  it.each(
    Object.values(WAITS)
      .flatMap((screens) => Object.entries(screens))
      .map(([name, screen]) => ({ name, screen })),
  )('$name: $screen', ({ name }) => {
    for (const shape of shapesOf(name)) {
      const facts = shape.seen ?? shape.seenNewestId;
      expect(facts, `${name} takes nothing of its page`).toBeDefined();
      expect(facts?.safeParse(undefined).success, `${name}: its screen sends nothing yet`).toBe(
        true,
      );
    }
  });

  it('names no other command as one that also runs with nothing read', () => {
    const waiting = Object.values(WAITS).flatMap((screens) => Object.keys(screens));
    expect(Object.keys(ALSO_WITHOUT_A_PAGE).filter((name) => !waiting.includes(name))).toEqual([]);
  });
});
