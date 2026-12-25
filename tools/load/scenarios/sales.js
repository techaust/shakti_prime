/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// Quote and order creation: each virtual user is a load converter, making a quote on one of their
// sized leads from the quote builder (`/quotes/new`) and a draft order for their dealer from the
// order builder (`/orders/new`), with the load items priced from the Retail and Dealer lists. The
// builders' own reads (the preview) come first, as a person checks the total before saving. Every
// call is an interaction held to NFR-01's 300 ms at the 95th percentile.
/* global __ENV, __VU, __ITER */
import { sleep } from 'k6';
import { ACCOUNTS, callAction, discoverActions, openPage, thinkTime, uuid } from '../lib/k6.js';

const QUOTE_ACTIONS = ['previewQuote', 'createQuote'];
const ORDER_ACTIONS = ['previewOrder', 'createOrder'];

export const salesActions = [...QUOTE_ACTIONS, ...ORDER_ACTIONS];

const quotePage = (c, lead) => `/quotes/new?company=${String(c.entityId)}&lead=${lead}`;
const orderPage = (c) => `/orders/new?company=${String(c.entityId)}&dealer=${c.dealerAccountId}`;

export function salesConfig(minutes) {
  const converters = ACCOUNTS.converters.length;
  if (converters === 0) throw new Error('the accounts file holds no load converters');
  return {
    executor: 'constant-vus',
    exec: 'sales',
    vus: Math.min(Number(__ENV.LOAD_CONVERTERS ?? String(converters)), converters),
    duration: `${String(minutes * 60)}s`,
  };
}

export function salesSetup() {
  const first = ACCOUNTS.converters[0];
  return {
    ...discoverActions(first.cookie, quotePage(first, first.opportunityIds[0]), QUOTE_ACTIONS),
    ...discoverActions(first.cookie, orderPage(first), ORDER_ACTIONS),
  };
}

/** What a form sends with its press: the total its preview showed; without one, none was seen. */
const withTotal = (form, preview) =>
  preview.ok ? { ...form, seen: { grandTotal: preview.data.totals.grandTotal } } : form;

export function salesIteration(ids) {
  const me = ACCOUNTS.converters[(__VU - 1) % ACCOUNTS.converters.length];
  const think = Number(__ENV.LOAD_THINK_SECONDS ?? '5');
  const lead = me.opportunityIds[__ITER % me.opportunityIds.length];
  const page = quotePage(me, lead);
  if (__ITER % 5 === 0) openPage(me.cookie, page);
  const quote = {
    entityId: me.entityId,
    opportunityId: lead,
    scheme: 'none',
    lines: [
      { itemId: ACCOUNTS.items.pumpId, qty: '1' },
      { itemId: ACCOUNTS.items.cableId, qty: '60' },
    ],
  };
  const priced = callAction(me.cookie, page, ids, 'previewQuote', [quote]);
  sleep(thinkTime(think));
  callAction(me.cookie, page, ids, 'createQuote', [withTotal(quote, priced), uuid()]);
  sleep(thinkTime(think));

  const order = {
    entityId: me.entityId,
    accountId: me.dealerAccountId,
    lines: [{ itemId: ACCOUNTS.items.pumpId, qty: '2' }],
  };
  const totalled = callAction(me.cookie, orderPage(me), ids, 'previewOrder', [order]);
  sleep(thinkTime(think));
  callAction(me.cookie, orderPage(me), ids, 'createOrder', [withTotal(order, totalled), uuid()]);
  sleep(thinkTime(think));
}
