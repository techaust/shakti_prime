import type { DispatchGatesDto, DispatchSheetDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { DispatchGates, OrderDispatchChecks } from './dispatch-gates';

const read = vi.hoisted(() => vi.fn());
vi.mock('../../actions/dispatch-gates', () => ({ readDispatchGates: read }));
vi.mock('../../screens/access', () => ({
  screenAccess: () => Promise.resolve({ can: () => true }),
}));
vi.mock('../inventory/record-certificate-button', () => ({ RecordCertificateButton: () => null }));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'dispatch.gates') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));

// The warehouse learns every reason a dispatch waits before Send off, on the order and on the
// dispatch (S4), and is offered only an order it may open.

/** The element with its async server components awaited, as the server renders them. */
async function settled(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all((node as ReactNode[]).map(settled));
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  // Only the server's own, which are async; React draws the rest, whose hooks need its render.
  if (typeof element.type === 'function' && element.type.constructor.name === 'AsyncFunction') {
    return settled(await (element.type as (props: unknown) => Promise<ReactNode>)(element.props));
  }
  if (element.props.children === undefined) return element;
  return {
    ...element,
    props: { ...element.props, children: await settled(element.props.children) },
  };
}
const text = async (node: Promise<ReactNode>) =>
  renderToStaticMarkup(<>{await settled(await node)}</>).replaceAll('&#x27;', "'");

const dispatch = {
  id: '01990000-0000-7000-8000-00000000f201',
  entityId: 1,
  kind: 'delivery',
  state: 'ready',
} as DispatchSheetDto;
const none = { dispatch: 'none', loanState: null, reason: null } as const;
const clear: DispatchGatesDto = {
  dispatchId: dispatch.id,
  salesOrderId: '01990000-0000-7000-8000-00000000f202',
  orderReadable: true,
  eway: { hold: null },
  payment: 'clear',
  loan: none,
  dcr: { required: false, problems: [] },
  accounts: false,
};
const sheet = (gates: Partial<DispatchGatesDto>, of = dispatch) => {
  read.mockResolvedValue({ ok: true, data: { ...clear, ...gates } });
  return text(DispatchGates({ dispatch: of }));
};

beforeEach(() => read.mockReset());

describe('the dispatch sheet', () => {
  it('names the payment it waits for and the e-way bill, each with no amount', async () => {
    const html = await sheet({ payment: 'open', eway: { hold: 'eway_bill_expired' } });
    expect(html).toContain('Before it leaves');
    expect(html).toContain('Waits for a payment due before dispatch');
    expect(html).toContain('once the payment is in');
    expect(html).toContain('Waits: the e-way bill has lapsed');
    expect(html).not.toMatch(/₹|\d{3,}\.\d{2}/);
  });

  it('says that Accounts sees to something, and not what, to who may not know it', async () => {
    const html = await sheet({ eway: null, payment: null, loan: null, accounts: true });
    expect(html).toContain('Before it leaves');
    expect(html).toContain('Accounts sees to it');
    expect(html).not.toMatch(/loan|payment/i);
  });

  it('says nothing while nothing holds it', async () => {
    expect(await sheet({})).toBe('');
    expect(await sheet({ eway: null, payment: null, loan: null, dcr: null })).toBe('');
  });

  it('offers the order of the loan only to a person who may open it', async () => {
    const loan = { dispatch: 'pending', loanState: 'sanctioned', reason: null } as const;
    expect(await sheet({ loan })).toContain("Open the order's loan");
    const hidden = await sheet({ loan, orderReadable: false });
    expect(hidden).toContain("Waits for the customer's loan");
    expect(hidden).not.toContain("Open the order's loan");
  });

  it('names the e-way bill of a transfer, and no scheme', async () => {
    const transfer = { ...dispatch, kind: 'transfer' } as DispatchSheetDto;
    const html = await sheet(
      { salesOrderId: null, payment: null, loan: null, eway: { hold: 'eway_bill_required' } },
      transfer,
    );
    expect(html).toContain('Waits for the e-way bill number');
    expect(html).not.toContain('panels');
  });
});

describe('the order, before a dispatch is made', () => {
  it('names the payment and the loan that hold its goods', async () => {
    const html = await text(
      OrderDispatchChecks({
        payment: 'open',
        loan: { dispatch: 'pending', loanState: 'applied', reason: null },
      }),
    );
    expect(html).toContain('What the next dispatch waits for');
    expect(html).toContain('Waits for a payment due before dispatch');
    expect(html).toContain("Waits for the customer's loan");
  });

  it('says nothing once both let it go', async () => {
    expect(await text(OrderDispatchChecks({ payment: 'clear', loan: none }))).toBe('');
    expect(await text(OrderDispatchChecks({ payment: null, loan: null }))).toBe('');
  });
});
