// @vitest-environment jsdom
import type { ProjectPapersDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { PapersWanted } from './papers-wanted';

// The papers a project of the customer still needs from them, with the real React: what is said
// before the customer is asked, what is sent, and that a step asked for today has no button.

const sent = vi.hoisted(() => ({ ask: vi.fn<(...input: unknown[]) => unknown>() }));
vi.mock('../../actions/document-collection', () => ({
  askForDocuments: (...input: unknown[]) => Promise.resolve(sent.ask(...input)),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const asked = (askedToday: boolean): ProjectPapersDto['asks'] => ({
  survey: { askedAt: '2026-12-23T04:30:00.000Z', askedToday, outcome: 'queued' },
});

const show = (over: Partial<ProjectPapersDto> = {}) =>
  mount(
    <PapersWanted
      papers={{
        entityId: 1,
        projectId: 'p1',
        accountId: 'a1',
        stepKey: 'survey',
        neededNow: [],
        neededLater: [],
        missingOf: { survey: ['identity_proof', 'site_photos'] },
        filed: [],
        filedUnseen: [],
        asks: {},
        toFile: 0,
        mayFile: false,
        fileElsewhere: [],
        surveyOpen: false,
        ...over,
      }}
      projectNo="PRJ-0007"
      name="Ramesh Choudhary"
    />,
  );
const band = () => document.querySelector('[role="region"]');

afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

describe('the papers a customer is asked for', () => {
  it('names them, asks before the message goes, and sends the step once with what it named', async () => {
    sent.ask.mockReturnValue({ ok: true, data: {} });
    await show();
    expect(band()?.textContent).toContain('2 papers are missing for project PRJ-0007');
    expect(band()?.textContent).toContain('Identity proof and Site photos');
    await click(button('Ask on WhatsApp'));
    await settled();
    expect(sent.ask).not.toHaveBeenCalled();
    const question = document.querySelector('[role="dialog"], [role="alertdialog"]');
    expect(question?.textContent).toContain('Ask Ramesh Choudhary for papers?');
    // Our own photos of the site are not asked of the customer, and the question says so.
    expect(question?.textContent).toContain('do not come from the customer: Site photos.');
    const yes = [...(question?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Ask on WhatsApp',
    );
    await click(yes as HTMLElement);
    await settled();
    expect(sent.ask).toHaveBeenCalledTimes(1);
    expect(sent.ask.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      projectId: 'p1',
      stepKey: 'survey',
      seen: { requirementKeys: ['identity_proof', 'site_photos'] },
    });
  });

  it('says when it was asked for today, and offers no second time', async () => {
    await show({ asks: asked(true) });
    expect(band()?.textContent).toContain(
      'Asked on 23-12-2026. Sent on WhatsApp. You can ask again tomorrow.',
    );
    expect(document.querySelector('button')).toBeNull();
    await unmount();
    await show({ asks: asked(false) });
    expect(button('Ask on WhatsApp')).toBeDefined();
  });

  it('offers nothing where the customer gives none of them', async () => {
    await show({ missingOf: { survey: ['site_photos'] } });
    expect(band()?.textContent).toContain('One paper is missing');
    expect(document.querySelector('button')).toBeNull();
  });

  it('is not there while nothing is missing', async () => {
    await show({ missingOf: {} });
    expect(band()).toBeNull();
  });
});
