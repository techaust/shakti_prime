// Addresses and display rules of the warranty screens (R3, docs/03-roadmap-appendix/phase3.md
// §7.5). Browser code: types only from the contracts.
import type { ClaimWait, ClaimWorkView, WarrantyClaimState } from '@shakti/contracts';
import type { Route } from 'next';
import { withQuery } from './grown-list';

export const CLAIMS_PATH = '/inventory/warranty';
export const CLAIM_NEW_PATH = '/inventory/warranty/new';

/** The list's tabs, by who has the next move, with the states each holds. */
export const CLAIM_TABS = {
  with_us: ['raised', 'serial_identified', 'replacement_issued'],
  with_vendor: ['rma_raised'],
  finished: ['closed', 'rejected'],
} as const satisfies Record<ClaimWorkView, readonly WarrantyClaimState[]>;

/** What the address asks the list for. */
export interface ClaimsAsk {
  view: ClaimWorkView;
  /** One state of the tab, where it holds several. */
  state?: WarrantyClaimState;
}

const TABS = Object.keys(CLAIM_TABS) as ClaimWorkView[];

/**
 * The tab and the state of an address. One that names a state alone, as links of before do, opens
 * the tab that holds it, with exactly the claims it named.
 */
export function claimsAsk(
  view: string | string[] | undefined,
  state: string | string[] | undefined,
): ClaimsAsk {
  const holds = (tab: ClaimWorkView) =>
    (CLAIM_TABS[tab] as readonly WarrantyClaimState[]).find((each) => each === state);
  const tab = TABS.find((each) => each === view) ?? TABS.find((each) => holds(each)) ?? 'with_us';
  const kept = CLAIM_TABS[tab].length > 1 ? holds(tab) : undefined;
  return kept === undefined ? { view: tab } : { view: tab, state: kept };
}

/** The tab a claim in this state stands on. */
export function claimTab(state: WarrantyClaimState): ClaimWorkView {
  return claimsAsk(undefined, state).view;
}

/** The questions a claim's page opens by its address, for the buttons of the list. */
export const CLAIM_ACTS = ['find', 'replace', 'send', 'answer'] as const;
export type ClaimAct = (typeof CLAIM_ACTS)[number];

/** The step each thing a claim waits for is taken by. */
export const ACT_OF: Record<ClaimWait, ClaimAct> = {
  product: 'find',
  replacement: 'replace',
  send_to_vendor: 'send',
  vendor_answer: 'answer',
};

/** What a person does with a company's claims, by their grants. */
export interface ClaimRights {
  /** Finds the product, gives the replacement and turns a claim down. */
  works: boolean;
  /** Sends the faulty one to the vendor. */
  sends: boolean;
  /** Records the vendor's answer. */
  settles: boolean;
}

/** Whether the person takes this step. */
export function mayAct(act: ClaimAct, rights: ClaimRights): boolean {
  return act === 'send' ? rights.sends : act === 'answer' ? rights.settles : rights.works;
}

/** What a claim in this state waits for; undefined once it is finished. */
export function claimWait(state: WarrantyClaimState): ClaimWait | undefined {
  switch (state) {
    case 'raised':
      return 'product';
    case 'serial_identified':
      return 'replacement';
    case 'replacement_issued':
      return 'send_to_vendor';
    case 'rma_raised':
      return 'vendor_answer';
    case 'closed':
    case 'rejected':
      return undefined;
  }
}

/** One claim's page, with the question of a step open when `act` names one. */
export function warrantyClaimHref(entityId: number, claimId: string, act?: ClaimAct): Route {
  return withQuery(`${CLAIMS_PATH}/${claimId}`, { company: String(entityId), act }) as Route;
}

/** The five steps of a claim (BLUEPRINT §8.4), each the state it reaches. */
export const CLAIM_STEPS = [
  'raised',
  'serial_identified',
  'replacement_issued',
  'rma_raised',
  'closed',
] as const satisfies readonly WarrantyClaimState[];

/**
 * The place of a claim among its steps: the one it has reached, or past the last once it is closed.
 * One that was turned down has no steps to show.
 */
export function claimStep(state: WarrantyClaimState): number | undefined {
  if (state === 'closed') return CLAIM_STEPS.length;
  const at = CLAIM_STEPS.findIndex((step) => step === state);
  return at === -1 ? undefined : at;
}
