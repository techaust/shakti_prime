import { newId } from '@shakti/contracts';
import { asMigrator, createTestUser, onFormerNumber, principalFor } from '@shakti/db/testing';
import {
  cancelSlot,
  mergeCustomers,
  moveSlot,
  notifyEvent,
  unmergeCustomers,
  visitTimeWords,
} from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { sweepWaitingMessages } from '../src/workers/messaging/sweep-waiting';
import {
  bookings,
  cancelByHand,
  cancellations,
  cancelledWords,
  channel,
  confirmVisit,
  customer,
  daysLater,
  DAY_MS,
  deliver,
  E,
  endProject,
  eventsOf,
  exec,
  manager,
  messagesOf,
  moveVisit,
  notDelivered,
  notTold,
  owner,
  prepareVisitMessages,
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
  visitOf,
  workers,
  writes,
  type Project,
  type Visit,
} from './support/visit-messages';
import { visitShown } from './support/visit-shown';

// The last ways a customer was left waiting for a team that does not come with nobody asked to call
// (docs/runs/phase7/fu-told-whatsapp.md, the review's round), on real Postgres and the same way
// through the workers as visit-told-again.test.ts.
prepareVisitMessages();

const words = (visit: Visit) => visitTimeWords(visit.startsAt);
const sweep = () => sweepWaitingMessages({ requestId: newId() });
const refused = sender(undefined, { refuses: true });

/** The notices about the project of one kind: for whom, and what each says of the visits. */
const noticeRows = (project: Project, type: string) =>
  asMigrator(
    (m) => m<{ user_id: string; payload_json: Record<string, unknown> }[]>`
      select user_id::text as user_id, payload_json from notifications
       where type = ${type} and subject_id = ${project.projectId} order by created_at, id`,
  );

describe('a cancellation that did not go while another visit stood at its time', () => {
  /** Told of a visit whose cancellation waits, with another confirmed for its time since. */
  async function waiting() {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const [message] = await cancellations(project);
    const other = await visitOf(project, first.startsAt);
    return { c, project, first, other, message };
  }

  it('since they stopped messages: the office calls once that visit is moved', async () => {
    const { c, project, first, other, message } = await waiting();
    await stops(c.threadId);
    expect(await sender().send(message?.id)).toMatchObject({ refusal: 'opted_out' });
    // Somebody comes at that time, so there is nothing to call about yet.
    expect(await notTold(project)).toEqual([]);
    await moveVisit(other, daysLater(first.startsAt, 1));
    await deliver(await bookings(other), 3);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('since WhatsApp says later that it did not arrive: the same, and nothing goes again', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const sent = await sender().send((await cancellations(project))[0]?.id);
    const other = await visitOf(project, first.startsAt);
    await notDelivered(c, sent);
    expect(await notTold(project)).toEqual([]);
    await moveVisit(other, daysLater(first.startsAt, 1));
    await deliver(await bookings(other), 3);
    expect(await notTold(project)).toEqual([manager.id]);
    expect(await cancellations(project)).toHaveLength(1);
  });

  it('and the question about the other visit says that not everybody can be told', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const sent = await sender().send((await cancellations(project))[0]?.id);
    await relativeOf(c);
    const other = await toldVisit(project, first.startsAt);
    expect(await question(project, other)).toBe('queued');
    await notDelivered(c, sent);
    expect(await question(project, other)).toBe('queued_in_part');
  });

  it('when nobody knows whether the word for another visit of that time arrived: a call, and not the same words again', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    const other = await toldVisit(project, first.startsAt);
    for (const visit of [first, other]) {
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]));
    }
    const [message, ...more] = await cancellations(project);
    expect(more).toEqual([]);
    expect(await sender(undefined, { silent: 'lost' }).send(message?.id)).toMatchObject({
      status: 'failed',
    });
    await sweep();
    await sweep();
    expect(await cancellations(project)).toHaveLength(1);
    const called = (await noticeRows(project, 'visit_cancel_not_told')).flatMap(
      (row) => row.payload_json.visitIds as string[],
    );
    expect(called.sort()).toEqual([first.id, other.id].sort());
  });

  it('nor again when the event of a visit nobody was told of comes once more', async () => {
    const project = await projectOf(await customer());
    const told = await toldVisit(project, 3 * DAY_MS);
    const never = await visitOf(project, told.startsAt);
    await cancelByHand(never);
    await deliver(await eventsOf([never]));
    await cancelByHand(told);
    await deliver(await eventsOf([told]));
    await sender(undefined, { silent: 'lost' }).send((await cancellations(project))[0]?.id);
    await deliver(await eventsOf([never]));
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([manager.id]);
  });
});

