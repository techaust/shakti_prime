// @vitest-environment jsdom
import type { BoardLeadDto, LeadBoardDto, PipelineStageDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, mount, settled, unmount } from '../../testing/mount';

const move = vi.hoisted(() => vi.fn<(...sent: unknown[]) => Promise<unknown>>());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../actions/crm', () => ({ moveOpportunityStage: move, listBoardStageLeads: vi.fn() }));

const { LeadBoardScreen } = await import('./lead-board-screen');
await import('./moved-meanwhile');

const NOW = '2030-03-05T10:00:00.000Z';
const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;
const stage = (n: number, name: string): PipelineStageDto => ({
  id: id(`f00${String(n)}`),
  key: name.toLowerCase(),
  name,
  kind: 'open',
});
const [fresh, contacted, sized] = [stage(1, 'New'), stage(2, 'Contacted'), stage(3, 'Sized')];
const lead: BoardLeadDto = {
  id: id('c001'),
  entityId: 1,
  stageId: fresh.id,
  state: 'open',
  accountId: id('d001'),
  customerName: 'Dhanna Ram Bairwa',
  village: 'Sanganer',
  ownerId: null,
  ownerName: null,
  stateChangedAt: NOW,
  sla: null,
  stageSince: NOW,
  size: null,
  sold: false,
  waitsFor: null,
  mayCall: true,
  callBlock: null,
  updatedAt: NOW,
};
const board: LeadBoardDto = {
  pipelineId: id('b001'),
  perStage: 25,
  items: [lead],
  counts: [{ stageId: fresh.id, count: 1 }],
  more: [],
  searchCapped: false,
};

const show = (initial = board) =>
  mount(
    <LeadBoardScreen
      initial={initial}
      stages={[fresh, contacted, sized]}
      pipelineKey="pumps"
      filters={{}}
      show="open"
      companies={undefined}
      can={{ write: true, assign: false }}
    />,
  );

const column = (of: PipelineStageDto) =>
  [...document.querySelectorAll('section')].find((one) =>
    one.querySelector('h2, h3')?.textContent.includes(of.name),
  );
/** Drags the card from where it stands onto another stage. */
async function drag(to: PipelineStageDto): Promise<void> {
  const send = (target: Element | null | undefined, type: string) =>
    acted(() => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { dataTransfer: { setData: () => undefined } });
      target?.dispatchEvent(event);
    });
  await send(document.querySelector('[draggable="true"]'), 'dragstart');
  await send(column(to), 'drop');
  await settled();
}

afterEach(async () => {
  await unmount();
  move.mockReset();
});

describe('a card dragged to another stage', () => {
  it('goes from the stage it stands in, and to where a colleague moved it meanwhile', async () => {
    await show();
    move.mockResolvedValueOnce({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['stageId'],
        now: { stageId: contacted.id },
        by: { kind: 'person', name: 'Rekha Yadav' },
        at: NOW,
      },
    });
    await drag(sized);
    expect(move.mock.calls[0]?.[0]).toMatchObject({
      opportunityId: lead.id,
      stageId: sized.id,
      seen: { stageId: fresh.id },
    });
    const said = document.body.textContent;
    for (const words of [
      en.common.changed.heading,
      en.leadBoard.moveDialog.stageOf.replace('{name}', lead.customerName),
      'Rekha Yadav',
    ]) {
      expect(said).toContain(words);
    }
    expect(column(contacted)?.textContent).toContain(lead.customerName);

    move.mockResolvedValueOnce({
      ok: true,
      data: { ...lead, stageId: sized.id, updatedAt: NOW },
    });
    await drag(sized);
    expect(move.mock.calls[1]?.[0]).toMatchObject({ seen: { stageId: contacted.id } });
    expect(column(sized)?.textContent).toContain(lead.customerName);
    expect(document.body.textContent).not.toContain(en.common.changed.heading);
  });
});

describe('a card of the board', () => {
  const call = () => document.querySelector(`[aria-label="Call ${lead.customerName}"]`);
  const showCard = async (card: Partial<BoardLeadDto>) => {
    await unmount();
    await show({ ...board, items: [{ ...lead, ...card }] });
  };

  it('has Call where the customer may be called', async () => {
    await showCard({});
    expect(call()).not.toBeNull();
    await showCard({ mayCall: false });
    expect(call()).toBeNull();
  });

  it.each([
    ['consent_withdrawn', 'Asked us not to call'],
    ['on_dnd', 'On the do not disturb list'],
    ['no_number', 'No phone number'],
  ] as const)('has the reason and no Call where they may not: %s', async (callBlock, words) => {
    await showCard({ callBlock });
    expect(document.body.textContent).toContain(words);
    expect(call()).toBeNull();
    // Whoever makes no calls is told nothing about them.
    await showCard({ callBlock, mayCall: false });
    expect(document.body.textContent).not.toContain(words);
  });
});
