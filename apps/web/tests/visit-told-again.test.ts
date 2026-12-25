import { newId, type WhatsAppMilestone } from '@shakti/contracts';
import { asMigrator, createTestUser, onFormerNumber } from '@shakti/db/testing';
import {
  claimWhatsAppMessage,
  executeQuery,
  listNotices,
  moveSlot,
  visitTimeWords,
} from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { sweepWaitingMessages } from '../src/workers/messaging/sweep-waiting';
import { pushMessageOf } from '../src/workers/notify/deliver-notices';
import {
  bookings,
  cancelByHand,
  cancellations,
  cancelledWords,
  confirmVisit,
  customer,
  daysLater,
  DAY_MS,
  deliver,
  E,
  endProject,
  eventsOf,
  manager,
  messagesOf,
  moveVisit,
  notDelivered,
  notTold,
  projectOf,
  question,
  relativeOf,
  run,
  sender,
  stops,
  tellAgain,
  timeNotTold,
  toldTo,
  toldVisit,
  prepareVisitMessages,
  visitOf,
  workers,
  writes,
  type Customer,
  type Project,
  type Visit,
} from './support/visit-messages';
import { visitShown } from './support/visit-shown';

// Nobody is left waiting for a cancelled visit (docs/runs/phase7/fu-told-whatsapp.md, the review's
// round), on real Postgres: a silence is taken up again when the visit it was kept for leaves the
// time, each person is told in their own chat, a word WhatsApp never answered for is doubted, and
// where a customer cannot be told the office is asked to call. The same way through the workers as
// visit-cancelled.test.ts.
prepareVisitMessages();

const words = (visit: Visit) => visitTimeWords(visit.startsAt);

/** What each chat's cancellations name, in the order they were made. */
async function calledOff(project: Project): Promise<Map<string, string[]>> {
  const chats = new Map<string, string[]>();
  for (const m of await cancellations(project)) {
    chats.set(m.thread_id, [...(chats.get(m.thread_id) ?? []), m.template_params[0] ?? '']);
  }
  return chats;
}

/** A visit told for its day and cancelled while another stands at that time, so nothing is said. */
async function silenced(project: Project, standing: Visit | null = null) {
  const first = await toldVisit(project, 3 * DAY_MS);
  const other = standing ?? (await visitOf(project, first.startsAt));
  expect(await question(project, first)).toBe('time_taken');
  await cancelByHand(first);
  await deliver(await eventsOf([first]), 2);
  expect(await cancellations(project)).toEqual([]);
  expect(await notTold(project)).toEqual([]);
  return { first, other };
}