describe('a visit that becomes another customer’s leaves its time too', () => {
  it('and whoever waited for one cancelled there is told by the hourly sweep, once', async () => {
    const [kept, joined] = [await customer(), await customer()];
    const project = await projectOf(kept);
    const theirs = await projectOf(joined);
    const first = await toldVisit(project, 3 * DAY_MS);
    await visitOf(theirs, first.startsAt);
    const { id: mergeId } = await run<{ id: string }>(exec, mergeCustomers, {
      entityId: E,
      keptAccountId: kept.accountId,
      mergedAccountId: joined.accountId,
    });
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    expect(await cancellations(project)).toEqual([]);
    await sweep();
    expect(await cancellations(project)).toEqual([]);
    await run(exec, unmergeCustomers, { entityId: E, mergeId });
    await Promise.all([sweep(), sweep()]);
    await sweep();
    expect(await cancelledWords(project)).toEqual([[words(first)]]);
    expect(await cancellations(theirs)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('a notice that could not be written', () => {
  it('is written by the next hourly sweep, once', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [message] = await cancellations(project);
    await stops(c.threadId);
    // As when the worker stopped between the refusal and the notice.
    await asMigrator(
      (
        m,
      ) => m`update whatsapp_messages set status = 'refused', refusal = 'opted_out', status_at = now()
                where id = ${message?.id ?? ''}`,
    );
    await sweep();
    await sweep();
    expect(await notTold(project)).toEqual([manager.id]);
    expect(await cancellations(project)).toHaveLength(1);
  });
});

describe('a move while WhatsApp has the booking’s message and has not answered', () => {
  it('waits for the answer, then goes to the person that message was for', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const booked = await tellAgain(project, visit);
    const son = await relativeOf(c);
    const moved = daysLater(visit.startsAt, 1);
    const worker = sender(undefined, {
      meanwhile: async () => {
        await moveVisit(visit, moved);
        await expect(deliver((await bookings(visit)).slice(-1))).rejects.toMatchObject({
          details: { reason: 'event_in_progress' },
        });
      },
    });
    expect(await worker.send(booked)).toMatchObject({ status: 'sent' });
    await writes(son.waId, 'And when does he come?');
    await deliver((await bookings(visit)).slice(-1));
    expect((await messagesOf(project)).map((m) => [m.thread_id, m.template_params[1]])).toEqual([
      [c.threadId, words(visit)],
      [c.threadId, visitTimeWords(moved)],
    ]);
  });
});

describe('a new day the office was asked to give by phone', () => {
  /** Told of day 1 by WhatsApp, moved to day 2 by a message that failed. */
  async function movedByPhone() {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const second = daysLater(visit.startsAt, 1);
    await moveVisit(visit, second);
    await refused.send(await tellAgain(project, visit));
    expect(await timeNotTold(project)).toEqual([manager.id]);
    return { c, project, visit, second };
  }

  it('may be known: a cancellation names it beside the day WhatsApp told', async () => {
    const { project, visit, second } = await movedByPhone();
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await cancelledWords(project)).toEqual([
      [`${words(visit)} and ${visitTimeWords(second)}`],
    ]);
    expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    expect(await notTold(project)).toEqual([]);
  });

  it('and a move back that does not arrive asks for a call again, each move once', async () => {
    const { project, visit, second } = await movedByPhone();
    await moveVisit(visit, visit.startsAt);
    await refused.send(await tellAgain(project, visit));
    await deliver(await bookings(visit), 2);
    expect(await timeNotTold(project)).toHaveLength(2);
    await moveVisit(visit, second);
    await refused.send(await tellAgain(project, visit));
    await deliver((await bookings(visit)).slice(-1), 2);
    expect(await timeNotTold(project)).toHaveLength(3);
  });

  it('is known no more once a later word arrived', async () => {
    const { project, visit } = await movedByPhone();
    const third = daysLater(visit.startsAt, 2);
    await moveVisit(visit, third);
    expect(await sender().send(await tellAgain(project, visit))).toMatchObject({ status: 'sent' });
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(third)]]);
  });
});

