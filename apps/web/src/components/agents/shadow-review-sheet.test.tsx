import type { ShadowSampleDraftDto, ShadowSampleDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { DOCUMENT_STEP_KEYS } from '../../screens/document-values';
import { ShadowReviewSheet } from './shadow-review-sheet';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'agents' }),
    ),
}));

/** The sheet of one Orchestrator suggestion, as text a reader sees. */
async function sheetOf(draft: ShadowSampleDraftDto): Promise<string> {
  const sample: ShadowSampleDto = {
    entityId: 1,
    from: '2026-11-01',
    to: '2026-11-30',
    proposals: 1,
    compared: true,
    items: [
      {
        actionId: '01990000-0000-7000-8000-00000000e001',
        actionType: 'documents.request.create',
        createdAt: '2026-11-10T06:30:00.000Z',
        opportunityId: null,
        projectId: '01990000-0000-7000-8000-00000000e002',
        accountId: null,
        customerName: null,
        asked: null,
        draft,
        did: null,
        state: 'shadowed',
        agreement: 'open',
      },
    ],
    filtered: [],
  };
  const sheet = await ShadowReviewSheet({ sample, companyName: 'Agro Solar Hub', replies: false });
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {sheet}
    </NextIntlClientProvider>,
  );
}

const papersOf = (stepKey: string | null) => sheetOf({ kind: 'documents', stepKey });

describe('the review sheet’s step names', () => {
  it('names every step only PM Surya Ghar has as the subsidy screen does', async () => {
    // The survey is a step of both flows, under its standard name: a suggestion holds no flow.
    const keys = DOCUMENT_STEP_KEYS.surya_ghar.filter((key) => key !== 'survey');
    expect(keys).toHaveLength(9);
    for (const key of keys) {
      const name = en.subsidy.stages[key];
      expect(await papersOf(key), key).toContain(`Ask the customer for the papers of ${name}`);
      expect(
        // The apostrophe of the sentence is written as an entity in the page.
        await sheetOf({ kind: 'alert', stepKey: key, stepTitle: null }),
        key,
      ).toContain(`owner that ${name} is late`);
    }
  });

  it('names a standard step by its own name, and an Executive’s step by its title', async () => {
    for (const key of DOCUMENT_STEP_KEYS.standard) {
      expect(await papersOf(key), key).toContain(`the papers of ${en.projects.defaultSteps[key]}<`);
    }
    expect(
      await sheetOf({ kind: 'alert', stepKey: 'net_metering', stepTitle: 'Second meter visit' }),
    ).toContain('owner that Second meter visit is late');
  });

  it('falls back to the words of a key it does not know', async () => {
    expect(await papersOf('site_clearing')).toContain('the papers of site clearing');
    expect(await papersOf(null)).toContain(en.agents.shadowPack.review.unknownStep);
  });
});
