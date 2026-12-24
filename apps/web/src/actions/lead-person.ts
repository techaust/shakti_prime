'use server';

import {
  LeadPeopleInput,
  SetLeadPersonInput,
  type LeadPeopleDto,
  type LeadPersonSetDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  leadPeople as leadPeopleQuery,
  setLeadPerson as setLeadPersonCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/**
 * "Who asked?" on a lead: thin wrappers (docs/06-api.md §4), narrowed to the lead's company, so the
 * caller acts with their team there (AUDIT M24).
 */

/** The customer's people, and whom the lead names now. */
export async function leadPeople(rawInput: unknown): Promise<ActionResult<LeadPeopleDto>> {
  return toResult('leadPeople', async () => {
    const principal = await signedIn();
    const input = parseInput(LeadPeopleInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => leadPeopleQuery(context, input),
      { name: 'leadPeople' },
    );
  });
}

/** Who asked, and why (`crm.lead.person.set`). */
export async function setLeadPerson(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeadPersonSetDto>> {
  return toResult('setLeadPerson', async () => {
    const principal = await signedIn();
    const input = parseInput(SetLeadPersonInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      setLeadPersonCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
