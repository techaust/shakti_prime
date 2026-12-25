// @vitest-environment jsdom
import type { Account360Dto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { CustomerDialog } from './customer-dialogs';

// Add a tag on a customer's page: with several leads it asks which one the tag goes on, and with one
// it asks nothing about it.

const sent = vi.hoisted(() => ({ tagLead: vi.fn<(...input: unknown[]) => unknown>() }));
vi.mock('../../actions/crm', () => ({
  tagLead: (...input: unknown[]) => Promise.resolve(sent.tagLead(...input)),
  createTag: vi.fn(),
  archiveTag: vi.fn(),
}));
vi.mock('../../actions/customers', () => ({ addContact: vi.fn() }));
vi.mock('../../actions/quotes', () => ({ listTierOptions: vi.fn(), setCustomerTier: vi.fn() }));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/pin-codes', () => ({ lookupPin: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/customers',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const TAG = { id: id(9), entityId: 1, name: 'Subsidy', archivedAt: null };
const lead = (n: number, change: object = {}) => ({
  id: id(n),
  pipelineName: 'Farmer pumps',
  stageName: 'New enquiry',
  state: 'open',
  ownerId: null,
  ownerName: null,
  village: 'Phulera',
  createdAt: '2026-12-05T04:30:00.000Z',
  updatedAt: '2026-12-05T04:30:00.000Z',
  tags: [],
  unreviewedSizings: [],
  ...change,
});
const show = (leads: object[]) =>
  mount(
    <CustomerDialog
      dialog={{ kind: 'tag' }}
      view={{ entityId: 1, leads, tags: [TAG], canManageTags: false } as unknown as Account360Dto}
      proofLimit={undefined}
      returnFocusTo={() => []}
      onDone={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
const select = (name: string) => document.querySelector<HTMLSelectElement>(`[name="${name}"]`);
const choose = (box: HTMLSelectElement | null, value: string) =>
  acted(() => {
    if (box === null) throw new Error('no such box');
    box.value = value;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });

afterEach(async () => {
  await unmount();
  sent.tagLead.mockReset();
});

describe('Add a tag', () => {
  it('asks which lead where there are several, each by its work, village and day', async () => {
    sent.tagLead.mockReturnValue({ ok: true, data: {} });
    const closed = lead(2, { state: 'won', createdAt: '2025-01-10T04:30:00.000Z' });
    await show([lead(1), closed]);
    await settled();
    const which = select('opportunityId');
    expect([...(which?.options ?? [])].map((option) => option.textContent)).toEqual([
      'Choose one',
      'Farmer pumps, Phulera, 05-12-2026',
      'Farmer pumps, Phulera, 10-01-2025',
    ]);
    // Nothing is chosen for the person, and nothing is sent until they have.
    await choose(select('tagId'), TAG.id);
    await click(button('Add'));
    await settled();
    expect(sent.tagLead).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Choose the lead the tag goes on.');
    expect(document.activeElement).toBe(which);
    // A closed lead can be given one.
    await choose(which, closed.id);
    await click(button('Add'));
    await settled();
    expect(sent.tagLead.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      opportunityId: closed.id,
      tagId: TAG.id,
    });
  });

  it('asks nothing about the lead where there is one', async () => {
    sent.tagLead.mockReturnValue({ ok: true, data: {} });
    await show([lead(1)]);
    await settled();
    expect(select('opportunityId')).toBeNull();
    await choose(select('tagId'), TAG.id);
    await click(button('Add'));
    await settled();
    expect(sent.tagLead.mock.calls[0]?.[0]).toMatchObject({ opportunityId: id(1) });
  });
});
