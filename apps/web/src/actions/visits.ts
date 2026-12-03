'use server';

import {
  BookVisitInput,
  ThreadVisitOffersInput,
  type ScheduleSlotDto,
  type ThreadVisitOffersDto,
} from '@shakti/contracts';
import {
  bookVisit as bookVisitCommand,
  executeCommand,
  executeQuery,
  listThreadVisitOffers,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/*
 * J9 visit booking (docs/03-roadmap-appendix/phase4.md §8.2): a person books a visit in one save,
 * and the conversation reads the visit times the WhatsApp assistant offered on a chat.
 */

/** `projects.visit.book`: J5's propose then confirm, in one save, by a person. */
export async function bookVisit(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ScheduleSlotDto>> {
  return toResult('bookVisit', async () => {
    const principal = await signedIn();
    const input = parseInput(BookVisitInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      bookVisitCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The visit times offered on one chat, read as the viewer. */
export async function loadThreadVisitOffers(
  rawInput: unknown,
): Promise<ActionResult<ThreadVisitOffersDto>> {
  return toResult('loadThreadVisitOffers', async () => {
    const principal = await signedIn();
    const input = parseInput(ThreadVisitOffersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listThreadVisitOffers(context, input),
      { name: 'loadThreadVisitOffers' },
    );
  });
}
