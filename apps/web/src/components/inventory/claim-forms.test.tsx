// @vitest-environment jsdom
import type { ClaimBinsDto, CustomerProductDto, CustomerProductsDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, press, settled, unmount } from '../../testing/mount';
import { AskedForm } from './asked-form';
import { AnswerDialog, FindDialog, ReplaceDialog, SendDialog } from './claim-dialogs';
import type { ClaimAskProps } from './claim-tasks';
import { NewClaimForm } from './new-claim-form';

// The claim's forms read what they choose from when they open. A read that fails is said, with the
// way to ask again, and is never told as nothing; nothing is chosen for the person.

const reads = vi.hoisted(() => ({
  findClaimCustomers: vi.fn(),
  listCustomerProducts: vi.fn(),
  readCompanyHubs: vi.fn(),
  readClaimBins: vi.fn(),
  readClaimVendors: vi.fn(),
}));
vi.mock('../../actions/return-work', () => reads);
const writes = vi.hoisted(() => ({
  raiseWarrantyClaim: vi.fn(),
  identifyWarrantySerial: vi.fn(),
  replaceWarranty: vi.fn(),
  raiseWarrantyRma: vi.fn(),
  settleWarrantyClaim: vi.fn(),
  rejectWarrantyClaim: vi.fn(),
}));
vi.mock('../../actions/warranty', () => writes);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/inventory/warranty/new',
}));

const words = en.warranty;
const FAILED = { ok: false, error: 'internal', reference: 'R-1' };
const ok = <T,>(data: T) => ({ ok: true, data });
const page = () => document.body.textContent;
/** The products to choose from, as they stand. */
const places = () =>
  [...document.querySelectorAll<HTMLInputElement>('input[name="product"]')].map(
    (each) => document.getElementById(each.getAttribute('aria-labelledby') ?? '')?.textContent,
  );

const product = (n: number, over: Partial<CustomerProductDto> = {}): CustomerProductDto => ({
  serialId: `s${String(n)}`,
  serialNo: `PMP-${String(n)}`,
  itemName: 'Pump 5 HP',
  entityId: 1,
  warrantyUntil: '2031-01-31',
  deliveredOn: null,
  refusal: null,
  openClaim: null,
  ...over,
});
const has = (count: number, more = false): CustomerProductsDto => ({
  accountId: 'a1',
  products: Array.from({ length: count }, (_, n) => product(n + 1)),
  more,
  entityIds: [1],
});

/** Types into a field as a person does: React hears of the value through its own setter. */
const type = (element: HTMLInputElement, text: string) =>
  acted(() => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value');
    set?.set?.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
const field = (id: string): HTMLInputElement => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`no field ${id}`);
  return found as HTMLInputElement;
};
const radio = (words: string): HTMLInputElement => {
  const found = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
    (each) => each.closest('label')?.textContent.includes(words) === true,
  );
  if (found === undefined) throw new Error(`no choice ${words}`);
  return found;
};
/** The time a search waits for the typing to rest. */
const rest = async () => {
  await acted(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 350));
  await settled();
};

