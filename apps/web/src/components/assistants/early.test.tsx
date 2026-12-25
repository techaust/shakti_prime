// @vitest-environment jsdom
import type { ReactElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, unmount } from '../../testing/mount';
import { AddFileButton } from '../knowledge/add-file-button';
import { DraftRules, NewRule } from '../knowledge/new-rule';
import { InboxScreen } from '../agents/inbox-screen';
import { VoiceScreen } from '../voice/voice-screen';

// What a press opens is here before it is pressed: with the signal gone by then it could not come,
// and the page would give way to the error screen, with what was typed on it.

const fetched = vi.hoisted(() => new Set<string>());
const noted = vi.hoisted(() => (name: string) => async (original: () => Promise<unknown>) => {
  fetched.add(name);
  return (await original()) as Record<string, unknown>;
});
vi.mock('../agents/add-together', noted('Add both'));
vi.mock('../agents/quote-suggestion-panel', noted('a suggested quote'));
vi.mock('../agents/inbox-leaving', noted('the question on the way out'));
vi.mock('../knowledge/add-file-dialog', noted('Add a file'));
vi.mock('../knowledge/directive-form-dialog', noted('the form of a rule'));
vi.mock('../knowledge/draft-from-file-dialog', noted('Draft from a file'));
vi.mock('../voice/typed-question', noted('the box to type in'));
vi.mock('../ask/ask-turn', noted('an answer'));
vi.mock('../../actions/agents', () => ({}));
vi.mock('../../actions/knowledge', () => ({}));
vi.mock('../../actions/playbook', () => ({}));
vi.mock('../../actions/voice', () => ({}));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const writer = {
  companies: [{ id: 1, name: 'Shakti Supreme' }],
  allCompanies: false,
  readsManagement: true,
};

const pages: [string, ReactElement, string[]][] = [
  [
    'the Agent Inbox',
    <InboxScreen
      key="inbox"
      initial={{ items: [], nextCursor: null }}
      counts={[]}
      companies={{ 1: 'Shakti Supreme' }}
      person="01990000-0000-7000-8000-000000000a01"
    />,
    ['Add both', 'a suggested quote', 'the question on the way out'],
  ],
  [
    'Files',
    <AddFileButton
      key="files"
      writer={{
        sensitivities: ['staff_ai_ok'],
        limit: { contentTypes: [], maxBytes: 1, recordingMaxBytes: 1 },
        companies: writer.companies,
        allCompanies: false,
      }}
    />,
    ['Add a file'],
  ],
  [
    'the Playbook',
    <div key="playbook">
      <NewRule writer={writer} />
      <DraftRules writer={writer} />
    </div>,
    ['the form of a rule', 'Draft from a file'],
  ],
  [
    'Talk to Shakti',
    <VoiceScreen
      key="voice"
      setUp
      canAsk
      minutesLeft={10}
      sessionMaxMinutes={5}
      companies={writer.companies}
      reader={{ playbook: false }}
    />,
    ['the box to type in'],
  ],
];

beforeEach(() => {
  fetched.clear();
});
afterEach(unmount);

it.each(pages)(
  '%s has what a press opens before it is pressed',
  async (_name, page, parts) => {
    await mount(page);
    await vi.waitFor(
      () => {
        expect([...fetched]).toEqual(expect.arrayContaining(parts));
      },
      { timeout: 20_000 },
    );
  },
  30_000,
);
