// @vitest-environment jsdom
import type { ProjectDocumentAsksDto } from '@shakti/contracts';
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

type Step = ProjectDocumentAsksDto['steps'][number];
const NOW = '2026-12-23T06:00:00.000Z';
const survey: Step = {
  stepKey: 'survey',
  missing: ['identity_proof', 'electricity_bill'],
  lastAsk: null,
};
const asked = (requestedAt: string) =>
  ({ requestedAt, sendOutcome: 'queued', closeReason: null }) as Step['lastAsk'];

const show = (steps: Step[]) =>
  mount(
    <PapersWanted
      asks={{
        entityId: 1,
        projectId: 'p1',
        accountId: 'a1',
        steps,
        waiting: 0,
      }}
      projectNo="PRJ-0007"
      name="Ramesh Choudhary"
      now={NOW}
    />,
  );
const band = () => document.querySelector('[role="region"]');

afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

describe('the papers a customer is asked for', () => {
  it('names them, asks before the message goes, and sends the step once', async () => {
    sent.ask.mockReturnValue({ ok: true, data: {} });
    await show([survey]);
    expect(band()?.textContent).toContain('2 papers are missing for project PRJ-0007');
    expect(band()?.textContent).toContain('Identity proof and Electricity bill');
    expect(band()?.textContent).toContain('Not asked yet.');
    await click(button('Ask on WhatsApp'));
    await settled();
    expect(sent.ask).not.toHaveBeenCalled();
    const question = document.querySelector('[role="dialog"], [role="alertdialog"]');
    expect(question?.textContent).toContain('Ask Ramesh Choudhary on WhatsApp?');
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
    });
  });

  it('says when it was asked for today, and offers no second time', async () => {
    await show([{ ...survey, lastAsk: asked('2026-12-23T04:30:00.000Z') }]);
    expect(band()?.textContent).toContain('Asked on 23-12-2026 10:00. Sent on WhatsApp.');
    expect(document.querySelector('button')).toBeNull();
  });

  it('is not there while nothing is missing', async () => {
    await show([{ ...survey, missing: [] }]);
    expect(band()).toBeNull();
  });
});