describe('a notice goes once for one visit and one reason', () => {
  it('whoever changed the visit since', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    await refused.send(await tellAgain(project, visit));
    const engineer = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }]);
    // Another person gives it to another engineer at the same time, and that fails too.
    await run(owner, moveSlot, {
      entityId: E,
      slotId: visit.id,
      engineerId: engineer.id,
      startsAt: moved.toISOString(),
      endsAt: new Date(moved.getTime() + 3_600_000).toISOString(),
      overrideReason: 'The customer asked for it',
      seen: await visitShown(visit.id),
    });
    await refused.send(await tellAgain(project, visit));
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('whoever is to be told by then, and with two workers at one moment', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const gone = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
    await stops(c.threadId);
    await run(principalFor('project_manager', [E], { id: gone.id }), cancelSlot, {
      entityId: E,
      slotId: visit.id,
      reason: 'The engineer is unwell',
      seen: await visitShown(visit.id),
    });
    const events = await eventsOf([visit]);
    await Promise.all([deliver(events), deliver(events), deliver(events)]);
    expect(await notTold(project)).toEqual([gone.id]);
    // They leave, so the project's people would be told now.
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${gone.id}`);
    await deliver(events);
    expect(await notTold(project)).toEqual([gone.id]);
  });

  it('and the two that ask for different people wait for one another', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    const ask = (cancelledBy: string) =>
      run(workers(), notifyEvent, {
        event: 'projects.visit.cancel_not_told',
        entityId: E,
        eventId: newId(),
        projectId: project.projectId,
        visitIds: [visit.id],
        cancelledBy,
        peopleTold: 1,
      });
    let both: Promise<unknown> = Promise.resolve();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`
          select pg_backend_pid() as pid, pg_advisory_xact_lock(
            hashtext('app.notice_visit_call_people'), hashtext(${project.projectId}))::text`;
        let done = 0;
        both = Promise.all([owner, manager].map((who) => ask(who.id).then(() => (done += 1))));
        for (let waits = 0; waits === 0 && done < 2;) {
          const [row] = await tx<{ waits: number }[]>`select count(*)::int as waits from pg_locks
            where not granted and ${me?.pid ?? 0} = any (pg_blocking_pids(pid))`;
          waits = row?.waits ?? 0;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(done).toBe(0);
      }),
    );
    await both;
    expect(await notTold(project)).toHaveLength(1);
  });

  it('and no message goes once the office was asked, though they can be written to again', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await onFormerNumber(c.threadId ?? '');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await notTold(project)).toEqual([manager.id]);
    // They write on the number in use now.
    await writes(c.waId, 'When do you come?');
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toEqual([]);
  });

  it('but again for a visit of the act that had nothing to call about then', async () => {
    const c = await customer();
    const [ended, other] = [await projectOf(c), await projectOf(c)];
    const kept = await toldVisit(ended, 3 * DAY_MS);
    const gone = await toldVisit(ended, 5 * DAY_MS);
    const standing = await visitOf(other, kept.startsAt);
    await stops(c.threadId);
    await endProject(ended);
    const events = await eventsOf([kept, gone]);
    await deliver(events, 2);
    expect(await notTold(ended)).toEqual([manager.id]);
    await moveVisit(standing, daysLater(kept.startsAt, 9));
    await deliver(await bookings(standing), 3);
    await deliver(events);
    expect(await notTold(ended)).toEqual([manager.id, manager.id]);
    expect((await noticeRows(ended, 'visit_cancel_not_told')).map((n) => n.payload_json)).toEqual([
      { visitIds: [gone.id] },
      { visitIds: [kept.id] },
    ]);
  });

  it('and says of a move, too, that more than one person was told', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await toldTo(project, visit, son.threadId);
    await stops(c.threadId);
    await moveVisit(visit, daysLater(visit.startsAt, 2));
    await deliver(await bookings(visit), 2);
    expect((await noticeRows(project, 'visit_time_not_told')).map((n) => n.payload_json)).toEqual([
      expect.objectContaining({ othersTold: 1 }),
    ]);
  });
});

describe('a message that waits on a number whose WhatsApp id was taken away', () => {
  it('is refused by the hourly sweep, and the office calls, once', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const setId = (id: string | null) =>
      asMigrator(
        (m) => m`update entity_channels set provider_ref = ${id} where id = ${channel.channelId}`,
      );
    await setId(null);
    try {
      await sweep();
      await sweep();
    } finally {
      await setId(channel.phoneNumberId);
    }
    expect(await cancellations(project)).toMatchObject([
      { status: 'refused', refusal: 'number_out_of_use' },
    ]);
    expect(await notTold(project)).toEqual([manager.id]);
  });
});

describe('told that nobody comes, and somebody does after all', () => {
  /** The farmer heard of a visit and that it is cancelled; his son wrote last. */
  async function heardNobodyComes() {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await sender().send((await cancellations(project))[0]?.id);
    return { c, project, first };
  }

  it('told to another person alone: the office calls, once', async () => {
    const { c, project, first } = await heardNobodyComes();
    const son = await relativeOf(c);
    const again = await visitOf(project, first.startsAt, 'proposed');
    await confirmVisit(again);
    const message = await tellAgain(project, again);
    expect(await timeNotTold(project)).toEqual([manager.id]);
    expect(await sender().send(message)).toMatchObject({ status: 'sent' });
    await deliver(await bookings(again), 2);
    await sweep();
    expect(await timeNotTold(project)).toEqual([manager.id]);
    expect((await messagesOf(project)).map((m) => [m.milestone, m.thread_id])).toEqual([
      ['visit_booked', c.threadId],
      ['visit_cancelled', c.threadId],
      ['visit_booked', son.threadId],
    ]);
  });

  it('told to the same person: nobody calls, unless that message does not arrive', async () => {
    const { project, first } = await heardNobodyComes();
    const again = await visitOf(project, first.startsAt, 'proposed');
    await confirmVisit(again);
    const message = await tellAgain(project, again);
    await deliver(await bookings(again));
    expect(await timeNotTold(project)).toEqual([]);
    await refused.send(message);
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('and whoever was called about it hears of its next change as well', async () => {
    const { c, project, first } = await heardNobodyComes();
    const son = await relativeOf(c);
    const again = await toldVisit(project, first.startsAt);
    const later = daysLater(first.startsAt, 1);
    await moveVisit(again, later);
    await deliver((await bookings(again)).slice(-1), 2);
    const said = (await messagesOf(project)).slice(3);
    expect(said.map((m) => m.template_params[1])).toEqual([
      visitTimeWords(later),
      visitTimeWords(later),
    ]);
    expect(said.map((m) => m.thread_id).sort()).toEqual([c.threadId, son.threadId].sort());
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });
});

describe('a time the office was asked to give, and that nobody comes at after that', () => {
  it('asks for a call again when the visit moves back to it', async () => {
    const project = await projectOf(await customer());
    const standing = await toldVisit(project, 4 * DAY_MS);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, standing.startsAt);
    await refused.send(await tellAgain(project, visit));
    expect(await timeNotTold(project)).toEqual([manager.id]);
    // Moved on, and while that message waits they hear that nobody comes at the time after all.
    await moveVisit(visit, daysLater(standing.startsAt, 1));
    await deliver((await bookings(visit)).slice(-1));
    await cancelByHand(standing);
    await deliver(await eventsOf([standing]));
    expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    await moveVisit(visit, standing.startsAt);
    await deliver((await bookings(visit)).slice(-1), 3);
    expect(await timeNotTold(project)).toEqual([manager.id, manager.id]);
  });
});

describe('a visit nobody was told of beside a cancellation that did not arrive', () => {
  it('is one person to the question, whom the message reaches', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const sent = await sender().send((await cancellations(project))[0]?.id);
    const other = await visitOf(project, first.startsAt);
    await notDelivered(c, sent);
    expect(await question(project, other)).toBe('queued');
    await cancelByHand(other);
    await deliver(await eventsOf([other]));
    expect(await sender().send((await cancellations(project)).at(-1)?.id)).toMatchObject({
      status: 'sent',
    });
    await sweep();
    expect(await notTold(project)).toEqual([]);
  });
});

describe('a relative who was erased since', () => {
  /** The customer and a relative were told of the visit; the relative's chat keeps no number. */
  async function relativeErased() {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await toldTo(project, visit, son.threadId);
    await asMigrator((m) => m`update whatsapp_threads set wa_id = null where id = ${son.threadId}`);
    return { c, project, visit };
  }

  it('is not counted among those to call', async () => {
    const { c, project, visit } = await relativeErased();
    await stops(c.threadId);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect((await noticeRows(project, 'visit_cancel_not_told')).map((n) => n.payload_json)).toEqual(
      [{ visitIds: [visit.id] }],
    );
  });

  it('nor counts as told of a visit nobody else heard of', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const son = await relativeOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await asMigrator((m) => m`update whatsapp_threads set wa_id = null where id = ${son.threadId}`);
    await deliver(await bookings(visit));
    const said = await messagesOf(project);
    expect(said.map((m) => m.thread_id)).toEqual([son.threadId, c.threadId]);
    await stops(c.threadId);
    await sender().send(said.at(-1)?.id);
    expect(await timeNotTold(project)).toEqual([manager.id]);
  });

  it('nor asks for a call when everybody else hears', async () => {
    const { c, project, visit } = await relativeErased();
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect((await cancellations(project)).map((m) => m.thread_id)).toEqual([c.threadId]);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('one word for two visits cancelled at one time', () => {
  it('that does not arrive asks for one call, about both', async () => {
    const project = await projectOf(await customer());
    const one = await toldVisit(project, 3 * DAY_MS);
    const other = await toldVisit(project, one.startsAt);
    for (const visit of [one, other]) {
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]));
    }
    const said = await cancellations(project);
    expect(said).toHaveLength(1);
    await refused.send(said[0]?.id);
    await sweep();
    await deliver(await eventsOf([one, other]));
    expect((await noticeRows(project, 'visit_cancel_not_told')).map((n) => n.payload_json)).toEqual(
      [{ visitIds: [one.id, other.id].sort() }],
    );
    expect(await cancellations(project)).toHaveLength(1);
  });

  it('nor for two visits of one time that nobody was told of', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const one = await visitOf(project, 3 * DAY_MS);
    const other = await visitOf(project, one.startsAt);
    await cancelByHand(one);
    await cancelByHand(other);
    await deliver(await eventsOf([one, other]), 2);
    expect((await noticeRows(project, 'visit_cancel_not_told')).map((n) => n.payload_json)).toEqual(
      [{ visitIds: [one.id, other.id].sort() }],
    );
  });

  it('nor when they are of two projects of the customer', async () => {
    const c = await customer();
    const [here, there] = [await projectOf(c), await projectOf(c)];
    const one = await toldVisit(here, 3 * DAY_MS);
    const other = await toldVisit(there, one.startsAt);
    await stops(c.threadId);
    await cancelByHand(one);
    await cancelByHand(other);
    const events = await eventsOf([one, other]);
    await Promise.all(events.map((event) => deliver([event])));
    await deliver(events);
    await sweep();
    const said = [
      ...(await noticeRows(here, 'visit_cancel_not_told')),
      ...(await noticeRows(there, 'visit_cancel_not_told')),
    ];
    expect(said.map((n) => n.payload_json)).toEqual([{ visitIds: [one.id, other.id].sort() }]);
  });

  it('but not about one that another person still hears of', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const one = await toldVisit(project, 3 * DAY_MS);
    const other = await toldVisit(project, one.startsAt);
    // The son knows the second visit by a later day.
    const son = await relativeOf(c);
    await moveVisit(other, daysLater(one.startsAt, 1));
    await toldTo(project, other, son.threadId);
    await cancelByHand(one);
    await cancelByHand(other);
    await deliver(await eventsOf([one]));
    await refused.send((await cancellations(project))[0]?.id);
    await deliver(await eventsOf([other]));
    expect((await cancellations(project)).map((m) => m.thread_id)).toContain(son.threadId);
  });
});

describe('more people than one were told', () => {
  it('and the notice of a message that fails later says so', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await toldTo(project, visit, son.threadId);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const theirs = (await cancellations(project)).find((m) => m.thread_id === c.threadId);
    await notDelivered(c, await sender().send(theirs?.id));
    expect((await noticeRows(project, 'visit_cancel_not_told')).map((n) => n.payload_json)).toEqual(
      [{ visitIds: [visit.id], othersTold: 1 }],
    );
  });
});
