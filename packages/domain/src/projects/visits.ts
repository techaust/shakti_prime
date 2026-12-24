import {
  VISIT_OFFER_MAX,
  WHATSAPP_VISIT_MILESTONES,
  type MessagingRefusal,
} from '@shakti/contracts';
import { maskIdentityNumbers } from '../privacy/identity-numbers';
import { istDay, type SlotSuggestion } from './schedule';

/**
 * Visit booking's pure parts (J9, docs/03-roadmap-appendix/phase4.md §8.2): which of the slot
 * finder's free times the Concierge offers a customer, and the words a visit's WhatsApp milestones
 * give their template.
 */

/**
 * Up to `count` of the slot finder's free times to offer a customer, taken in the finder's own
 * order (`suggestSlots()`: shortest trip first): first one a day, so the customer has days to
 * choose from, then other times of those days; never two at the same start (the customer picks a
 * time, not an engineer). Answered by start, as the customer reads them.
 */
export function pickVisitOffers(
  found: readonly SlotSuggestion[],
  count: number = VISIT_OFFER_MAX,
): SlotSuggestion[] {
  const picked: SlotSuggestion[] = [];
  const days = new Set<string>();
  for (const s of found) {
    if (picked.length >= count) break;
    const day = istDay(s.startsAt);
    if (days.has(day)) continue;
    days.add(day);
    picked.push(s);
  }
  for (const s of found) {
    if (picked.length >= count) break;
    if (picked.some((p) => p.startsAt.getTime() === s.startsAt.getTime())) continue;
    picked.push(s);
  }
  return picked.sort(
    (a, b) =>
      a.startsAt.getTime() - b.startsAt.getTime() || a.engineerId.localeCompare(b.engineerId),
  );
}

const IST_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/**
 * A visit's start as a customer reads it, in India: `Thursday 03-12-2026, 10:30 am`. The date is
 * written as every document of the platform writes it (DD-MM-YYYY).
 */
export function visitTimeWords(at: Date): string {
  const parts = Object.fromEntries(IST_PARTS.formatToParts(at).map((p) => [p.type, p.value]));
  const period = (parts.dayPeriod ?? '').toLowerCase();
  return `${parts.weekday ?? ''} ${parts.day ?? ''}-${parts.month ?? ''}-${parts.year ?? ''}, ${
    parts.hour ?? ''
  }:${parts.minute ?? ''} ${period}`;
}

/**
 * One time of an offer as the reply that carries it numbers it (`whatsappAnswers.visitOfferTime`,
 * `1. Thursday 03-12-2026, 10:30 am`): a pick stands only while the reply sent to the customer still
 * holds this line (`app.visit_offer_choose()`).
 */
export function visitOfferLine(position: number, startsAt: Date): string {
  return `${String(position)}. ${visitTimeWords(startsAt)}`;
}

/** Each time once, the earliest first. */
export function distinctTimes(times: readonly Date[]): Date[] {
  return [...new Set(times.map((time) => time.getTime()))]
    .sort((a, b) => a - b)
    .map((time) => new Date(time));
}

/** How many days of visits cancelled together their one message names; the rest are counted. */
const CANCELLED_DAYS_NAMED = 3;

/**
 * The starts of the visits one act cancelled as their customer reads them, in one line:
 * `Thursday 03-12-2026, 10:30 am and Friday 04-12-2026, 2:00 pm`; beyond three, the first three
 * and how many more. Two visits at one time, an engineer's and a crew's, are one time.
 */
export function cancelledVisitWords(starts: readonly Date[]): string {
  const days = distinctTimes(starts).map(visitTimeWords);
  const named = days.slice(0, CANCELLED_DAYS_NAMED);
  const rest = days.length - named.length;
  const last = rest > 0 ? `${String(rest)} more` : (named.pop() ?? '');
  return named.length === 0 ? last : `${named.join(', ')} and ${last}`;
}

/**
 * The values of a visit's milestone (`visit_booked`, `visit_reminder`), in the order
 * `WHATSAPP_MILESTONE_VALUES` names them: who comes (the engineer's name, or the crew's) and when.
 */
export function visitMilestoneValues(visit: { with: string; startsAt: Date }): string[] {
  return [visit.with, visitTimeWords(visit.startsAt)];
}

/** The visit a waiting milestone message is about, as it stands when the message would go. */
export interface MessagedVisit {
  slotId: string;
  state: string;
  startsAt: Date;
  /** Who comes now: the engineer's name, or the crew's. */
  with: string;
  /**
   * What the message says of its visits is so (`app.visit_message_state()`): a booking's or a
   * reminder's visit is confirmed for the time it names; somebody else comes at no time a
   * cancellation names, and each is still the one its person was last told.
   */
  stands: boolean;
  /**
   * The visits of a cancellation to call its person about should it not go: none when somebody else
   * comes at every time they know of, so there is nothing to call off.
   */
  toCall: string[];
  /** The first time the message names, as the customer reads it. */
  firstTime: Date;
}

/**
 * Why a visit's message may no longer go, asked just before it does; null when it may.
 * `visit_changed`: it no longer says what is so. A booking or a reminder does while its visit is
 * confirmed for the time and the person its values name (compared as they were stored, with long
 * numbers masked); a cancellation does unless somebody comes at such a time after all, or its
 * person was last told another one.
 * `visit_time_passed`: the first time it names has come, so it would reach the customer too late.
 * Every other milestone may always go.
 */
export function visitMessageRefusal(
  milestone: string,
  values: readonly string[],
  visit: MessagedVisit | null,
  now: Date,
): Extract<MessagingRefusal, 'visit_changed' | 'visit_time_passed'> | null {
  if (!(WHATSAPP_VISIT_MILESTONES as readonly string[]).includes(milestone)) return null;
  if (visit?.stands !== true) return 'visit_changed';
  if (milestone !== 'visit_cancelled') {
    const current = visitMilestoneValues(visit).map((v) => maskIdentityNumbers(v).text);
    const stands =
      visit.state === 'confirmed' &&
      current.length === values.length &&
      current.every((v, i) => v === values[i]);
    if (!stands) return 'visit_changed';
  }
  return visit.firstTime <= now ? 'visit_time_passed' : null;
}
