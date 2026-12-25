import type { BoardLeadDto, PipelineStageDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { LeadBoardScreen } from './lead-board-screen';

// A card of the board as the server renders it: Call only where the customer may be called, as on
// the list, and the reason in its place.

vi.mock('../../actions/crm', () => ({
  listBoardStageLeads: vi.fn(),
  moveOpportunityStage: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const stage: PipelineStageDto = {
  id: id(1),
  key: 'new',
  name: 'New enquiry',
  kind: 'open',
  position: 1,
} as unknown as PipelineStageDto;

function board(callBlock: BoardLeadDto['callBlock'], mayCall = true): string {
  const card: BoardLeadDto = {
    id: id(2),
    entityId: 1,
    stageId: stage.id,
    state: 'open',
    accountId: id(3),
    customerName: 'Ramesh Choudhary',
    village: 'Phulera',
    ownerId: null,
    ownerName: null,
    stateChangedAt: '2026-12-23T04:30:00.000Z',
    sla: null,
    stageSince: '2026-12-23T04:30:00.000Z',
    size: null,
    sold: false,
    waitsFor: null,
    mayCall,
    callBlock,
    updatedAt: '2026-12-23T04:30:00.000Z',
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <LeadBoardScreen
        initial={{
          pipelineId: id(4),
          counts: [{ stageId: stage.id, count: 1 }],
          perStage: 25,
          items: [card],
          more: [],
          searchCapped: false,
        }}
        stages={[stage]}
        pipelineKey="farmer_pumps"
        filters={{}}
        show="open"
        companies={undefined}
        can={{ write: true, assign: true }}
      />
    </NextIntlClientProvider>,
  );
}

describe('a card of the board', () => {
  it('has Call where the customer may be called', () => {
    expect(board(null)).toContain('aria-label="Call Ramesh Choudhary"');
    expect(board(null, false)).not.toContain('aria-label="Call Ramesh Choudhary"');
  });

  it('has the reason and no Call where they may not', () => {
    for (const [block, words] of [
      ['consent_withdrawn', 'Asked us not to call'],
      ['on_dnd', 'On the do not disturb list'],
      ['no_number', 'No phone number'],
    ] as const) {
      expect(board(block)).toContain(words);
      expect(board(block)).not.toContain('aria-label="Call Ramesh Choudhary"');
      // Whoever makes no calls is told nothing about them.
      expect(board(block, false)).not.toContain(words);
    }
  });
});
