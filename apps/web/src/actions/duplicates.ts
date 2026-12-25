'use server';

import {
  DismissDuplicateInput,
  DomainError,
  hasGrant,
  ListAccountDuplicatesInput,
  ListDuplicatesInput,
  LoadDuplicatePairInput,
  MergeCustomersInput,
  MergeLeadsInput,
  PreviewCustomerMergeInput,
  UnmergeCustomersInput,
  type AccountDuplicatesDto,
  type CustomerMergeDto,
  type CustomerMergePreviewDto,
  type DuplicateCandidateDto,
  type DuplicatePageDto,
  type DuplicatePairDto,
  type LeadMergeDto,
  type Principal,
} from '@shakti/contracts';
import {
  countMergeMoves,
  customerPairScope,
  dismissDuplicate as dismissDuplicateCommand,
  dismissScope,
  executeCommand,
  leadPairScope,
  listAccountDuplicatesAcross,
  listDuplicatesAcross,
  loadDuplicatePairAcross,
  mergeCustomers as mergeCustomersCommand,
  mergeLeads as mergeLeadsCommand,
  unmergeCustomers as unmergeCustomersCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, companyRead, parseInput, requestMeta, signedIn } from './support';

/**
 * Duplicates (CRM-03, docs/03-roadmap-appendix/phase1.md §7.4): thin wrappers (docs/06-api.md §4). Each read and
 * command runs with every company the caller works for, and names the card's company in its
 * input (`entityId`): a customer is shared between the companies (ADR 0008), and a merge, its undo
 * and a dismissal must see each relationship of both customers, which a request narrowed to one
 * company hides. A team lead viewing several companies has no team in such a request, so their cards
 * are read company by company as well, and a change to a pair that is only with the card's company
 * runs narrowed to it (`customerPairScope()`), as it does with that company chosen.
 */

/** `/duplicates`: the open cards the caller sees, surest first; the next page after `cursor`. */
export async function listDuplicates(rawInput: unknown): Promise<ActionResult<DuplicatePageDto>> {
  return toResult('listDuplicates', async () => {
    const principal = await signedIn();
    const input = parseInput(ListDuplicatesInput, rawInput);
    const { requestId } = await requestMeta();
    return listDuplicatesAcross(
      principal,
      companyRead(principal, requestId, 'listDuplicates'),
      input,
    );
  });
}

/** One pair on its own page, with its place among the reader's open pairs and the next one. */
export async function loadDuplicatePair(
  rawInput: unknown,
): Promise<ActionResult<DuplicatePairDto>> {
  return toResult('loadDuplicatePair', async () => {
    const principal = await signedIn();
    const input = parseInput(LoadDuplicatePairInput, rawInput);
    const { requestId } = await requestMeta();
    return loadDuplicatePairAcross(
      principal,
      companyRead(principal, requestId, 'loadDuplicatePair'),
      input,
    );
  });
}

/** The duplicate cards of one customer in one company, for their page. */
export async function listAccountDuplicates(
  rawInput: unknown,
): Promise<ActionResult<AccountDuplicatesDto>> {
  return toResult('listAccountDuplicates', async () => {
    const principal = await signedIn();
    const input = parseInput(ListAccountDuplicatesInput, rawInput);
    const { requestId } = await requestMeta();
    return listAccountDuplicatesAcross(
      principal,
      companyRead(principal, requestId, 'listAccountDuplicates'),
      input,
    );
  });
}

/** What the merge definers refuse that a team lead cannot mend: it is a manager's to do. */
function askManager(cause?: unknown): DomainError {
  return new DomainError(
    'conflict',
    'the pair is a General Manager’s to merge',
    { reason: 'merge_ask_manager' },
    { cause },
  );
}

/**
 * A change to a pair, its refusals worded for who meets them. Only a team lead is refused because
 * somebody else looks after a customer, and the sentence a caller reads tells them to ask their team
 * lead; and a team lead viewing several companies (`apart`) is not helped by "Switch to all
 * companies". Both read who can do it instead. With one company chosen, all companies help a team
 * lead only with a customer who is their own there as well, so theirs ends with the manager too.
 */
