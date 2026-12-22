// J11's screens (docs/03-roadmap-appendix/phase4.md §9.1): how a handover's WhatsApp messages and
// a CMC term read. Pure functions, so the screens and their tests share them. Browser code: types
// only from the contracts.

import type { CmcState, HandoverMilestone, ProjectMilestoneSendDto } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';

/** The two messages a handover sends, in the order they go. */
export const HANDOVER_MESSAGES: readonly HandoverMilestone[] = ['installed', 'handover_kit'];

/** What became of one message, as the tab says it. */
export type SendShown = 'sent' | 'waiting' | 'held' | 'notSent';

/**
 * One message's outcome: sent (sent, delivered or read), waiting to go (queued), held while its
 * template waits for approval, or not sent (refused, failed, or never queued: no template mapped,
 * no chat with the customer, no consent, or the number stopped messages).
 */
export function sendShown(send: ProjectMilestoneSendDto | undefined): SendShown {
  if (send === undefined) return 'notSent';
  if (send.outcome === 'held') return 'held';
  switch (send.messageStatus) {
    case 'sent':
    case 'delivered':
    case 'read':
      return 'sent';
    case 'queued':
    case null:
      return 'waiting';
    default:
      return 'notSent';
  }
}

export const SEND_TONE: Record<SendShown, StatusTone> = {
  sent: 'success',
  waiting: 'info',
  held: 'warning',
  notSent: 'neutral',
};

/** How each state of a CMC term reads as a badge. */
export const CMC_STATE_TONE: Record<CmcState, StatusTone> = {
  active: 'success',
  due: 'warning',
  expired: 'danger',
  renewed: 'neutral',
};

/** A term may be renewed while it is due or once it has expired. */
export function cmcRenewable(state: CmcState): boolean {
  return state === 'due' || state === 'expired';
}

/** The register's states, in the order its filter shows them, due first. */
export const CMC_REGISTER_STATES: readonly CmcState[] = ['due', 'active', 'expired', 'renewed'];

/** The register filtered by one state, in one company. */
export function cmcRegisterHref(entityId: number, state: CmcState): Route {
  return `/projects/cmc?company=${String(entityId)}&state=${state}` as Route;
}

/** The register's state a `?state=` value names, due for anything else. */
export function cmcRegisterState(value: string | undefined): CmcState {
  return (CMC_REGISTER_STATES as readonly string[]).includes(value ?? '')
    ? (value as CmcState)
    : 'due';
}

/** How long the tab waits for a kit being prepared, asking every `HANDOVER_KIT_POLL_MS`. */
export const HANDOVER_KIT_POLL_MS = 2_000;
export const HANDOVER_KIT_WAIT_MS = 90_000;
