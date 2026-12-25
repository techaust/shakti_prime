// @vitest-environment jsdom
import type {
  AgentSettingDto,
  DealerStandingRowDto,
  ItemDetailDto,
  KitDetailDto,
  PricesOnListsDto,
  SubsidyFlowDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { boxOf, button, click, mount, settled, typeIn, unmount } from '../../testing/mount';
import { AssistantForm } from '../agents/assistant-form';
import { CurveFormDialog } from '../catalogue/curve-form';
import { ItemForm } from '../catalogue/item-form';
import { KitForm } from '../catalogue/kit-form';
import { CreditFormDialog } from '../dealer-credit/credit-forms';
import { SetPriceButton } from '../pricing/set-price';
import { AnswerForm } from '../projects/answer-form';
import { ChargeForm } from '../projects/charge-form';
import { DetailsForm } from '../projects/details-form';

// In every box of prices, items, dealers, assistants and projects a comma that groups no thousands is refused in
// the box's own words, with nothing sent, and one that does is taken (`screens/typed-commas.test.ts`
// holds the readers themselves).

const sent = vi.hoisted(() => vi.fn<(input: unknown, key: unknown) => Promise<unknown>>());
vi.mock('../../actions/agents', () => ({
  saveAgentSettings: sent,
  signOffPromotion: sent,
}));
vi.mock('../../actions/pricing', () => ({ setPrice: sent, readPriceSheet: vi.fn() }));
vi.mock('../../actions/dealer-credit', () => ({ readDealerStanding: vi.fn() }));
vi.mock('../../actions/orders', () => ({ setDealerTerms: sent, recordDealerOutstanding: sent }));
vi.mock('../../actions/catalogue', () => ({
  createItem: sent,
  updateItem: sent,
  createKit: sent,
  updateKit: sent,
  setPumpCurve: sent,
  getItem: vi.fn(),
  getKit: vi.fn(),
  listItems: vi.fn(),
}));
vi.mock('../../actions/subsidy', () => ({
  approveSubsidyGate: sent,
  rejectSubsidyGate: sent,
  updateSubsidyApplication: sent,
}));
vi.mock('../../actions/project-qc', () => ({ addCostLine: sent }));
vi.mock('../projects/gate-pack', () => ({ GatePack: () => null }));
vi.mock('../shell/form-page', () => ({
  FormPage: ({ children, save }: { children: ReactNode; save: ReactNode }) => (
    <>
      {children}
      {save}
    </>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects',
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom scrolls nothing; a form brings its refusal into view.
Element.prototype.scrollIntoView = () => undefined;

beforeEach(() => {
  sent.mockReset().mockResolvedValue({ ok: false, error: 'conflict' });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(unmount);

const nothing = () => undefined;
const nowhere = () => [];
const project = { entityId: 1, id: 'p' };
const back = { href: '/projects' as Route, label: 'Suresh Jat, Chomu' };

const ITEM = {
  id: 'cable',
  sku: 'C-1',
  name: 'Cable',
  category: 'cable',
  hsn: '8544',
  unit: 'metre',
  isSerialTracked: false,
  isDcr: false,
  almmRef: null,
  specs: {},
  warrantyMonths: null,
  supplierWarrantyMonths: null,
  barcode: null,
  purchaseUnit: 'roll',
  purchaseUnitFactor: '100.000',
  serialPattern: null,
  isStocked: true,
  curve: [
    { flowLph: '1000.00', headM: '90.00' },
    { flowLph: '6000.00', headM: '45.50' },
  ],
} as unknown as ItemDetailDto;
const KIT = {
  id: 'kit',
  sku: 'K-1',
  name: 'Kit',
  components: [
    { itemId: 'i', sku: 'S-1', name: 'Pipe', unit: 'metre', qty: '1.000', itemActive: true },
  ],
} as unknown as KitDetailDto;
const LISTS = [
  { id: 'l', tier: 'retail', entityId: null, state: 'draft', effectiveFrom: '2027-01-01' },
] as unknown as PricesOnListsDto['lists'];
const FLOW = {
  sanctionedLoadKw: '5.00',
  sanctionedLoadLockedAt: null,
  loadEnhancementRequired: false,
  stage: 'portal_registration',
  gates: [],
} as unknown as SubsidyFlowDto;

const DEALER = {
  entityId: 2,
  accountId: 'a',
  name: 'Pumps',
  creditLimit: null,
  creditDays: null,
} as unknown as DealerStandingRowDto;

const ASKS = { autonomy: 'needs_approval', source: 'default', automaticHeld: false } as const;
const ASSISTANT: AgentSettingDto = {
  agent: 'agent:copilot',
  enabled: true,
  stopped: false,
  autonomy: null,
  effective: ASKS,
  inherited: ASKS,
  dailySpendCapPaise: null,
  groupCapPaise: null,
  companies: [],
  spentTodayPaise: 0,
  runsToday: 0,
  actionTypes: [],
};

/** What the boxes say of `1,5`; one that counts whole things asks for no point. */
const WITH_POINT = en.common.number.withPoint.replace('{number}', '1.5');

const credit = (kind: 'terms' | 'dues') => (
  <CreditFormDialog
    kind={kind}
    dealer={DEALER}
    company="Shakti Supreme"
    returnFocusTo={nowhere}
    onClose={nothing}
    onSaved={nothing}
    onMaybeSaved={nothing}
  />
);
const charge = <ChargeForm entityId={1} projectId="p" contractors={[]} onDone={nothing} />;

interface Box {
  form: ReactNode;
  /** Opens the form, where it stands behind a button. */
  opens?: string;
  box: () => HTMLInputElement;
  save: string;
  /** What else must be typed for the form to be sent. */
  others?: Record<string, string>;
  says: string;
  /** What is typed with the comma of thousands, and what is sent for it. */
  takes: [typed: string, sent: object];
}
const labelled = (label: string) => () => {
  const found = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (found === null) throw new Error(`no box "${label}"`);
  return found;
};

const BOXES: Record<string, Box> = {
  'a price': {
    form: (
      <SetPriceButton
        target={{ key: { itemId: 'i' }, name: 'Pump', unit: 'piece' }}
        lists={LISTS}
        companies={{}}
      />
    ),
    opens: en.priceMaster.setPrice.button,
    box: () => boxOf('set-price-amount'),
    save: en.priceMaster.setPrice.submit,
    says: WITH_POINT,
    takes: ['24,750', { price: '24750.00' }],
  },
  'how many a kit holds': {
    form: <KitForm base="/price-master" kit={KIT} />,
    box: labelled(en.catalogue.kitForm.quantity.replace('{name}', 'Pipe')),
    save: en.catalogue.kitForm.submit,
    says: WITH_POINT,
    takes: ['1,200.5', { components: [{ itemId: 'i', qty: '1200.5' }] }],
  },
  'how much a bought unit holds': {
    form: <ItemForm base="/price-master" item={ITEM} />,
    box: () => boxOf('item-purchase-factor'),
    save: en.catalogue.itemForm.submit,
    says: WITH_POINT,
    takes: ['1,000', { purchaseUnitFactor: '1000' }],
  },
  'the flow of a curve': {
    form: (
      <CurveFormDialog item={ITEM} returnFocusTo={nowhere} onClose={nothing} onSaved={nothing} />
    ),
    box: labelled(
      `${en.catalogue.curveForm.point.replace('{number}', '1')}: ${en.catalogue.curveForm.flow}`,
    ),
    save: en.catalogue.curveForm.submit,
    says: WITH_POINT,
    takes: ['1,200', { points: [{ flowLph: '1200', headM: '90.00' }, ITEM.curve[1]] }],
  },
  'the limit of a dealer': {
    form: credit('terms'),
    box: () => boxOf('dealer-credit-limit'),
    save: en.dealerCredit.terms.submit,
    says: WITH_POINT,
    takes: ['2,00,000', { creditLimit: '200000.00', creditDays: null }],
  },
  'the days of a dealer': {
    form: credit('terms'),
    box: () => boxOf('dealer-credit-days'),
    save: en.dealerCredit.terms.submit,
    says: en.common.number.noCommas,
    takes: ['1,000', { creditDays: 1000 }],
  },
  'what a dealer owes': {
    form: credit('dues'),
    box: () => boxOf('dealer-outstanding-amount'),
    save: en.dealerCredit.outstanding.submit,
    others: { 'dealer-outstanding-as-of': '24-12-2026' },
    says: WITH_POINT,
    takes: ['45,000', { outstanding: '45000.00' }],
  },
  'the daily limit of an assistant': {
    form: (
      <AssistantForm
        title="Call notes"
        setting={ASSISTANT}
        settings={{
          entityId: 1,
          promotionRule: { windowDays: 30, minDecided: 50, minUneditedShare: 0.95 },
          demotionRule: { windowDays: 7, minUneditedShare: 0.85 },
        }}
        company="Shakti Supreme"
        before={null}
        canSignOff={false}
      />
    ),
    box: () => {
      const label = [...document.querySelectorAll('label')].find(
        (l) => l.textContent === en.systems.assistant.limitLabel,
      );
      return boxOf(label?.htmlFor ?? '');
    },
    save: en.systems.assistant.save,
    says: WITH_POINT,
    takes: ['1,250.50', { dailySpendCapPaise: 125050 }],
  },
  'the load on the bill': {
    form: <DetailsForm project={project} flow={FLOW} back={back} />,
    box: () => boxOf('details-load'),
    save: en.subsidy.details.save,
    says: en.subsidy.details.loadWrong,
    takes: ['1,200', { sanctionedLoadKw: '1200' }],
  },
  'the load they allow': {
    form: (
      <AnswerForm
        project={project}
        gate={{ id: 'g', gate: 'feasibility', submittedAt: '2026-12-20T05:00:00Z' }}
        own={false}
        load="1200.00"
        papers={{ missing: '', href: '/projects' }}
        sent=""
        today="2026-12-24"
        back={back}
      />
    ),
    box: () => boxOf('answer-load'),
    save: en.projects.answer.saveApproved,
    says: en.projects.answer.wrong.load,
    takes: ['1,200', { sanctionedLoadKw: '1200' }],
  },
  'the quantity of a charge': {
    form: charge,
    box: () => boxOf('cost-quantity'),
    save: en.projects.costs.saveCharge,
    others: { 'cost-rate': '850' },
    says: WITH_POINT,
    takes: ['1,200', { quantity: '1200', rate: '850.00' }],
  },
  'the rate of a charge': {
    form: charge,
    box: () => boxOf('cost-rate'),
    save: en.projects.costs.saveCharge,
    others: { 'cost-quantity': '2.5' },
    says: WITH_POINT,
    takes: ['1,250.50', { quantity: '2.5', rate: '1250.50' }],
  },
};

describe.each(Object.entries(BOXES))(
  '%s',
  (_name, { form, opens, box, save, others, says, takes }) => {
    const type = async (text: string) => {
      await mount(form);
      if (opens !== undefined) await click(button(opens));
      for (const [id, other] of Object.entries(others ?? {})) await typeIn(boxOf(id), other);
      await typeIn(box(), text);
      await click(button(save));
      await settled();
    };

    it('refuses a comma typed for a point, in words, and sends nothing', async () => {
      await type('1,5');
      expect(document.body.textContent).toContain(says);
      expect(box().value).toBe('1,5');
      expect(sent).not.toHaveBeenCalled();
    });

    it('takes the comma of thousands', async () => {
      await type(takes[0]);
      expect(document.body.textContent).not.toContain(says);
      expect(sent).toHaveBeenCalledOnce();
      expect(sent.mock.calls[0]?.[0]).toMatchObject(takes[1]);
    });
  },
);
