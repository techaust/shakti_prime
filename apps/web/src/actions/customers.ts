'use server';

import {
  AddContactInput,
  CountCustomerViewsInput,
  ListCustomersWithWorkInput,
  LoadCustomerInput,
  type CustomerChangeDto,
  type CustomerHeaderDto,
  type CustomerOpenDto,
  type CustomerPageDto,
  type CustomerPeopleDto,
  type CustomerSalesDto,
  type CustomerViewCountsDto,
} from '@shakti/contracts';
import {
  addContact as addContactCommand,
  countCustomerViewsAcross,
  customerScope,
  executeCommand,
  executeQuery,
  listCustomersWithWorkAcross,
  loadCustomerHeader as loadCustomerHeaderQuery,
  loadCustomerOpen as loadCustomerOpenQuery,
  loadCustomerPeople as loadCustomerPeopleQuery,
  loadCustomerSales as loadCustomerSalesQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, companyRead, parseInput, requestMeta, signedIn, testNow } from './support';

/**
 * The views of the customers list and of one customer's page (docs/06-api.md §4). A customer is
 * read in the scope their page has always had (`customerScope()`): a team lead viewing several
 * companies reads the one the address names, with the team they lead there.
 */

/** The customers with something open, what waits longest first. */
export async function listCustomersWithWork(
  rawInput: unknown,
): Promise<ActionResult<CustomerPageDto>> {
  return toResult('listCustomersWithWork', async () => {
    const principal = await signedIn();
    const input = parseInput(ListCustomersWithWorkInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return listCustomersWithWorkAcross(
      principal,
      companyRead(principal, requestId, 'listCustomersWithWork'),
      input,
      now,
    );
  });
}

/** The views the reader is offered, each with how many customers or pairs it holds. */
export async function countCustomerViews(
  rawInput: unknown,
): Promise<ActionResult<CustomerViewCountsDto>> {
  return toResult('countCustomerViews', async () => {
    const principal = await signedIn();
    const input = parseInput(CountCustomerViewsInput, rawInput);
    const { requestId } = await requestMeta();
    return countCustomerViewsAcross(
      principal,
      companyRead(principal, requestId, 'countCustomerViews'),
      input,
    );
  });
}

/** What stands above every view of a customer's page. */
export async function loadCustomerHeader(
  rawInput: unknown,
): Promise<ActionResult<CustomerHeaderDto>> {
  return toResult('loadCustomerHeader', async () => {
    const principal = await signedIn();
    const input = parseInput(LoadCustomerInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      { ...customerScope(principal, input.entityId), requestId },
      (context) => loadCustomerHeaderQuery(context, input, now),
      { name: 'loadCustomerHeader' },
    );
  });
}

/** Open now. */
export async function loadCustomerOpen(rawInput: unknown): Promise<ActionResult<CustomerOpenDto>> {
  return toResult('loadCustomerOpen', async () => {
    const principal = await signedIn();
    const input = parseInput(LoadCustomerInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      { ...customerScope(principal, input.entityId), requestId },
      (context) => loadCustomerOpenQuery(context, input, now),
      { name: 'loadCustomerOpen' },
    );
  });
}

/** Quotes and orders. */
export async function loadCustomerSales(
  rawInput: unknown,
): Promise<ActionResult<CustomerSalesDto>> {
  return toResult('loadCustomerSales', async () => {
    const principal = await signedIn();
    const input = parseInput(LoadCustomerInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { ...customerScope(principal, input.entityId), requestId },
      (context) => loadCustomerSalesQuery(context, input),
      { name: 'loadCustomerSales' },
    );
  });
}

/** People and places. */
export async function loadCustomerPeople(
  rawInput: unknown,
): Promise<ActionResult<CustomerPeopleDto>> {
  return toResult('loadCustomerPeople', async () => {
    const principal = await signedIn();
    const input = parseInput(LoadCustomerInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { ...customerScope(principal, input.entityId), requestId },
      (context) => loadCustomerPeopleQuery(context, input),
      { name: 'loadCustomerPeople' },
    );
  });
}

/** `crm.contact.add`: a second person of the customer. */
export async function addContact(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CustomerChangeDto>> {
  return toResult('addContact', async () => {
    const principal = await signedIn();
    const input = parseInput(AddContactInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      addContactCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
