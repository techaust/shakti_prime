// @vitest-environment jsdom
import type {
  AgentSettingDto,
  ChecklistDto,
  CustomerLoanDto,
  DealerStandingRowDto,
  IncentiveRuleDto,
  ItemDetailDto,
  ItemVendorDto,
  KitDetailDto,
  MilestoneStep,
  OrderLoansDto,
  PricesOnListsDto,
  PriceSheetRowDto,
  SubsidyFlowDto,
  TargetsGridRowDto,
  VendorDto,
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
import { MonthStockForm } from '../finance/month-stock-form';
import { TermsEditor } from '../finance/terms-editor';
import { IncentiveRuleForm } from '../hr/incentive-rule-form';
import { SettleDialog } from '../inventory/warranty-dialogs';
import { LoanDialog } from '../loans/loan-dialogs';
import { RecordIncidentDialog } from '../privacy/privacy-dialogs';
import { PriceBox } from '../pricing/price-box';
import { SetPriceButton } from '../pricing/set-price';
import type { TypedPrices } from '../pricing/use-typed-prices';
import { QuoteFormDialog } from '../procurement/quote-form';
import { AnswerForm } from '../projects/answer-form';
import { ChargeForm } from '../projects/charge-form';
import { CheckForm } from '../projects/check-form';
import { ChecklistForm } from '../projects/checklist-form';
import { DetailsForm } from '../projects/details-form';
import { TargetRow } from '../targets/target-row';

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
vi.mock('../../actions/project-qc', () => ({
  addCostLine: sent,
  submitQc: sent,
  publishChecklist: sent,
}));
vi.mock('../../actions/finance', () => ({ publishPaymentTerms: sent }));
vi.mock('../../actions/stock-valuation', () => ({
  recordStockValuation: sent,
  reviseStockValuation: sent,
}));
vi.mock('../../actions/incentives', () => ({ publishIncentiveRule: sent }));
vi.mock('../../actions/warranty', () => ({ settleWarrantyClaim: sent }));
vi.mock('../../actions/privacy', () => ({ recordPrivacyIncident: sent }));
vi.mock('../../actions/loans', () => ({ createLoan: sent, sanctionLoan: sent }));
vi.mock('../../actions/procurement', () => ({ recordVendorQuote: sent }));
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

const SHARE = {
  label: 'Balance',
  percent: '100.00',
  amount: null,
  dueRule: 'before_dispatch',
  dueDays: null,
  loanGate: 'none',
} as const;
const terms = (...steps: Partial<MilestoneStep>[]) => (
  <TermsEditor
    company={{ id: 1, name: 'Shakti Supreme' }}
    segment="farmer_pumps"
    initial={steps.map((step, i) => ({ key: `k${String(i)}`, ...SHARE, ...step }))}
  />
);
const RULE = {
  id: 'r',
  entityId: 1,
  roleKey: 'accounts',
  metric: 'orders',
  version: 1,
  effectiveFrom: '2026-04',
  archived: false,
  mode: 'flat',
  releaseOn: 'order_paid',
  slabs: [{ fromPct: '80.00', perUnit: '500.00' }],
} as IncentiveRuleDto;
const loan = (kind: 'create' | 'sanction') => (
  <LoanDialog
    kind={kind}
    view={{ entityId: 1, orderId: 'o', lenders: [] } as unknown as OrderLoansDto}
    loan={{ id: 'l', amount: '100.00', reference: null } as unknown as CustomerLoanDto}
    onClose={nothing}
    onSaved={nothing}
  />
);
const UPLOADS = { contentTypes: ['application/pdf'], maxBytes: 1000 };
const quote = (
  <QuoteFormDialog
    vendor={{ id: 'v', name: 'Balaji', leadTimeDays: null } as unknown as VendorDto}
    items={[{ itemId: 'i', itemName: 'Cable', unit: 'metre' }] as unknown as ItemVendorDto[]}
    companies={[{ entityId: 1, name: 'Shakti Supreme' }]}
    uploadLimit={UPLOADS}
    returnFocusTo={nowhere}
    onClose={nothing}
    onDone={nothing}
  />
);
const QUOTE_DATES = { 'quote-valid-from': '01-12-2026', 'quote-valid-until': '31-12-2026' };
const PRESSURE = { key: 'psi', label: 'Pressure', kind: 'number', min: null, max: null } as const;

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
  'the share of a payment term': {
    form: terms({ percent: '60.00' }, { percent: '40.00' }),
    box: () => boxOf('step-0-value'),
    save: en.finance.terms.submit,
    says: WITH_POINT,
    takes: ['60.00', { steps: [{ percent: '60.00' }, { percent: '40.00' }] }],
  },
  'the amount of a payment term': {
    form: terms({ percent: null, amount: '500.00' }, {}),
    box: () => boxOf('step-0-value'),
    save: en.finance.terms.submit,
    says: WITH_POINT,
    takes: ['1,25,000', { steps: [{ amount: '125000.00' }, { percent: '100.00' }] }],
  },
  'the stock of a month': {
    form: (
      <MonthStockForm
        entityId={1}
        company="Shakti Supreme"
        month={{ key: '2026-11', name: 'November 2026', end: '2026-11-30' }}
        months={[]}
        value="4862400.00"
        recorded={undefined}
        back={{ href: '/finance/stock-valuation', label: 'Month-end stock' }}
      />
    ),
    box: () => boxOf('tally-value'),
    save: en.stockValuation.form.record,
    says: WITH_POINT,
    takes: ['48,62,400', { tallyValue: '4862400.00' }],
  },
  'what an incentive pays for one': {
    form: (
      <IncentiveRuleForm
        company={{ id: 1, name: 'Shakti Supreme' }}
        from={RULE}
        roleNames={{ accounts: 'Accounts' }}
        effects={{}}
        newest={{}}
        months={['2026-12']}
      />
    ),
    box: () => boxOf('rule-level-1-rate'),
    save: en.incentives.rules.form.submit,
    says: WITH_POINT,
    takes: ['1,250', { slabs: [{ perUnit: '1250.00' }] }],
  },
  "a supplier's credit": {
    form: (
      <SettleDialog
        entityId={1}
        claimId="c"
        returnFocusTo={nowhere}
        onClose={nothing}
        onSaved={nothing}
      />
    ),
    box: () => boxOf('claim-credit'),
    save: en.warranty.dialogs.settleSubmit,
    says: WITH_POINT,
    takes: ['12,500', { creditAmount: '12500.00' }],
  },
  'the amount of a loan': {
    form: loan('create'),
    box: () => boxOf('loan-amount'),
    save: en.loans.create.submit,
    others: { 'loan-lender-name': 'State Bank' },
    says: WITH_POINT,
    takes: ['2,50,000', { amount: '250000.00' }],
  },
  'the amount a lender sanctions': {
    form: loan('sanction'),
    box: () => boxOf('loan-sanctioned-amount'),
    save: en.loans.sanction.submit,
    says: WITH_POINT,
    takes: ['2,00,000', { sanctionedAmount: '200000.00' }],
  },
  "the rate of a vendor's quote": {
    form: quote,
    box: () => boxOf('quote-rate'),
    save: en.procurement.quoteForm.submit,
    others: QUOTE_DATES,
    says: WITH_POINT,
    takes: ['1,250.50', { rate: '1250.50', moq: null }],
  },
  'the smallest order of a quote': {
    form: quote,
    box: () => boxOf('quote-moq'),
    save: en.procurement.quoteForm.submit,
    others: { ...QUOTE_DATES, 'quote-rate': '40' },
    says: WITH_POINT,
    takes: ['1,000', { rate: '40', moq: '1000' }],
  },
  'a number of a site check': {
    form: (
      <CheckForm
        entityId={1}
        projectId="p"
        stepKey="civil"
        stepName="Civil work"
        checklist={{ id: 'c', items: [PRESSURE] } as unknown as ChecklistDto}
        uploadLimit={UPLOADS as unknown as Parameters<typeof CheckForm>[0]['uploadLimit']}
        onDone={nothing}
      />
    ),
    box: () => boxOf('qc-civil-psi'),
    save: en.projects.qc.submit,
    says: WITH_POINT,
    takes: ['1,200', { answers: [{ key: 'psi', value: 1200 }] }],
  },
  'the range of a checklist': {
    form: (
      <ChecklistForm
        entityId={1}
        company="Shakti Supreme"
        segment="farmer_pumps"
        stepKey="civil"
        step="Civil work"
        title="Civil work"
        items={[PRESSURE]}
        version={1}
        back={'/projects' as Route}
      />
    ),
    box: labelled(en.checklists.min.replace('{number}', '1')),
    save: en.checklists.publish,
    says: WITH_POINT,
    takes: ['1,200', { items: [{ min: 1200 }] }],
  },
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
    says: en.common.number.whole,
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
    says: WITH_POINT,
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
    says: WITH_POINT,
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

describe('a box that saves by itself, or with a whole grid', () => {
  it('of a price says how to write it', async () => {
    const row = { id: 'i', name: 'Pump', price: '1200.00' } as unknown as PriceSheetRowDto;
    const boxes = { i: { state: 'wrong', typed: '1,5' } };
    await mount(<PriceBox row={row} prices={{ boxes } as unknown as TypedPrices} />);
    expect(document.querySelector('[role="alert"]')?.textContent.trim()).toBe(WITH_POINT);
  });

  it('of a target says how to write it', async () => {
    const row = {
      id: 'u',
      name: 'Asha',
      cells: [{ metric: 'orders', target: 5 }],
    } as unknown as TargetsGridRowDto;
    await mount(
      <TargetRow
        row={row}
        under=""
        bars={undefined}
        edits={{ orders: '1,5' }}
        refused={{ orders: 'wrong' }}
        onType={nothing}
      />,
    );
    expect(document.getElementById('target-u-orders-error')?.textContent).toBe(WITH_POINT);
  });
});

describe('the payment terms', () => {
  const type = async (id: string, text: string) => typeIn(boxOf(id), text);
  const wrongOf = (id: string) => document.getElementById(`${id}-error`)?.textContent;

  it('say nothing of a share as it is put right, and of the others what they said', async () => {
    await mount(terms({ percent: '60.00' }, { percent: '40.00' }));
    await type('step-0-value', '60,5');
    await type('step-1-value', 'forty');
    await click(button(en.finance.terms.submit));
    expect(wrongOf('step-0-value')).toBe('Write 60.5, with a point.');
    const others = wrongOf('step-1-value');
    expect(others).toBe(en.errors.payment_share_invalid);

    await type('step-0-value', '6');
    expect(wrongOf('step-0-value')).toBeUndefined();
    expect(wrongOf('step-1-value')).toBe(others);
    // Nothing is read out over the typing: the one that was, is gone.
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it('forget the sum once a share changes, and a name and the days once they do', async () => {
    await mount(
      terms(
        { percent: '60.00', dueRule: 'days_after_invoice', dueDays: 30 },
        { percent: '40.00', label: 'Rest' },
      ),
    );
    await type('step-0-value', '50');
    await click(button(en.finance.terms.submit));
    expect(wrongOf('step-1-value')).toBe(en.errors.payment_shares_not_whole);
    await type('step-0-value', '60');
    expect(wrongOf('step-1-value')).toBeUndefined();

    await type('step-0-days', '0');
    await type('step-1-label', '');
    await click(button(en.finance.terms.submit));
    expect(wrongOf('step-0-days')).toBe(en.errors.payment_days_invalid);
    expect(wrongOf('step-1-label')).toBe(en.errors.payment_name_invalid);
    await type('step-0-days', '3');
    await type('step-1-label', 'Re');
    expect(wrongOf('step-0-days')).toBeUndefined();
    expect(wrongOf('step-1-label')).toBeUndefined();
  });

  it.each(['0x1F', '1e1', '3.0', '1,5'])('take the days as digits, and never %s', async (days) => {
    await mount(terms({ percent: '100.00', dueRule: 'days_after_invoice', dueDays: 30 }));
    await type('step-0-days', days);
    await click(button(en.finance.terms.submit));
    expect(wrongOf('step-0-days')).toBe(en.errors.payment_days_invalid);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('the records of a breach', () => {
  it('are digits, and an emptied box is no count of none', async () => {
    const words = en.privacy.dialogs;
    await mount(
      <RecordIncidentDialog
        entityId={1}
        returnFocusTo={nowhere}
        onClose={nothing}
        onRecorded={nothing}
      />,
    );
    await typeIn(boxOf('incident-detected'), '2026-12-01T10:00');
    await typeIn(
      document.getElementById('incident-nature') as HTMLTextAreaElement,
      'A laptop was lost',
    );
    for (const typed of ['', '0x10', '1e3', '1,5', '3.0']) {
      await typeIn(boxOf('incident-records'), typed);
      await click(button(words.incidentSubmit));
      expect(document.getElementById('incident-records-error')?.textContent, typed).toBe(
        words.recordsInvalid,
      );
    }
    expect(sent).not.toHaveBeenCalled();
    await typeIn(boxOf('incident-records'), '12');
    await click(button(words.incidentSubmit));
    expect(sent).toHaveBeenCalledWith(expect.objectContaining({ recordsAffected: 12 }));
  });
});