async function pairChange<T>(
  principal: Principal,
  apart: boolean,
  change: () => Promise<T>,
): Promise<T> {
  try {
    return await change();
  } catch (error) {
    const reason = error instanceof DomainError ? error.details?.reason : undefined;
    if (reason === 'customer_held_by_colleague' || (apart && reason === 'merge_other_company')) {
      throw askManager(error);
    }
    if (
      reason === 'merge_other_company' &&
      !hasGrant(principal.permissions, 'crm.lead.merge', 'entity')
    ) {
      throw new DomainError(
        'conflict',
        'a customer of the pair is with a company the team lead is not viewing',
        { reason: 'merge_other_company_lead' },
        { cause: error },
      );
    }
    throw error;
  }
}

/** What a customer merge would move, for the merge dialog; counted in the merge's own scope. */
export async function previewCustomerMerge(
  rawInput: unknown,
): Promise<ActionResult<CustomerMergePreviewDto>> {
  return toResult('previewCustomerMerge', async () => {
    const principal = await signedIn();
    const input = parseInput(PreviewCustomerMergeInput, rawInput);
    const { requestId } = await requestMeta();
    const read = companyRead(principal, requestId, 'previewCustomerMerge');
    const pair = await customerPairScope(principal, read, {
      entityId: input.entityId,
      accountIds: [input.keptAccountId, input.mergedAccountId],
    });
    // Its counts would leave out what a colleague's team holds, and the merge is refused.
    if (pair.byManager) throw askManager();
    return read(pair.scope, (context) => countMergeMoves(context, input));
  });
}

export async function mergeCustomers(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CustomerMergeDto>> {
  return toResult('mergeCustomers', async () => {
    const principal = await signedIn();
    const input = parseInput(MergeCustomersInput, rawInput);
    const meta = await requestMeta();
    const { apart, scope, byManager } = await customerPairScope(
      principal,
      companyRead(principal, meta.requestId, 'mergeCustomers'),
      { entityId: input.entityId, accountIds: [input.keptAccountId, input.mergedAccountId] },
    );
    // The customer may have come to be shared since the dialog opened: say so, as the preview does,
    // before the card is found missing from the whole request.
    if (byManager) throw askManager();
    return pairChange(principal, apart, () =>
      executeCommand(
        principal,
        { ...scope, requestId: meta.requestId },
        mergeCustomersCommand,
        input,
        commandOptions(meta, idempotencyKey),
      ),
    );
  });
}

export async function unmergeCustomers(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CustomerMergeDto>> {
  return toResult('unmergeCustomers', async () => {
    const principal = await signedIn();
    const input = parseInput(UnmergeCustomersInput, rawInput);
    const meta = await requestMeta();
    const { apart, scope } = await customerPairScope(
      principal,
      companyRead(principal, meta.requestId, 'unmergeCustomers'),
      { entityId: input.entityId, mergeId: input.mergeId },
    );
    return pairChange(principal, apart, () =>
      executeCommand(
        principal,
        { ...scope, requestId: meta.requestId },
        unmergeCustomersCommand,
        input,
        commandOptions(meta, idempotencyKey),
      ),
    );
  });
}

export async function mergeLeads(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<LeadMergeDto>> {
  return toResult('mergeLeads', async () => {
    const principal = await signedIn();
    const input = parseInput(MergeLeadsInput, rawInput);
    const meta = await requestMeta();
    return pairChange(principal, false, () =>
      executeCommand(
        principal,
        { ...leadPairScope(principal, input.entityId), requestId: meta.requestId },
        mergeLeadsCommand,
        input,
        commandOptions(meta, idempotencyKey),
      ),
    );
  });
}

export async function dismissDuplicate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DuplicateCandidateDto>> {
  return toResult('dismissDuplicate', async () => {
    const principal = await signedIn();
    const input = parseInput(DismissDuplicateInput, rawInput);
    const meta = await requestMeta();
    const scope = await dismissScope(
      principal,
      companyRead(principal, meta.requestId, 'dismissDuplicate'),
      input,
    );
    return executeCommand(
      principal,
      { ...scope, requestId: meta.requestId },
      dismissDuplicateCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
