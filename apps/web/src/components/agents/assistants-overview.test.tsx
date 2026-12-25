import type { AgentSettingsDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';
import { renderToPipeableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AssistantsOverview } from './assistants-overview';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'assistants' }),
    ),
}));
vi.mock('./voice-spend-section', () => ({ VoiceSpendSection: () => null }));
vi.mock('../integrations/failed-read', () => ({ FailedRead: () => null }));

/** What the page reads of the settings, with one right earned at two companies. */
const settings = {
  entityId: null,
  coversGroup: true,
  allEnabled: true,
  promotionRule: { windowDays: 90 },
  agents: [],
  voice: {},
  earned: [1, 2].map((entityId) => ({
    entityId,
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    unedited: 40,
    decided: 41,
  })),
} as unknown as AgentSettingsDto;

describe('AssistantsOverview', () => {
  it('names the company in each note, so that no two places of the page share a name', async () => {
    const page = await AssistantsOverview({
      settings,
      spend: { ok: false, error: 'internal', reference: 'r' },
      asked: undefined,
      company: undefined,
      companies: { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' },
      connected: true,
      start: undefined,
      canSetAutonomy: true,
      canSignOff: true,
      canStopVoice: true,
      canChooseAll: true,
    });
    const out = new PassThrough();
    const read = text(out);
    const stream = renderToPipeableStream(page, {
      onAllReady: () => {
        stream.pipe(out);
      },
    });
    const html = await read;
    const names = [...html.matchAll(/role="region" aria-labelledby="([^"]+)"/g)].map(
      ([, id]) => (html.split(`id="${id ?? ''}"`)[1] ?? '').replace(/^[^>]*>/, '').split('</p>')[0],
    );
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    expect(names[0]).toContain('may now do this on its own at Shakti Supreme: ');
    expect(names[1]).toContain('may now do this on its own at Shakti Motor Pumps: ');
  });
});
