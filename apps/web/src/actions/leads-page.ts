'use server';

import {
  ListLeadAssigneesInput,
  LoadCustomerHolderInput,
  LoadLeadPageInput,
  type CustomerHolderDto,
  type LeadPageDto,
  type LeadPersonDto,
  type Principal,
} from '@shakti/contracts';
import {
  customerScope,
  executeQuery,
  listLeadPeople as listLeadPeopleQuery,
  loadCustomerHolder,
  loadLeadPage as loadLeadPageQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn, signedInQuietly, testNow } from './support';

/**
 * A lead's own page (docs/06-api.md §4), read in the customer's scope as the customer's page is, so
 * that a team lead of several companies reads the lead with the team they lead in its company.
 */
export async function loadLeadPage(rawInput: unknown): Promise<ActionResult<LeadPageDto>> {
  return toResult('loadLeadPage', async () => leadPage(await signedIn(), rawInput));
}

/** The open lead read again while the page is in sight, which never extends the session (WEB-8). */
export async function recheckLeadPage(rawInput: unknown): Promise<ActionResult<LeadPageDto>> {
  return toResult('recheckLeadPage', async () => leadPage(await signedInQuietly(), rawInput));
}

async function leadPage(principal: Principal, rawInput: unknown): Promise<LeadPageDto> {
  const input = parseInput(LoadLeadPageInput, rawInput);
  const { requestId } = await requestMeta();
  const now = await testNow();
  return executeQuery(
    principal,
    { ...customerScope(principal, input.entityId), requestId },
    (context) => loadLeadPageQuery(context, input, now),
    { name: 'loadLeadPage' },
  );
}

/**
 * Who looks after the customer of a lead that was just qualified and handed on; asked by the page a
 * few times until the handover is made, which never extends the session (WEB-8).
 */
export async function customerHolder(rawInput: unknown): Promise<ActionResult<CustomerHolderDto>> {
  return toResult('customerHolder', async () => {
    const principal = await signedInQuietly();
    const input = parseInput(LoadCustomerHolderInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { ...customerScope(principal, input.entityId), requestId },
      (context) => loadCustomerHolder(context, input),
      { name: 'customerHolder', pool: 'app_user' },
    );
  });
}

/** The people a lead of one company can be given to: who is there, and how many leads each has. */
export async function listLeadPeople(rawInput: unknown): Promise<ActionResult<LeadPersonDto[]>> {
  return toResult('listLeadPeople', async () => {
    const principal = await signedIn();
    const input = parseInput(ListLeadAssigneesInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listLeadPeopleQuery(context, input),
      { name: 'listLeadPeople' },
    );
  });
}
