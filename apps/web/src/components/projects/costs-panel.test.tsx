import type { CostLineDto, ProjectCostsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CostsPanel } from './costs-panel';

vi.mock('../../actions/project-qc', () => ({
  addCostLine: vi.fn(),
  reverseCostLine: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const PERSON = '01990000-0000-7000-8000-00000000d001';

function line(overrides: Partial<CostLineDto>): CostLineDto {
  return {
    id: '01990000-0000-7000-8000-00000000d010',
    entityId: 1,
    projectId: '01990000-0000-7000-8000-00000000d002',
    kind: 'labour',
    vendorId: null,
    vendorName: null,
    quantity: '2.500',
    rate: '1200.00',
    amount: '3000.00',
    note: 'Two and a half days of fitters',
    reversesId: null,
    reversedById: null,
    createdAt: '2026-11-28T06:30:00.000Z',
    createdBy: PERSON,
    ...overrides,
  };
}

function render(costs: ProjectCostsDto, canWrite = true): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CostsPanel
        entityId={1}
        projectId="01990000-0000-7000-8000-00000000d002"
        costs={costs}
        contractors={[]}
        canWrite={canWrite}
      />
    </NextIntlClientProvider>,
  );
}

/** The phone's card list of the charges: the `md:hidden` list named by the table's caption. */
function phoneList(html: string): string {
  const start = html.indexOf(
    '<ul class="flex flex-col gap-2 md:hidden" aria-label="Charges on this project"',
  );
  expect(start).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf('</ul>', start) + 5);
}

describe('the Costs tab on a phone (the prep’s phone failure)', () => {
  const costs: ProjectCostsDto = {
    lines: [line({})],
    lineCount: 1,
    total: '3000.00',
    people: [{ id: PERSON, name: 'Arvind Mehta' }],
  };

  it('shows each charge as a card with every figure and Reverse in view', () => {
    const list = phoneList(render(costs));
    for (const text of [
      'Labour',
      '2.5',
      '₹1,200.00',
      '₹3,000.00',
      'Two and a half days of fitters',
      'Arvind Mehta',
      '>Reverse</span></button>',
    ]) {
      expect(list).toContain(text);
    }
  });

  it('keeps the table for wider screens only, so nothing is squeezed into a phone', () => {
    const html = render(costs);
    expect(html).toMatch(/class="[^"]*\bhidden\b[^"]*\bmd:block\b[^"]*"><table/);
    expect(html).toContain('<caption class="sr-only">Charges on this project</caption>');
  });

  it('offers no Reverse on a phone for a reversal, a reversed charge, or a reader who may not write', () => {
    const reversed: ProjectCostsDto = {
      ...costs,
      lines: [
        line({
          id: '01990000-0000-7000-8000-00000000d011',
          reversesId: costs.lines[0]?.id ?? null,
        }),
        line({ reversedById: '01990000-0000-7000-8000-00000000d011' }),
      ],
      lineCount: 2,
      total: '0.00',
    };
    const list = phoneList(render(reversed));
    expect(list).not.toContain('>Reverse</span></button>');
    expect(list).toContain('Reverses an earlier charge');
    expect(list).toContain('Reversed');
    expect(phoneList(render(costs, false))).not.toContain('>Reverse</span></button>');
  });
});