// jsdom has neither; the boxes and the notices ask for them.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);
window.matchMedia = (media) =>
  ({
    matches: false,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
Element.prototype.scrollIntoView = () => undefined;

beforeEach(() => {
  reads.readCompanyHubs.mockResolvedValue(
    ok({
      hubs: [
        { id: 'h1', name: 'Ajmer godown', kind: 'hub' },
        { id: 'h2', name: 'Jaipur godown', kind: 'hub' },
        { id: 'h3', name: 'On the road', kind: 'transit' },
      ],
    }),
  );
  reads.readClaimBins.mockImplementation(({ hubId }: { hubId: string }) =>
    Promise.resolve(
      ok<ClaimBinsDto>({
        bins: [
          { id: `${hubId}-s`, code: 'S1', kind: 'storage' },
          { id: `${hubId}-q`, code: 'Q1', kind: 'quarantine' },
        ],
      }),
    ),
  );
  reads.readClaimVendors.mockResolvedValue(ok({ vendors: [{ id: 'v1', name: 'Vikas' }] }));
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('Start a warranty claim', () => {
  const start = async () => {
    reads.findClaimCustomers.mockResolvedValue(
      ok({
        items: [{ accountId: 'a1', name: 'Hari Singh', village: 'Phulera', phoneLast4: null }],
        nextCursor: null,
        truncated: false,
      }),
    );
    await mount(<NewClaimForm companies={{ 1: 'First' }} back={{ href: '/x', label: 'Back' }} />);
    await type(field('claim-customer'), 'Hari');
    await rest();
    const found = document.querySelector<HTMLElement>('[role="option"]');
    if (found === null) throw new Error('no customer was found');
    await click(found);
    await settled();
  };

  it('says that the products did not come, asks again, and then takes the claim', async () => {
    reads.listCustomerProducts.mockResolvedValueOnce(FAILED);
    await start();
    expect(page()).toContain(en.errors.internal);
    expect(page()).not.toContain(words.begin.noneNote);

    // Sent while they are not here, the form says what is missing and moves to the way to get it.
    await click(button(words.begin.submit));
    await settled();
    expect(page()).toContain(words.begin.productsFirst);
    expect(document.activeElement).toBe(button(en.common.tryAgain));
    expect(writes.raiseWarrantyClaim).not.toHaveBeenCalled();

    reads.listCustomerProducts.mockResolvedValueOnce(ok(has(1)));
    await click(button(en.common.tryAgain));
    await settled();
    expect(page()).not.toContain(en.errors.internal);
    await click(radio('PMP-1'));
    await type(field('claim-new-fault'), 'It does not start.');
    writes.raiseWarrantyClaim.mockResolvedValue(FAILED);
    await click(button(words.begin.submit));
    expect(writes.raiseWarrantyClaim).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 1, serialId: 's1' }),
      expect.any(String),
    );
  });

  it('reaches a product past the first ones by its serial number, and keeps it in sight', async () => {
    reads.listCustomerProducts.mockResolvedValueOnce(ok(has(20, true)));
    await start();
    expect(page()).toContain('These are the first 20');
    // Below so many nobody would find it.
    expect(places()[0]).toBe('I do not know yet');
    reads.listCustomerProducts.mockResolvedValueOnce(ok({ ...has(0), products: [product(77)] }));
    await type(field('claim-product-search'), 'PMP-77');
    await rest();
    expect(reads.listCustomerProducts).toHaveBeenLastCalledWith({ accountId: 'a1', q: 'PMP-77' });
    await click(radio('PMP-77'));

    reads.listCustomerProducts.mockResolvedValueOnce(ok(has(0)));
    await type(field('claim-product-search'), 'nothing like it');
    await rest();
    expect(radio('PMP-77').checked).toBe(true);
    expect(page()).toContain(words.products.noneFound);
  });

  it('asks for no search while the products are few', async () => {
    reads.listCustomerProducts.mockResolvedValueOnce(ok(has(3)));
    await start();
    expect(document.getElementById('claim-product-search')).toBeNull();
    expect(places().at(-1)).toBe('I do not know yet');
  });
});

const ask = (over: Partial<ClaimAskProps['claim']> = {}): ClaimAskProps => ({
  claim: {
    id: 'c1',
    entityId: 1,
    accountId: 'a1',
    customer: 'Hari Singh',
    itemName: 'Pump 5 HP',
    claimNo: 'WC-1',
    vendor: null,
    faultyBack: false,
    state: 'raised',
    ...over,
  },
  returnFocusTo: () => [],
  onClose: vi.fn(),
  onDone: vi.fn(),
});

describe('the forms of a claim', () => {
  it('never tells that a customer has nothing when it does not know', async () => {
    reads.listCustomerProducts.mockResolvedValueOnce(FAILED);
    await mount(<FindDialog {...ask()} />);
    await settled();
    expect(page()).toContain(en.errors.internal);
    expect(page()).not.toContain('Nothing with a serial number');
    reads.listCustomerProducts.mockResolvedValueOnce(ok(has(0)));
    await click(button(en.common.tryAgain));
    await settled();
    expect(page()).toContain('Nothing with a serial number');
  });

  it('chooses no hub and no bin for the person, and sends the ones they chose', async () => {
    await mount(<ReplaceDialog {...ask()} />);
    await settled();
    expect(field('claim-from-bin-hub').value).toBe('');
    expect(page()).not.toContain('On the road');
    await type(field('claim-new-serial'), 'PMP-9');
    await click(radio(words.ask.faultyBack));
    await click(button(words.ask.replaceSubmit));
    expect(writes.replaceWarranty).not.toHaveBeenCalled();
    expect(page()).toContain(words.ask.hubMissing);

    await type(field('claim-from-bin-hub'), 'h2');
    await settled();
    expect(field('claim-from-bin').value).toBe('');
    // The faulty one is offered the same hub, and its bin is still to say.
    expect(field('claim-faulty-bin-hub').value).toBe('h2');
    expect(field('claim-faulty-bin').value).toBe('');
    await click(button(words.ask.replaceSubmit));
    expect(writes.replaceWarranty).not.toHaveBeenCalled();

    await type(field('claim-from-bin'), 'h2-s');
    await type(field('claim-faulty-bin'), 'h2-q');
    writes.replaceWarranty.mockResolvedValue(FAILED);
    await click(button(words.ask.replaceSubmit));
    expect(writes.replaceWarranty).toHaveBeenCalledWith(
      expect.objectContaining({ fromBinId: 'h2-s', faultyBinId: 'h2-q' }),
      expect.any(String),
    );
  });

  it('says when the hubs, the bins or the vendors did not come, each with its own way back', async () => {
    reads.readClaimVendors.mockResolvedValueOnce(FAILED);
    reads.readClaimBins.mockResolvedValueOnce(FAILED);
    await mount(<SendDialog {...ask()} />);
    await settled();
    expect(page()).toContain(en.errors.internal);
    expect(document.getElementById('claim-vendor')).toBeNull();
    await click(button(en.common.tryAgain));
    await settled();
    expect(field('claim-vendor').textContent).toContain('Vikas');

    await type(field('claim-send-bin-hub'), 'h1');
    await settled();
    expect(document.getElementById('claim-send-bin')).toBeNull();
    await click(button(en.common.tryAgain));
    await settled();
    expect(field('claim-send-bin').textContent).toContain('Q1');
    expect(field('claim-send-bin').textContent).not.toContain('S1');
  });
});

describe('the vendor’s answer', () => {
  it('says beside the number why the product that came ends no claim, and goes there', async () => {
    await mount(<AnswerDialog {...ask({ state: 'rma_raised', vendor: 'Vikas' })} />);
    await click(radio(words.ask.newOne));
    const came = field('claim-came-serial');
    await type(came, 'PMP-9');
    writes.settleWarrantyClaim.mockResolvedValue({
      ok: false,
      error: 'warranty_supplier_serial_not_free',
    });
    await click(button(words.ask.answerSubmit));
    await settled();
    expect(field('claim-came-serial-error').textContent).toBe(
      en.errors.warranty_supplier_serial_not_free,
    );
    expect(document.activeElement).toBe(came);
  });

  it.each([
    ['1,200', '1200.00'],
    ['₹ 1,25,000.5', '125000.50'],
    ['1,5', undefined],
    ['12,50', undefined],
    ['0', undefined],
  ])('takes a credit note of “%s” as it was meant, or not at all', async (typed, creditAmount) => {
    writes.settleWarrantyClaim.mockResolvedValue(ok({}));
    await mount(<AnswerDialog {...ask({ state: 'rma_raised', vendor: 'Vikas' })} />);
    await click(radio(words.ask.credit));
    await type(field('claim-credit'), typed);
    await click(button(words.ask.answerSubmit));
    await settled();
    expect(field('claim-credit').value).toBe(typed);
    if (creditAmount === undefined) {
      expect(writes.settleWarrantyClaim).not.toHaveBeenCalled();
      expect(page()).toContain(words.ask.amountWrong);
    } else {
      expect(writes.settleWarrantyClaim.mock.calls[0]?.[0]).toMatchObject({ creditAmount });
    }
  });
});

describe('a form that is fetched when it is asked for', () => {
  const drawn = (load: () => Promise<string>, onClose: () => void) => (
    <>
      <p>The page</p>
      <AskedForm load={load} coming="Send it" failed="It did not open." onClose={onClose}>
        {(form) => <p>{form}</p>}
      </AskedForm>
    </>
  );

  it('keeps the page when it cannot be fetched, says so, and fetches it at the next press', async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('no signal'));
    const onClose = vi.fn();
    const said = vi.spyOn(toast, 'error');
    await mount(drawn(load, onClose));
    await settled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(page()).toContain('The page');
    expect(said).toHaveBeenCalledWith('It did not open.');
    await unmount();
    load.mockResolvedValueOnce('The form');
    await mount(drawn(load, onClose));
    await settled();
    expect(page()).toContain('The form');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('says that it is coming, and Escape calls it off', async () => {
    const onClose = vi.fn();
    await mount(drawn(() => new Promise(() => undefined), onClose));
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Send it');
    await press('Escape');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