describe('a silence is taken up again when the other visit leaves the time', () => {
  it('moved, before anybody was told of it, and then cancelled', async () => {
    const project = await projectOf(await customer());
    const { first, other } = await silenced(project);
    const moved = daysLater(first.startsAt, 1);
    await moveVisit(other, moved);
    expect(await question(project, other)).toBe('queued');
    await cancelByHand(other);
    await deliver([...(await bookings(other)), ...(await eventsOf([other]))], 2);
    expect(await cancelledWords(project)).toEqual([[words(first)], [visitTimeWords(moved)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('booked while the cancellation waited, and moved by a message that fails', async () => {
    const project = await projectOf(await customer());
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const other = await visitOf(project, first.startsAt);
    const [waiting] = await cancellations(project);
    expect(await sender().send(waiting?.id)).toMatchObject({ refusal: 'visit_changed' });
    await moveVisit(other, daysLater(first.startsAt, 1));
    await deliver(await bookings(other), 2);
    const booked = (await messagesOf(project)).filter((m) => m.milestone === 'visit_booked');
    expect(await sender(undefined, { refuses: true }).send(booked.at(-1)?.id)).toMatchObject({
      status: 'failed',
    });
    // The first message was refused, and one made anew.
    const told = await cancellations(project);
    expect(told.map((m) => [m.status, m.template_params])).toEqual([
      ['refused', [words(first)]],
      ['queued', [words(first)]],
    ]);
    expect(await sender().send(told[1]?.id)).toMatchObject({ status: 'sent' });
    await deliver([...(await eventsOf([first])), ...(await bookings(other))]);
    expect(await cancellations(project)).toHaveLength(2);
    expect(await notTold(project)).toEqual([]);
  });

  it('moved, and the customer told of its new day', async () => {
    const project = await projectOf(await customer());
    const first = await toldVisit(project, 3 * DAY_MS);
    const other = await toldVisit(project, first.startsAt);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await moveVisit(other, daysLater(first.startsAt, 1));
    expect(await sender().send(await tellAgain(project, other))).toMatchObject({ status: 'sent' });
    expect(await cancelledWords(project)).toEqual([[words(first)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('cancelled, where another person of the customer knew of that one', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    const other = await toldVisit(project, first.startsAt);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    expect(await cancellations(project)).toEqual([]);
    expect(await question(project, other)).toBe('queued');
    await cancelByHand(other);
    await deliver(await eventsOf([other]), 3);
    expect(await calledOff(project)).toEqual(
      new Map([
        [son.threadId, [words(first)]],
        [c.threadId, [words(first)]],
      ]),
    );
    expect(await notTold(project)).toEqual([]);
  });

  it('and where they can no longer be told, the question says so and the office calls, once', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await relativeOf(c);
    const other = await toldVisit(project, first.startsAt);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await stops(c.threadId);
    expect(await question(project, other)).toBe('queued_in_part');
    await cancelByHand(other);
    await deliver(await eventsOf([other]), 3);
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('but not while a third still stands there, only once that one leaves', async () => {
    const project = await projectOf(await customer());
    const { first, other } = await silenced(project);
    const third = await visitOf(project, first.startsAt);
    expect(await question(project, other)).toBe('time_taken');
    await cancelByHand(other);
    await deliver(await eventsOf([other]));
    expect(await cancellations(project)).toEqual([]);
    await cancelByHand(third);
    await deliver(await eventsOf([third]), 2);
    expect(await cancelledWords(project)).toEqual([[words(first)]]);
  });

  it('with one call for the visits of one act, however often it is looked at again', async () => {
    const c = await customer();
    const [ended, other] = [await projectOf(c), await projectOf(c)];
    const visits = [await toldVisit(ended, 5 * DAY_MS), await toldVisit(ended, 3 * DAY_MS)];
    // The last of the act, which nobody was told of.
    visits.push(await visitOf(ended, 8 * DAY_MS));
    await stops(c.threadId);
    await endProject(ended);
    await deliver(await eventsOf(visits));
    expect(await notTold(ended)).toEqual([manager.id]);
    const later = await visitOf(other, 4 * DAY_MS, 'proposed');
    await confirmVisit(later);
    await deliver(await bookings(later), 2);
    expect(await notTold(ended)).toEqual([manager.id]);
  });

  it('with the office asked to call when the time came before anybody looked', async () => {
    const project = await projectOf(await customer());
    const { first, other } = await silenced(project);
    await cancelByHand(other);
    const after = new Date(first.startsAt.getTime() + 60_000);
    await deliver(await eventsOf([other]), 2, after);
    expect(await cancellations(project)).toEqual([]);
    // One call for the hour, about both visits.
    expect(await notTold(project)).toEqual([manager.id]);
    const [notice] = await asMigrator(
      (m) => m<{ about: string[] }[]>`select payload_json -> 'visitIds' as about from notifications
        where type = 'visit_cancel_not_told' and subject_id = ${project.projectId}`,
    );
    expect(notice?.about.sort()).toEqual([first.id, other.id].sort());
  });
});

describe('a customer with visits of two projects', () => {
  it('hears nothing while one of them stands at the time, and once when it goes too', async () => {
    const c = await customer();
    const [one, two] = [await projectOf(c), await projectOf(c)];
    const first = await toldVisit(one, 3 * DAY_MS);
    const other = await toldVisit(two, first.startsAt);
    expect(await question(one, first)).toBe('time_taken');
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    expect(await cancellations(one)).toEqual([]);
    await cancelByHand(other);
    await deliver(await eventsOf([other]), 2);
    expect(await cancelledWords(two)).toEqual([[words(other)]]);
    expect(await cancellations(one)).toEqual([]);
  });

  it('hears of the rest when a project ends and another comes at one of its times', async () => {
    const c = await customer();
    const [one, two] = [await projectOf(c), await projectOf(c)];
    const kept = await toldVisit(one, 3 * DAY_MS);
    const gone = await toldVisit(one, 5 * DAY_MS);
    await visitOf(two, kept.startsAt);
    expect(await question(one)).toBe('queued');
    await endProject(one);
    await deliver(await eventsOf([kept, gone]), 2);
    expect(await cancelledWords(one)).toEqual([[words(gone)]]);
    expect(await sender().send((await cancellations(one))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    expect(await notTold(one)).toEqual([]);
  });
});

describe('nobody hears in the place of the person who was told', () => {
  it('when that person’s number is out of use and only another wrote on the new one', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await onFormerNumber(c.threadId ?? '');
    await relativeOf(c);
    expect(await question(project, visit)).toBe('no_chat');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await cancellations(project)).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('nor of a move: the office calls', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await onFormerNumber(c.threadId ?? '');
    await relativeOf(c);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await deliver((await bookings(visit)).slice(-1), 2);
    expect(await messagesOf(project)).toHaveLength(1);
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  /** The chat made another customer's, as when two joined by mistake are parted. */
  async function givenAway(threadId: string | null) {
    const stranger = await customer({ chat: false });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update whatsapp_threads set account_id = ${stranger.accountId},
                        contact_phone_id = null, opportunity_id = null where id = ${threadId}`;
      }),
    );
  }

  it('nor a customer whose chat it is now, though the message waits', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [message] = await cancellations(project);
    // Between the worker's look and the sending.
    const worker = sender(undefined, { checked: () => givenAway(c.threadId) });
    expect(await worker.send(message?.id)).toMatchObject({ refusal: 'visit_changed' });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);

    const other = await customer();
    const second = await projectOf(other);
    const booked = await visitOf(second, 3 * DAY_MS, 'proposed');
    await confirmVisit(booked);
    const waiting = await tellAgain(second, booked);
    await givenAway(other.threadId);
    expect(await worker.send(waiting)).toMatchObject({ refusal: 'visit_changed' });
    expect(worker.sent).toEqual([]);
  });
});

describe('a move', () => {
  it('is told in each chat the visit was told in, once, and in no other', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    const second = daysLater(visit.startsAt, 1);
    await moveVisit(visit, second);
    // The farmer was told alone, so the farmer alone hears of the new day.
    await deliver(await bookings(visit), 2);
    expect((await messagesOf(project)).map((m) => m.thread_id)).toEqual([c.threadId, c.threadId]);

    await toldTo(project, visit, son.threadId);
    const third = daysLater(visit.startsAt, 2);
    await moveVisit(visit, third);
    await deliver(await bookings(visit), 3);
    const last = (await messagesOf(project)).slice(2);
    expect(last.map((m) => m.thread_id).sort()).toEqual([c.threadId, son.threadId].sort());
    expect(new Set(last.map((m) => m.template_params[1]))).toEqual(
      new Set([visitTimeWords(third)]),
    );
  });

  it('that does not reach a customer told of the old day has the office call, once', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const waiting = await tellAgain(project, visit);
    expect(await timeNotTold(project)).toEqual([]);
    await sender(undefined, { refuses: true }).send(waiting);
    await deliver(await bookings(visit), 2);
    expect(await timeNotTold(project)).toEqual([manager.id]);
    expect(await notTold(project)).toEqual([]);
  });

  it('nor when WhatsApp says so only later, or they cannot be written to at all', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const sent = await sender().send(await tellAgain(project, visit));
    expect(await timeNotTold(project)).toEqual([]);
    await notDelivered(c, sent);
    expect(await timeNotTold(project)).toEqual([manager.id]);

    const stopped = await customer();
    const other = await projectOf(stopped);
    const told = await toldVisit(other, 3 * DAY_MS);
    await stops(stopped.threadId);
    await moveVisit(told, daysLater(told.startsAt, 1));
    await deliver(await bookings(told), 3);
    expect(await timeNotTold(other)).toEqual([manager.id]);
  });

  it('to another engineer at the same time asks for no call, a first booking does', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const engineer = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }]);
    await moveVisit({ ...visit, engineerId: engineer.id }, visit.startsAt);
    await sender(undefined, { refuses: true }).send(await tellAgain(project, visit));
    expect(await timeNotTold(project)).toEqual([]);
    // Nobody knows of a visit whose only message did not arrive.
    const first = await visitOf(project, 5 * DAY_MS, 'proposed');
    await confirmVisit(first);
    await sender(undefined, { refuses: true }).send(await tellAgain(project, first));
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('away and back while the worker looks leaves the booking’s message to go', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const waiting = await tellAgain(project, visit);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    // The worker has read that the visit moved, and has not refused the message yet.
    const worker = sender(undefined, {
      checked: async () => {
        await moveVisit(visit, visit.startsAt);
      },
    });
    expect(await worker.send(waiting)).toMatchObject({ status: 'sent' });
    expect(worker.sent.map((m) => m.bodyParameters[1])).toEqual([words(visit)]);
  });

  it('away and back while each message still waits: the last one alone goes', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    for (const at of [moved, daysLater(visit.startsAt, 2), moved]) {
      await moveVisit(visit, at);
      await tellAgain(project, visit);
    }
    const worker = sender();
    for (const m of (await messagesOf(project)).slice(1)) await worker.send(m.id);
    expect(worker.sent.map((m) => m.bodyParameters[1])).toEqual([visitTimeWords(moved)]);
    // The refused ones are nothing to call about.
    expect(await timeNotTold(project)).toEqual([]);
  });

  it('back after the booking’s message was refused is told anew', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const waiting = await tellAgain(project, visit);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    expect(await sender().send(waiting)).toMatchObject({ refusal: 'visit_changed' });
    await moveVisit(visit, visit.startsAt);
    await deliver(await bookings(visit), 2);
    const booked = await messagesOf(project);
    expect(booked.map((m) => m.status)).toEqual(['refused', 'queued']);
    const worker = sender();
    expect(await worker.send(booked[1]?.id)).toMatchObject({ status: 'sent' });
    expect(worker.sent.map((m) => m.bodyParameters[1])).toEqual([words(visit)]);
  });

  it('to somebody else while the message waits refuses it, and does not look for ever', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const waiting = await tellAgain(project, visit);
    const engineer = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'Another Visit Engineer',
    });
    await run(manager, moveSlot, {
      entityId: E,
      slotId: visit.id,
      engineerId: engineer.id,
      startsAt: visit.startsAt.toISOString(),
      endsAt: new Date(visit.startsAt.getTime() + 3_600_000).toISOString(),
      overrideReason: 'The customer asked for it',
      seen: await visitShown(visit.id),
    });
    expect(await sender().send(waiting)).toMatchObject({ refusal: 'visit_changed' });
  });
});

describe('a visit booked again for a time the customer heard nobody comes at', () => {
  it('has the office call when that booking does not reach them', async () => {
    const project = await projectOf(await customer());
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await sender().send((await cancellations(project))[0]?.id);
    const again = await visitOf(project, first.startsAt, 'proposed');
    await confirmVisit(again);
    await sender(undefined, { refuses: true }).send(await tellAgain(project, again));
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('also while WhatsApp has the word that nobody comes and has not answered', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const messageId = (await cancellations(project))[0]?.id ?? '';
    expect(await run(workers(), claimWhatsAppMessage, { entityId: E, messageId })).toMatchObject({
      claimed: true,
    });
    await stops(c.threadId);
    const again = await visitOf(project, first.startsAt, 'proposed');
    await confirmVisit(again);
    await tellAgain(project, again);
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });
});

describe('a move WhatsApp did not answer for', () => {
  it.each(['reached', 'lost'] as const)(
    'may have been read (%s): the cancellation names both days',
    async (silent) => {
      const project = await projectOf(await customer());
      const visit = await toldVisit(project, 3 * DAY_MS);
      const moved = daysLater(visit.startsAt, 1);
      await moveVisit(visit, moved);
      expect(
        await sender(undefined, { silent }).send(await tellAgain(project, visit)),
      ).toMatchObject({ status: 'failed' });
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]), 2);
      expect(await cancelledWords(project)).toEqual([
        [`${words(visit)} and ${visitTimeWords(moved)}`],
      ]);
      expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
        status: 'sent',
      });
      expect(await notTold(project)).toEqual([]);
    },
  );

  it('and neither day alone is enough when somebody comes on one of them', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    await sender(undefined, { silent: 'reached' }).send(await tellAgain(project, visit));
    const other = await visitOf(project, visit.startsAt);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(moved)]]);
    expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    await cancelByHand(other);
    await deliver(await eventsOf([other]), 2);
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(moved)], [words(visit)]]);
  });
});

describe('a message a worker took and never answered for', () => {
  /** As if its worker had stopped that long ago, and everything before it had gone the day before. */
  const takenAgo = (project: Project, id: string | undefined, minutes: number) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update whatsapp_messages
                    set send_attempted_at = send_attempted_at - interval '1 day'
                  where status <> 'queued'
                    and id in (select message_id from whatsapp_milestone_sends
                                where subject_id = ${project.projectId})`;
        await tx`update whatsapp_messages
                    set send_attempted_at = now() - make_interval(mins => ${minutes})
                  where id = ${id ?? ''}`;
      }),
    );
  const sweep = () => sweepWaitingMessages({ requestId: newId() });

  it('is settled by the hourly sweep after an hour, and the office calls, once', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const id = (await cancellations(project))[0]?.id;
    await takenAgo(project, id, 55);
    await sweep();
    expect((await cancellations(project))[0]).toMatchObject({ status: 'queued' });
    await takenAgo(project, id, 65);
    await sweep();
    expect((await cancellations(project))[0]).toMatchObject({ status: 'failed', refusal: null });
    expect(await notTold(project)).toEqual([manager.id]);
    await sweep();
    // Nothing is sent again, by the queue or by the event.
    const worker = sender();
    expect(await worker.send(id)).toMatchObject({ status: 'skipped' });
    await deliver(await eventsOf([visit]));
    expect(worker.sent).toEqual([]);
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('has the office call too when it books a time they heard nobody comes at', async () => {
    const project = await projectOf(await customer());
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await sender().send((await cancellations(project))[0]?.id);
    const again = await visitOf(project, first.startsAt, 'proposed');
    await confirmVisit(again);
    await takenAgo(project, await tellAgain(project, again), 65);
    await sweep();
    await sweep();
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('counts as one the customer may have read, before and after it is settled', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    await takenAgo(project, await tellAgain(project, visit), 12);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([
      [`${words(visit)} and ${visitTimeWords(moved)}`],
    ]);
  });
});

describe('the notice', () => {
  /** What the centre and an alert say of the project's notice to whoever cancelled. */
  async function seen(project: Project) {
    const page = await executeQuery(manager, { entityIds: [E], requestId: newId() }, (ctx) =>
      listNotices(ctx, { limit: 50 }),
    );
    const mine = page.items.filter(
      (n) => n.subjectId === project.projectId && n.type === 'visit_cancel_not_told',
    );
    return mine.map(({ id, type, entityId, subjectId, othersTold }) => ({
      othersTold,
      alert: pushMessageOf({
        id,
        type,
        entityId,
        subjectId,
        userId: manager.id,
        payload: othersTold === null ? {} : { othersTold },
        push: 'none',
        targets: [],
      }).body,
    }));
  }

  const people = async (project: Project) =>
    (
      await asMigrator(
        (m) => m<{ others: number | null }[]>`
          select (payload_json ->> 'othersTold')::int as others from notifications
           where type = 'visit_cancel_not_told' and subject_id = ${project.projectId}`,
      )
    ).map((r) => r.others);

  it('says that others were told too, and only then', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await toldTo(project, visit, son.threadId);
    await stops(c.threadId);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await people(project)).toEqual([1]);
    expect(await seen(project)).toEqual([
      { othersTold: 1, alert: expect.stringContaining('at least one more person') as string },
    ]);

    const alone = await customer();
    const second = await projectOf(alone);
    const other = await toldVisit(second, 3 * DAY_MS);
    await cancelByHand(other);
    await deliver(await eventsOf([other]));
    await sender(undefined, { refuses: true }).send((await cancellations(second))[0]?.id);
    expect(await people(second)).toEqual([null]);
    expect(await seen(second)).toEqual([
      { othersTold: null, alert: expect.not.stringContaining('one more person') as string },
    ]);
  });
});

describe('what the customer knows changes as the message is made', () => {
  it('and it is made again for the day they know then', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const sent = await sender().send(await tellAgain(project, visit));
    await cancelByHand(visit);
    const events = await eventsOf([visit]);
    // The visit is held, so the worker has read the days and waits to queue its message, while
    // WhatsApp reports that the move's message did not arrive.
    let making: Promise<unknown> = Promise.resolve();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid
          from schedule_slots where id = ${visit.id} for update`;
        making = deliver(events).then(
          () => 'done',
          (error: unknown) => (error as { details?: { reason?: string } }).details?.reason,
        );
        for (let waits = 0; waits === 0;) {
          const [row] = await tx<{ waits: number }[]>`select count(*)::int as waits from pg_locks
            where not granted and ${me?.pid ?? 0} = any (pg_blocking_pids(pid))`;
          waits = row?.waits ?? 0;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        await notDelivered(c, sent);
      }),
    );
    expect(await making).toBe('event_in_progress');
    expect(await cancellations(project)).toEqual([]);
    await deliver(events);
    expect(await cancelledWords(project)).toEqual([[words(visit)]]);
  });
});

describe('random lives of a customer’s visits', () => {
  /** A small generator with a seed, so a life that fails can be lived again. */
  function dice(seed: number) {
    let a = seed;
    return (n: number) => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * n);
    };
  }

  interface Read {
    to: string;
    milestone: WhatsAppMilestone;
    visits: string[];
    times: number[];
  }

  /**
   * One life: two people and two projects, visits booked, moved and cancelled for one of two times,
   * events and messages that come late or out of order, and a WhatsApp that refuses some and leaves
   * others unanswered. Then everything still waiting is handled, and it answers who still waits for
   * a cancelled visit with no call asked for.
   */
  async function live(seed: number): Promise<string[]> {
    const roll = dice(seed);
    const c: Customer = await customer();
    const son = await relativeOf(c);
    const projects = [await projectOf(c), await projectOf(c)];
    const start = new Date(Date.now() + 3 * DAY_MS);
    const days = [start, daysLater(start, 1)];
    const visits: { visit: Visit; project: Project; at: Date; confirmed: boolean }[] = [];
    const handled = new Set<string>();
    const read: Read[] = [];
    const day = () => days[roll(days.length)] ?? start;

    const events = async () =>
      visits.length === 0
        ? []
        : [
            ...(await eventsOf(
              visits.map((v) => v.visit),
              'projects.visit.booked',
            )),
            ...(await eventsOf(visits.map((v) => v.visit))),
          ]
            .filter((e) => !handled.has(e.id))
            .sort((a, b) => a.id.localeCompare(b.id));
    const handle = async (newest: boolean) => {
      const event = (await events()).at(newest ? -1 : 0);
      if (event === undefined) return false;
      await deliver([event]);
      handled.add(event.id);
      return true;
    };
    const send = async (steady: boolean) => {
      const [m] = await asMigrator(
        (sql) => sql<
          { id: string; milestone: WhatsAppMilestone; visits: string[]; times: Date[] }[]
        >`
          select m.id::text as id, s.milestone, s.visit_times as times,
                 coalesce(s.visit_ids::text[], array[split_part(s.occasion, '@', 1)]) as visits
            from whatsapp_milestone_sends s join whatsapp_messages m on m.id = s.message_id
           where s.subject_id = any(${projects.map((p) => p.projectId)}::uuid[])
             and m.status = 'queued' and m.send_attempted_at is null
           order by m.id limit 1`,
      );
      if (m === undefined) return false;
      const luck = steady ? 0 : roll(10);
      const worker = sender(undefined, {
        refuses: luck === 9,
        silent: luck === 8 ? 'reached' : luck === 7 ? 'lost' : undefined,
      });
      await worker.send(m.id);
      const [got] = worker.sent;
      if (got !== undefined) {
        read.push({ ...m, to: got.to, times: m.times.map((t) => new Date(t).getTime()) });
      }
      return true;
    };

    for (let step = 0; step < 28; step += 1) {
      const standing = visits.filter((v) => v.confirmed);
      const one = standing[roll(Math.max(standing.length, 1))];
      const what = roll(10);
      if (what < 2 || one === undefined) {
        const project = projects[roll(4) === 0 ? 1 : 0] ?? projects[0];
        if (project === undefined) continue;
        const at = day();
        const visit = await visitOf(project, at, 'proposed');
        await confirmVisit(visit);
        visits.push({ visit, project, at: visit.startsAt, confirmed: true });
      } else if (what < 3) {
        const at = day();
        at.setUTCSeconds(0, 0);
        await moveVisit(one.visit, at);
        one.at = at;
      } else if (what < 5) {
        await cancelByHand(one.visit);
        one.confirmed = false;
      } else if (what < 7) {
        await handle(roll(4) === 0);
      } else if (what < 9) {
        await send(false);
      } else {
        await writes(roll(2) === 0 ? c.waId : son.waId, 'When does somebody come?');
      }
    }
    for (let more = true; more;) more = (await handle(false)) || (await send(false));

    // A notice names every visit it asks to call about.
    const calls = await asMigrator(
      (m) => m<
        { about: string }[]
      >`select jsonb_array_elements_text(payload_json -> 'visitIds') as about from notifications
        where type = 'visit_cancel_not_told'
          and subject_id = any(${projects.map((p) => p.projectId)}::uuid[])`,
    );
    const called = new Set(calls.map((call) => call.about));
    const waiting: string[] = [];
    for (const { visit } of visits.filter((v) => !v.confirmed)) {
      for (const to of [c.waId, son.waId]) {
        const mine = read.map((r, at) => ({ ...r, at })).filter((r) => r.to === to);
        const last = mine.findLast(
          (r) => r.milestone === 'visit_booked' && r.visits[0] === visit.id,
        );
        const time = last?.times[0];
        if (last === undefined || time === undefined) continue;
        const told = mine.some(
          (r) => r.at > last.at && r.milestone === 'visit_cancelled' && r.times.includes(time),
        );
        const comes = visits.some((v) => v.confirmed && v.at.getTime() === time);
        // The office was asked to call about it, or about another cancelled for that time.
        const asked = read.some(
          (r) => r.times.includes(time) && r.visits.some((id) => called.has(id)),
        );
        if (!told && !comes && !asked && !called.has(visit.id)) {
          waiting.push(`life ${String(seed)}: ${visit.id} at ${new Date(time).toISOString()}`);
        }
      }
    }
    return waiting;
  }

  // The first two left somebody waiting before a silence was taken up again.
  const SEEDS = [16, 30, 1, 2, 3, 4, 5, 6, 7, 8];
  it('leave nobody waiting for a cancelled visit without a call asked for', async () => {
    const waiting: string[] = [];
    for (const seed of SEEDS) waiting.push(...(await live(seed)));
    expect(waiting).toEqual([]);
  }, 120_000);
});
