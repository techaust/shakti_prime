'use server';

import {
  AgeingInput,
  OrderRemindersInput,
  type AgeingDto,
  type PaymentReminderDto,
  ListPaymentsDueInput,
  type PaymentsDuePageDto,
  ReadCustomerDuesInput,
  type CustomerDuesDto,
  ReadCustomerReachInput,
  type CustomerReachDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  exportAgeing as exportAgeingCommand,
  listOrderReminders as listOrderRemindersQuery,
  readAgeing as readAgeingQuery,
  listPaymentsDue as listPaymentsDueQuery,
  readCustomerDues as readCustomerDuesQuery,
  readCustomerReach as readCustomerReachQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2): the order page's reminder history
// and the ageing view with its export, each in a request narrowed to the record's company.

/** An order's payment reminders on WhatsApp, newest first (`finance.read`). */
export async function getOrderReminders(
  rawInput: unknown,
): Promise<ActionResult<PaymentReminderDto[]>> {
  return toResult('getOrderReminders', async () => {
    const principal = await signedIn();
    const input = parseInput(OrderRemindersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listOrderRemindersQuery(context, input),
      { name: 'getOrderReminders' },
    );
  });
}

/** One company's outstanding today, per customer, by age (`finance.read`). */
export async function readAgeing(rawInput: unknown): Promise<ActionResult<AgeingDto>> {
  return toResult('readAgeing', async () => {
    const principal = await signedIn();
    const input = parseInput(AgeingInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readAgeingQuery(context, input),
      { name: 'readAgeing' },
    );
  });
}

/**
 * The same rows for the download, audited with the filters and the row count
 * (`finance.ageing.export`: `reports.export` and `finance.read`).
 */
export async function exportAgeing(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<AgeingDto>> {
  return toResult('exportAgeing', async () => {
    const principal = await signedIn();
    const input = parseInput(AgeingInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      exportAgeingCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** A page of the customers who owe one company, with the totals and what each tab holds. */
export async function listPaymentsDue(
  rawInput: unknown,
): Promise<ActionResult<PaymentsDuePageDto>> {
  return toResult('listPaymentsDue', async () => {
    const principal = await signedIn();
    const input = parseInput(ListPaymentsDueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listPaymentsDueQuery(context, input),
      { name: 'listPaymentsDue' },
    );
  });
}

/** What one customer owes one company: the orders, their payments due and the reminders sent. */
export async function readCustomerDues(rawInput: unknown): Promise<ActionResult<CustomerDuesDto>> {
  return toResult('readCustomerDues', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadCustomerDuesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readCustomerDuesQuery(context, input),
      { name: 'readCustomerDues' },
    );
  });
}

/** The number to ring and the chat to open, for at most one page of customers. */
export async function readCustomerReach(
  rawInput: unknown,
): Promise<ActionResult<CustomerReachDto[]>> {
  return toResult('readCustomerReach', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadCustomerReachInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readCustomerReachQuery(context, input),
      { name: 'readCustomerReach' },
    );
  });
}
