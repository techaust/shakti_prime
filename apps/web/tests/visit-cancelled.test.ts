import { newId } from '@shakti/contracts';
import { asMigrator, createTestUser, onFormerNumber, principalFor } from '@shakti/db/testing';
import {
  cancelSlot,
  erasePrivacyRequest,
  executeQuery,
  holdProject,
  istDay,
  listPrivacyItems,
  logPrivacyRequest,
  memoryKeyValue,
  moveSlot,
  recordQuality,
  recordWhatsAppOptOut,
  remindVisits,
  sendWhatsAppMilestone,
  startPrivacyRequest,
  visitTimeWords,
} from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { EVENT_WORKERS } from '../src/workers/events/registry';
import { sweepWaitingMessages } from '../src/workers/messaging/sweep-waiting';
import {
  E,
  DAY_MS,
  exec,
  manager,
  owner,
  channel,
  approved,
  workers,
  run,
  template,
  mapTo,
  type Customer,
  customer,
  type Project,
  projectOf,
  type Visit,
  visitOf,
  cancelByHand,
  confirmVisit,
  moveVisit,
  endProject,
  cancelOrder,
  eventContext,
  eventsOf,
  deliver,
  messagesOf,
  cancellations,
  notTold,
  crewsTold,
  sender,
  relativeOf,
  writes,
  question,
  daysLater,
  bookings,
  toldTo,
  toldVisit,
  tellAgain,
  timeNotTold,
  notDelivered,
  stops,
  cancelledWords,
  prepareVisitMessages,
} from './support/visit-messages';
import { visitShown } from './support/visit-shown';

// A customer hears that their visit is cancelled (docs/runs/phase7/fu-visit-cancelled.md), on real
// Postgres: each event of a cancelled visit as the outbox wrote it, through the worker the registry
// names for it, then the messaging worker with a fake client; nothing reaches WhatsApp. Company 4
// is the suite's. Every name and number here is made up.
prepareVisitMessages();

describe('the customer hears of a cancelled visit once', () => {
  it('of one cancelled by hand, with its day, however often the event comes', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 3);

    const [message, ...more] = await cancellations(project);
    expect(more).toEqual([]);
    expect(message).toMatchObject({
      thread_id: c.threadId,
      template_params: [visitTimeWords(visit.startsAt)],
      status: 'queued',
    });
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
    expect(await notTold(project)).toEqual([]);

    const worker = sender();
    expect(await worker.send(message?.id)).toMatchObject({ status: 'sent' });
    expect(worker.sent).toHaveLength(1);
    expect(worker.sent[0]).toMatchObject({
      to: c.waId,
      bodyParameters: [visitTimeWords(visit.startsAt)],
    });
  });

  it('of every confirmed visit still to come of a project that ended, in one message', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const second = await visitOf(project, 5 * DAY_MS);
    const first = await visitOf(project, 2 * DAY_MS);
    const third = await visitOf(project, 9 * DAY_MS);
    const visits = [second, first, third];
    const proposed = await visitOf(project, 12 * DAY_MS, 'proposed');
    const past = await visitOf(project, -DAY_MS);
    await endProject(project);
    await deliver(await eventsOf([...visits, proposed, past]), 2);

    const days = [first, second, third].map((v) => visitTimeWords(v.startsAt));
    const told = await cancellations(project);
    expect(told.map((m) => m.template_params)).toEqual([
      [`${days[0] ?? ''}, ${days[1] ?? ''} and ${days[2] ?? ''}`],
    ]);
    expect(await crewsTold(project)).toEqual(visits.map((v) => v.engineerId).sort());
    expect(await notTold(project)).toEqual([]);
  });

  it('of a visit that went with its order, which the platform cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelOrder(project);
    await deliver(await eventsOf([visit]), 2);
    expect((await cancellations(project)).map((m) => m.template_params)).toEqual([
      [visitTimeWords(visit.startsAt)],
    ]);
  });

  it('also when the project was on hold as the visit was cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'Waiting for the roof',
    });
    // The hold itself cancels nothing and tells nobody.
    expect(await eventsOf([visit])).toEqual([]);
    expect(await messagesOf(project)).toEqual([]);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toHaveLength(1);
  });

  it('also when it was confirmed and cancelled before the booking message was made', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    await deliver(await eventsOf([visit]));
    expect((await messagesOf(project)).map((m) => m.milestone)).toEqual(['visit_cancelled']);
  });

  it('but not of a visit whose time had come: its crew alone is told', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, -2 * 3_600_000);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });

  it('nor of one whose time came before the event was delivered', async () => {
    const project = await projectOf(await customer());
    const [soon, later] = [await visitOf(project, 2 * DAY_MS), await visitOf(project, 6 * DAY_MS)];
    await endProject(project);
    const events = await eventsOf([soon, later]);
    const late = { ...eventContext(), now: new Date(Date.now() + 3 * DAY_MS) };
    for (const event of events) await EVENT_WORKERS[event.type]?.handle(event, late);
    expect((await cancellations(project)).map((m) => m.template_params)).toEqual([
      [visitTimeWords(later.startsAt)],
    ]);
  });
});

describe('when the customer cannot be told, a person is', () => {
  /** Each reason, and what makes it so for the customer and their visit. */
  const REASONS: readonly { name: string; make: () => Promise<Customer> }[] = [
    {
      name: 'the company chose no template',
      make: async () => {
        await mapTo('visit_cancelled', approved.cancelled, false);
        return customer();
      },
    },
    {
      name: 'its template is not approved',
      make: async () => {
        await mapTo('visit_cancelled', await template('fvc_waiting', ['Days'], false));
        return customer();
      },
    },
    { name: 'the customer has no chat', make: () => customer({ chat: false }) },
    { name: 'the customer never agreed', make: () => customer({ consent: false }) },
    {
      name: 'the customer sent STOP',
      make: async () => {
        const c = await customer();
        await run(workers(), recordWhatsAppOptOut, {
          entityId: E,
          threadId: c.threadId,
          at: new Date().toISOString(),
        });
        return c;
      },
    },
  ];

  it.each(REASONS)(
    'once, whoever cancelled: $name',
    async ({ make }) => {
      const byHand = await projectOf(await make());
      const visit = await visitOf(byHand, 3 * DAY_MS);
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]), 3);
      expect(await notTold(byHand)).toEqual([manager.id]);
      expect(await crewsTold(byHand)).toEqual([visit.engineerId]);
      expect(await messagesOf(byHand)).toEqual([]);

      // Two visits of one act are one notice; the platform's act goes to the project's people.
      const withOrder = await projectOf(await make());
      const visits = [await visitOf(withOrder, 3 * DAY_MS), await visitOf(withOrder, 5 * DAY_MS)];
      await cancelOrder(withOrder);
      await deliver(await eventsOf(visits), 2);
      expect(await notTold(withOrder)).toEqual([owner.id]);
      expect(await messagesOf(withOrder)).toEqual([]);
    },
    60_000,
  );

  it('and the notice holds nothing of the customer', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const rows = await asMigrator(
      (m) => m<{ payload: unknown }[]>`select payload_json as payload from notifications
        where type = 'visit_cancel_not_told' and subject_id = ${project.projectId}`,
    );
    expect(rows.map((r) => r.payload)).toEqual([{ visitIds: [visit.id] }]);
  });

  it('when a STOP comes between the queuing and the sending', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await run(workers(), recordWhatsAppOptOut, {
      entityId: E,
      threadId: c.threadId,
      at: new Date().toISOString(),
    });
    const [message] = await cancellations(project);
    const worker = sender();
    expect(await worker.send(message?.id)).toMatchObject({
      status: 'refused',
      refusal: 'opted_out',
    });
    expect(await worker.send(message?.id)).toMatchObject({ status: 'skipped' });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('when the message is held by the number’s rating, as only an offer is', async () => {
    await mapTo('visit_cancelled', await template('fvc_offer', ['Days'], true, 'marketing'));
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelOrder(project);
    await deliver(await eventsOf([visit]));
    const keyValue = memoryKeyValue();
    const [row] = await asMigrator(
      (m) =>
        m<
          { value: string }[]
        >`select number_e164 as value from entity_channels where id = ${channel.channelId}`,
    );
    await recordQuality(keyValue, row?.value ?? '', 'FLAGGED', undefined, new Date());
    const [message] = await cancellations(project);
    expect(await sender(keyValue).send(message?.id)).toMatchObject({ status: 'held' });
    expect(await notTold(project)).toEqual([owner.id]);
  });

  it('also after a stop between the held record and the notice, but not after a queued one', async () => {
    /** The first half of a delivery that stopped: the milestone alone. */
    const firstHalf = (project: Project, visit: Visit) =>
      run<{ outcome: string }>(workers(), sendWhatsAppMilestone, {
        entityId: E,
        milestone: 'visit_cancelled',
        subjectKind: 'project',
        subjectId: project.projectId,
        values: [visitTimeWords(visit.startsAt)],
        requestedBy: manager.id,
        slotId: visit.id,
        visitTimes: [visit.startsAt.toISOString()],
      });
    const queued = await projectOf(await customer());
    const queuedVisit = await visitOf(queued, 3 * DAY_MS);
    await cancelByHand(queuedVisit);
    expect(await firstHalf(queued, queuedVisit)).toMatchObject({ outcome: 'queued' });
    await deliver(await eventsOf([queuedVisit]));
    expect(await cancellations(queued)).toHaveLength(1);
    expect(await notTold(queued)).toEqual([]);

    await mapTo('visit_cancelled', await template('fvc_waiting_again', ['Days'], false));
    const held = await projectOf(await customer());
    const heldVisit = await visitOf(held, 3 * DAY_MS);
    await cancelByHand(heldVisit);
    expect(await firstHalf(held, heldVisit)).toMatchObject({ outcome: 'held' });
    await deliver(await eventsOf([heldVisit]), 2);
    expect(await notTold(held)).toEqual([manager.id]);
  });

  it('and the crew is told whatever became of the customer’s message', async () => {
    const broken = await template('fvc_broken', ['Days']);
    await mapTo('visit_cancelled', broken);
    // A template that takes other values than the milestone gives, which Settings refuses to map.
    await asMigrator(
      (m) =>
        m`update whatsapp_templates set params = '["One", "Two"]'::jsonb where id = ${broken.id}`,
    );
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await expect(deliver(await eventsOf([visit]))).rejects.toThrow();
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
  });
});

describe('a message that is no longer true is not sent', () => {
  it('a booking message still waiting when its visit is cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [booked, cancelled] = await messagesOf(project);
    const worker = sender();
    expect(await worker.send(booked?.id)).toMatchObject({
      status: 'refused',
      refusal: 'visit_changed',
    });
    expect(await worker.send(cancelled?.id)).toMatchObject({ status: 'sent' });
    expect(worker.sent.map((m) => m.bodyParameters)).toEqual([[visitTimeWords(visit.startsAt)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('a booking message for a time the visit has left: the new time alone goes', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    const startsAt = new Date(visit.startsAt.getTime() + DAY_MS);
    await run(manager, moveSlot, {
      entityId: E,
      slotId: visit.id,
      engineerId: visit.engineerId,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString(),
      overrideReason: 'The customer asked for it',
      seen: await visitShown(visit.id),
    });
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    const [first, second, ...more] = await messagesOf(project);
    expect(more).toEqual([]);
    const worker = sender();
    expect(await worker.send(first?.id)).toMatchObject({ refusal: 'visit_changed' });
    expect(await worker.send(second?.id)).toMatchObject({ status: 'sent' });
    // A move is no cancellation.
    expect(await eventsOf([visit])).toEqual([]);
  });

  it('a cancellation still waiting when somebody comes at that time after all', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await visitOf(project, visit.startsAt);
    const [cancelled] = await cancellations(project);
    const worker = sender();
    expect(await worker.send(cancelled?.id)).toMatchObject({ refusal: 'visit_changed' });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });

  it('but one booked again for another time leaves both messages true', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await visitOf(project, 5 * DAY_MS);
    const [cancelled] = await cancellations(project);
    expect(await sender().send(cancelled?.id)).toMatchObject({ status: 'sent' });
  });

  it('and none is made when the visit was booked again for the same time first', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await visitOf(project, visit.startsAt);
    await deliver(await eventsOf([visit]));
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('the day named is the one the customer was told', () => {
  it('when the visit was moved and cancelled before the move’s message was made', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await cancelByHand(visit);
    await deliver((await bookings(visit)).slice(-1));
    await deliver(await eventsOf([visit]), 2);
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(visit.startsAt)]]);
    const [message] = await cancellations(project);
    expect(await sender().send(message?.id)).toMatchObject({ status: 'sent' });
    expect(await notTold(project)).toEqual([]);
  });

  it('when the move’s message still waits, and it is then not sent', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const waiting = await tellAgain(project, visit);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await sender().send(waiting)).toMatchObject({ refusal: 'visit_changed' });
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(visit.startsAt)]]);
  });

  it.each(['refused', 'failed', 'held'] as const)('when the move’s message was %s', async (how) => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    if (how === 'held') {
      await mapTo('visit_booked', await template('fvc_paused', ['Engineer', 'Time'], false));
    }
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const moved = await tellAgain(project, visit);
    if (how === 'failed') {
      expect(await sender(undefined, { refuses: true }).send(moved)).toMatchObject({
        status: 'failed',
      });
    } else if (how === 'refused') {
      await asMigrator(
        (m) => m`update whatsapp_messages set status = 'refused', refusal = 'output_filter'
                    where id = ${moved ?? ''}`,
      );
    }
    // Of the last two the office was asked to give the new day by phone, so the customer may know it.
    const asked = how !== 'refused';
    expect(await timeNotTold(project)).toEqual(asked ? [manager.id] : []);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const days = [visit.startsAt, ...(asked ? [daysLater(visit.startsAt, 1)] : [])];
    expect(await cancelledWords(project)).toEqual([[days.map(visitTimeWords).join(' and ')]]);
  });

  it('and the new day once the move’s message was sent', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    expect(await sender().send(await tellAgain(project, visit))).toMatchObject({ status: 'sent' });
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(moved)]]);
  });

  it('while WhatsApp has the move’s message and has not answered, it waits for the answer', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    const message = await tellAgain(project, visit);
    const answered = await sender(undefined, {
      meanwhile: async () => {
        await cancelByHand(visit);
        await expect(deliver(await eventsOf([visit]))).rejects.toMatchObject({ code: 'conflict' });
        expect(await cancellations(project)).toEqual([]);
      },
    }).send(message);
    expect(answered).toMatchObject({ status: 'sent' });
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(moved)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('the evening’s reminder counts as told', async () => {
    const project = await projectOf(await customer());
    // Tomorrow at 10:30 in India, for which this evening's reminder goes.
    const tomorrow = new Date(`${istDay(daysLater(new Date(), 1))}T10:30:00+05:30`);
    const visit = await visitOf(project, tomorrow);
    await run(workers(), remindVisits, { entityId: E });
    const [reminder] = await messagesOf(project);
    expect(reminder?.milestone).toBe('visit_reminder');
    expect(await sender().send(reminder?.id)).toMatchObject({ status: 'sent' });
    await moveVisit(visit, daysLater(tomorrow, 2));
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(tomorrow)]]);
  });

  it('for each visit of a project that ended', async () => {
    const project = await projectOf(await customer());
    const moved = await toldVisit(project, 3 * DAY_MS);
    const kept = await toldVisit(project, 5 * DAY_MS);
    await moveVisit(moved, daysLater(moved.startsAt, 6));
    await endProject(project);
    await deliver(await eventsOf([moved, kept]), 2);
    expect(await cancelledWords(project)).toEqual([
      [`${visitTimeWords(moved.startsAt)} and ${visitTimeWords(kept.startsAt)}`],
    ]);
  });

  it('and nothing is said when somebody else comes at the time told', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await visitOf(project, visit.startsAt);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('nothing is sent once the time the customer was told has passed', () => {
  it('a cancellation that waited until then: not sent, and the office is told to call', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [message] = await cancellations(project);
    const worker = sender(undefined, { now: daysLater(visit.startsAt, 0) });
    expect(await worker.send(message?.id)).toMatchObject({
      status: 'refused',
      refusal: 'visit_time_passed',
    });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('nor one that names several, once the first has passed', async () => {
    const project = await projectOf(await customer());
    const first = await visitOf(project, 2 * DAY_MS);
    const second = await visitOf(project, 6 * DAY_MS);
    await endProject(project);
    await deliver(await eventsOf([first, second]));
    const [message] = await cancellations(project);
    const worker = sender(undefined, { now: daysLater(first.startsAt, 1) });
    expect(await worker.send(message?.id)).toMatchObject({ refusal: 'visit_time_passed' });
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('nor is one made when the event comes only then', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2, daysLater(visit.startsAt, 1));
    expect(await cancellations(project)).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
  });

  it('when only the first of several has passed, the rest is told and the office calls', async () => {
    const project = await projectOf(await customer());
    const [soon, later] = [await visitOf(project, 2 * DAY_MS), await visitOf(project, 6 * DAY_MS)];
    await endProject(project);
    await deliver(await eventsOf([soon, later]), 2, daysLater(soon.startsAt, 1));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(later.startsAt)]]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('when the visit had moved to a later day that the customer was never told', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 3));
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 1, daysLater(visit.startsAt, 1));
    expect(await cancellations(project)).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('but the customer still waiting for a later day hears, when the visit’s own time has come', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    // Moved to today, which the customer was never told, and today's time has come.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = now() - interval '2 hours',
                        ends_at = now() - interval '1 hour' where id = ${visit.id}`;
      }),
    );
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(visit.startsAt)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('an act already told is not told of again when its event comes once more, much later', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    const events = await eventsOf([visit]);
    await deliver(events);
    const [message] = await cancellations(project);
    expect(await sender().send(message?.id)).toMatchObject({ status: 'sent' });
    await deliver(events, 1, daysLater(visit.startsAt, 1));
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([]);
  });

  it('a late booking message or reminder is not sent either, and nobody is told', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const message = await tellAgain(project, visit);
    const worker = sender(undefined, { now: visit.startsAt });
    expect(await worker.send(message)).toMatchObject({
      status: 'refused',
      refusal: 'visit_time_passed',
    });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('a chat on a number the company no longer uses', () => {
  it('is no chat: the question says so, nothing is queued, and the office is told', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS);
    expect(await question(project)).toBe('queued');
    await onFormerNumber(c.threadId ?? '');
    expect(await question(project)).toBe('no_chat');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('nor does a booking or a reminder go to it, where nobody is told', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(
      project,
      new Date(`${istDay(daysLater(new Date(), 1))}T10:30:00+05:30`),
      'proposed',
    );
    await onFormerNumber(c.threadId ?? '');
    await confirmVisit(visit);
    await deliver(await bookings(visit));
    await run(workers(), remindVisits, { entityId: E });
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });

  it.each(['the worker', 'the hourly sweep'])(
    'out of use while the message waits: %s refuses it, and the office is told once',
    async (who) => {
      const c = await customer();
      const project = await projectOf(c);
      const visit = await visitOf(project, 3 * DAY_MS);
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]));
      const [message] = await cancellations(project);
      await onFormerNumber(c.threadId ?? '');
      const worker = sender();
      for (let i = 0; i < 2; i += 1) {
        if (who === 'the worker') await worker.send(message?.id);
        else await sweepWaitingMessages({ requestId: newId() });
      }
      expect(await cancellations(project)).toMatchObject([
        { status: 'refused', refusal: 'number_out_of_use' },
      ]);
      expect(worker.sent).toEqual([]);
      expect(await notTold(project)).toEqual([manager.id]);
    },
  );

  it('gives way to the customer’s chat on the number in use', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await onFormerNumber(c.threadId ?? '');
    const again = await writes(c.waId, 'Is this your new number?', daysLater(new Date(), -1));
    expect(again).not.toBe(c.threadId);
    expect(await question(project)).toBe('queued');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect((await cancellations(project)).map((m) => m.thread_id)).toEqual([again]);
  });
});

describe('WhatsApp does not take the message', () => {
  it('refused at once: the office is told to call', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [message] = await cancellations(project);
    const worker = sender(undefined, { refuses: true });
    expect(await worker.send(message?.id)).toMatchObject({ status: 'failed' });
    expect(await worker.send(message?.id)).toMatchObject({ status: 'skipped' });
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('reported later as not delivered: the same, once, and not for a booking message', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const report = async (messageId: string | undefined, meanwhile?: () => Promise<unknown>) => {
      const sent = await sender().send(messageId);
      await meanwhile?.();
      await notDelivered(c, sent);
    };
    await report(await tellAgain(project, visit));
    expect(await notTold(project)).toEqual([]);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [message] = await cancellations(project);
    await report(message?.id);
    expect((await cancellations(project)).map((m) => m.status)).toEqual(['failed']);
    expect(await notTold(project)).toEqual([manager.id]);

    // Nor when somebody comes at that time after all: there is nothing left to call off.
    const other = await visitOf(project, 5 * DAY_MS);
    await cancelByHand(other);
    await deliver(await eventsOf([other]));
    await report((await cancellations(project)).at(-1)?.id, () => visitOf(project, other.startsAt));
    expect(await notTold(project)).toEqual([manager.id]);
  });
});

describe('one time is told once', () => {
  it('two visits at the same time, both cancelled by hand: one message', async () => {
    const project = await projectOf(await customer());
    const one = await visitOf(project, 3 * DAY_MS);
    const other = await visitOf(project, one.startsAt);
    await cancelByHand(one);
    await cancelByHand(other);
    await deliver(await eventsOf([one, other]), 2);
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(one.startsAt)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('and named once when they end with their project', async () => {
    const project = await projectOf(await customer());
    const one = await visitOf(project, 3 * DAY_MS);
    const other = await visitOf(project, one.startsAt);
    await endProject(project);
    await deliver(await eventsOf([one, other]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(one.startsAt)]]);
  });

  it('booked again for its time and cancelled again while the first message waits: one', async () => {
    const project = await projectOf(await customer());
    const first = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const again = await visitOf(project, first.startsAt);
    await cancelByHand(again);
    await deliver(await eventsOf([again]));
    expect(await cancellations(project)).toHaveLength(1);
    const [message] = await cancellations(project);
    expect(await sender().send(message?.id)).toMatchObject({ status: 'sent' });
  });

  it('but told again once the customer had heard of the new booking', async () => {
    const project = await projectOf(await customer());
    const first = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    const again = await toldVisit(project, first.startsAt);
    await cancelByHand(again);
    await deliver(await eventsOf([again]));
    expect(await cancelledWords(project)).toEqual([
      [visitTimeWords(first.startsAt)],
      [visitTimeWords(first.startsAt)],
    ]);
  });

  it('and when the first message did not go, the second visit’s does', async () => {
    const project = await projectOf(await customer());
    const first = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await sender(undefined, { refuses: true }).send((await cancellations(project))[0]?.id);
    const again = await visitOf(project, first.startsAt);
    await cancelByHand(again);
    await deliver(await eventsOf([again]));
    expect((await cancellations(project)).map((m) => m.status)).toEqual(['failed', 'queued']);
  });
});

describe('the chat the booking went to', () => {
  it('gets the cancellation, though another person of the customer wrote since', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    const wrote = await relativeOf(c);
    expect(wrote.threadId).not.toBe(c.threadId);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect((await cancellations(project)).map((m) => m.thread_id)).toEqual([c.threadId]);

    // The question asks of the same chat: the father stops messages, and he is the one told.
    const second = await toldVisit(project, 9 * DAY_MS);
    await run(workers(), recordWhatsAppOptOut, {
      entityId: E,
      threadId: (await messagesOf(project)).at(-1)?.thread_id,
      at: new Date().toISOString(),
    });
    const answer = await question(project, second);
    await cancelByHand(second);
    await deliver(await eventsOf([second]));
    expect(answer).toBe('opted_out');
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([manager.id]);
  });
});

describe('who is told to call', () => {
  it('the project’s people, when whoever cancelled has left', async () => {
    const leaver = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(principalFor('project_manager', [E], { id: leaver.id }), cancelSlot, {
      entityId: E,
      slotId: visit.id,
      reason: 'The engineer is unwell',
      seen: await visitShown(visit.id),
    });
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${leaver.id}`);
    await deliver(await eventsOf([visit]), 2);
    expect(await notTold(project)).toEqual([owner.id]);
  });

  it('nobody, when the customer was erased since', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const waiting = await visitOf(project, 3 * DAY_MS);
    const visit = await visitOf(project, 5 * DAY_MS);
    await cancelByHand(waiting);
    await deliver(await eventsOf([waiting]));
    const asked = await run<{ id: string }>(exec, logPrivacyRequest, {
      entityId: E,
      kind: 'erasure',
      subject: { kind: 'contact', id: c.contactId },
      receivedOn: '2026-11-25',
      details: 'Asked by letter',
    });
    await run(exec, startPrivacyRequest, { entityId: E, requestId: asked.id });
    // The customer is theirs alone, so the erasure asks about nothing.
    const { version } = await executeQuery(exec, { entityIds: [E], requestId: newId() }, (ctx) =>
      listPrivacyItems(ctx, { entityId: E, requestId: asked.id }),
    );
    await run(exec, erasePrivacyRequest, {
      entityId: E,
      requestId: asked.id,
      confirm: true,
      seen: { version, choices: [] },
    });
    const [message] = await cancellations(project);
    expect(await sender().send(message?.id)).not.toMatchObject({ status: 'sent' });
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('silence only while the customer’s last word is true', () => {
  /** A visit whose cancellation reached the customer. */
  async function calledOff(project: Project): Promise<Visit> {
    const visit = await toldVisit(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await sender().send((await cancellations(project)).at(-1)?.id)).toMatchObject({
      status: 'sent',
    });
    return visit;
  }

  /** What becomes of the new booking's own message, so the office gives the time by phone. */
  const UNTOLD: readonly { name: string; make: (p: Project, v: Visit) => Promise<void> }[] = [
    { name: 'was not made yet', make: () => Promise.resolve() },
    {
      name: 'has no template chosen',
      make: async (project, visit) => {
        await mapTo('visit_booked', approved.booked, false);
        await tellAgain(project, visit);
      },
    },
    {
      name: 'failed',
      make: async (project, visit) => {
        const message = await tellAgain(project, visit);
        await sender(undefined, { refuses: true }).send(message);
      },
    },
  ];

  it.each(UNTOLD)(
    'booked again for its time, whose message $name: told again',
    async ({ make }) => {
      const project = await projectOf(await customer());
      const first = await calledOff(project);
      const again = await visitOf(project, first.startsAt, 'proposed');
      await confirmVisit(again);
      await make(project, again);
      expect(await question(project, again)).toBe('queued');
      await cancelByHand(again);
      await deliver(await eventsOf([again]), 2);
      expect(await cancelledWords(project)).toEqual([
        [visitTimeWords(first.startsAt)],
        [visitTimeWords(first.startsAt)],
      ]);
      expect(await sender().send((await cancellations(project)).at(-1)?.id)).toMatchObject({
        status: 'sent',
      });
    },
  );

  it('also when the second visit was proposed before the first message went', async () => {
    const project = await projectOf(await customer());
    const first = await visitOf(project, 3 * DAY_MS);
    const again = await visitOf(project, first.startsAt, 'proposed');
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    await sender().send((await cancellations(project))[0]?.id);
    await confirmVisit(again);
    await cancelByHand(again);
    await deliver(await eventsOf([again]));
    expect(await cancellations(project)).toHaveLength(2);
  });

  it('but two visits of one time cancelled before the message went are one message', async () => {
    const project = await projectOf(await customer());
    const one = await visitOf(project, 3 * DAY_MS);
    const other = await visitOf(project, one.startsAt);
    await cancelByHand(one);
    await cancelByHand(other);
    await deliver(await eventsOf([one]));
    await sender().send((await cancellations(project))[0]?.id);
    await deliver(await eventsOf([other]));
    expect(await cancellations(project)).toHaveLength(1);
    expect(await notTold(project)).toEqual([]);
  });

  it('the first message, about to be refused for the new booking, goes when that is cancelled too', async () => {
    const project = await projectOf(await customer());
    const first = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(first);
    await deliver(await eventsOf([first]));
    const [message] = await cancellations(project);
    const again = await visitOf(project, first.startsAt);
    // The worker read that somebody comes; the new visit is cancelled, and its event finds the
    // first message still waiting, before the refusal is recorded.
    const worker = sender(undefined, {
      checked: async () => {
        await cancelByHand(again);
        await deliver(await eventsOf([again]));
      },
    });
    const answer = await worker.send(message?.id).catch((error: unknown) => error);
    if (answer instanceof Error) {
      expect(await worker.send(message?.id)).toMatchObject({ status: 'sent' });
    }
    expect(worker.sent.map((m) => m.bodyParameters)).toEqual([[visitTimeWords(first.startsAt)]]);
    expect((await cancellations(project)).map((m) => m.status)).toEqual(['sent']);
    expect(await notTold(project)).toEqual([]);
  });
});

describe('a customer whose messages went to two chats', () => {
  /** The booking told to the farmer; the move, for a day later, to the son. */
  async function toldInTwo(project: Project, c: Customer, inDays = 3) {
    const visit = await toldVisit(project, inDays * DAY_MS);
    const son = await relativeOf(c);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    await toldTo(project, visit, son.threadId);
    return { visit, son, moved };
  }
  const byChat = async (project: Project) =>
    new Map((await cancellations(project)).map((m) => [m.thread_id, m.template_params[0]]));

  it('is told in each, of the day given there, once however often the event comes', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, son, moved } = await toldInTwo(project, c);
    expect(await question(project, visit)).toBe('queued');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 3);
    expect(await cancellations(project)).toHaveLength(2);
    expect(await byChat(project)).toEqual(
      new Map([
        [c.threadId, visitTimeWords(visit.startsAt)],
        [son.threadId, visitTimeWords(moved)],
      ]),
    );
    const worker = sender();
    for (const message of await cancellations(project)) {
      expect(await worker.send(message.id)).toMatchObject({ status: 'sent' });
    }
    expect(worker.sent.map((m) => m.to).sort()).toEqual([c.waId, son.waId].sort());
    // Once more when all of it was sent, and nobody hears it twice.
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toHaveLength(2);
    expect(await notTold(project)).toEqual([]);
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
  });

  it('once each with the event at several workers at one moment', async () => {
    for (let round = 0; round < 6; round += 1) {
      const c = await customer();
      const project = await projectOf(c);
      const { visit } = await toldInTwo(project, c);
      await cancelByHand(visit);
      const events = await eventsOf([visit]);
      await Promise.allSettled(Array.from({ length: 4 }, () => deliver(events)));
      await deliver(events);
      const told = await cancellations(project);
      expect(told).toHaveLength(2);
      const worker = sender();
      await Promise.all(
        told.flatMap((m) => [worker.send(m.id), worker.send(m.id), worker.send(m.id)]),
      );
      expect(worker.sent).toHaveLength(2);
      expect(new Set(worker.sent.map((m) => m.to)).size).toBe(2);
    }
  }, 90_000);

  it('hears in each only of the visits told there, when the project ends', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const farmers = await toldVisit(project, 3 * DAY_MS);
    const son = await relativeOf(c);
    const sons = await toldVisit(project, 5 * DAY_MS);
    // Told to nobody on WhatsApp: named with the last one spoken of.
    const untold = await visitOf(project, 8 * DAY_MS);
    await endProject(project);
    await deliver(await eventsOf([farmers, sons, untold]), 2);
    expect(await byChat(project)).toEqual(
      new Map([
        [c.threadId, visitTimeWords(farmers.startsAt)],
        [son.threadId, `${visitTimeWords(sons.startsAt)} and ${visitTimeWords(untold.startsAt)}`],
      ]),
    );
    expect(await cancellations(project)).toHaveLength(2);
    expect(await notTold(project)).toEqual([]);
  });

  it('when one of them stopped messages, the other is told and the office calls', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, son, moved } = await toldInTwo(project, c);
    await run(workers(), recordWhatsAppOptOut, {
      entityId: E,
      threadId: c.threadId,
      at: new Date().toISOString(),
    });
    expect(await question(project, visit)).toBe('queued_in_part');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await cancellations(project)).toHaveLength(1);
    expect(await byChat(project)).toEqual(new Map([[son.threadId, visitTimeWords(moved)]]));
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('when one is on a number out of use, the other is not told twice in its place', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, son, moved } = await toldInTwo(project, c);
    await onFormerNumber(c.threadId ?? '');
    expect(await question(project, visit)).toBe('queued_in_part');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await cancellations(project)).toHaveLength(1);
    expect(await byChat(project)).toEqual(new Map([[son.threadId, visitTimeWords(moved)]]));
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('two chats of one phone, the company’s number having changed, are told once', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    await onFormerNumber(c.threadId ?? '');
    const now = await writes(c.waId, 'Is this your new number?');
    // Somebody else of the customer wrote last, and was told nothing.
    await relativeOf(c);
    const moved = daysLater(visit.startsAt, 1);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect(await byChat(project)).toEqual(new Map([[now, visitTimeWords(visit.startsAt)]]));

    // And once when both chats of the phone were told of one visit.
    const second = await projectOf(c);
    const both = await visitOf(second, visit.startsAt, 'proposed');
    await confirmVisit(both);
    const booked = await tellAgain(second, both);
    await sender().send(booked);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update whatsapp_messages set thread_id = ${c.threadId} where id = ${booked ?? ''}`;
        await tx`update whatsapp_milestone_sends set thread_id = ${c.threadId}
                  where message_id = ${booked ?? ''}`;
      }),
    );
    await writes(c.waId, 'And tomorrow?');
    await moveVisit(both, moved);
    expect(await sender().send(await tellAgain(second, both))).toMatchObject({ status: 'sent' });
    await cancelByHand(both);
    await deliver(await eventsOf([both]), 2);
    expect(await byChat(second)).toEqual(new Map([[now, visitTimeWords(moved)]]));
    expect(await cancellations(second)).toHaveLength(1);
    expect(await notTold(second)).toEqual([]);
  });

  it('a chat that is another customer’s since gets nothing', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, son } = await toldInTwo(project, c);
    const stranger = await customer({ chat: false });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update whatsapp_threads set account_id = ${stranger.accountId},
                        contact_phone_id = null, opportunity_id = null where id = ${son.threadId}`;
      }),
    );
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 2);
    expect((await cancellations(project)).map((m) => m.thread_id)).toEqual([c.threadId]);
  });
});

describe('the last look before a cancellation goes', () => {
  /** A visit told for its day, moved and told again; the second message's send answer. */
  async function movedAndTold(project: Project) {
    const visit = await toldVisit(project, 3 * DAY_MS);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    const sent = await sender().send(await tellAgain(project, visit));
    expect(sent).toMatchObject({ status: 'sent' });
    return { visit, sent };
  }

  it('refuses a day that is no longer the one last told, and the office calls', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, sent } = await movedAndTold(project);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancelledWords(project)).toEqual([[visitTimeWords(daysLater(visit.startsAt, 1))]]);
    await notDelivered(c, sent);
    const [message] = await cancellations(project);
    const worker = sender();
    expect(await worker.send(message?.id)).toMatchObject({
      status: 'refused',
      refusal: 'visit_changed',
    });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('and when that is reported only after it went, the office calls, once', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const { visit, sent } = await movedAndTold(project);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await sender().send((await cancellations(project))[0]?.id)).toMatchObject({
      status: 'sent',
    });
    expect(await notTold(project)).toEqual([]);
    await notDelivered(c, sent);
    expect(await notTold(project)).toHaveLength(1);
  });

  it('but not when the day told last was named all the same', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await toldVisit(project, 3 * DAY_MS);
    // The same day told again, to another engineer's name, and not delivered.
    const other = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'Cancelled Visit Second Engineer',
    });
    await moveVisit({ ...visit, engineerId: other.id }, visit.startsAt);
    const sent = await sender().send(await tellAgain(project, visit));
    expect(sent).toMatchObject({ status: 'sent' });
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await sender().send((await cancellations(project))[0]?.id);
    await notDelivered(c, sent);
    expect(await notTold(project)).toEqual([]);
  });

  it('a move’s message checked before the cancel is not taken after it', async () => {
    for (let round = 0; round < 5; round += 1) {
      const project = await projectOf(await customer());
      const visit = await toldVisit(project, 3 * DAY_MS);
      await moveVisit(visit, daysLater(visit.startsAt, 1));
      const waiting = await tellAgain(project, visit);
      const worker = sender(undefined, {
        checked: async () => {
          await cancelByHand(visit);
          await deliver(await eventsOf([visit]));
        },
      });
      expect(await worker.send(waiting)).toMatchObject({ refusal: 'visit_changed' });
      for (const message of await cancellations(project)) await worker.send(message.id);
      expect(worker.sent.map((m) => m.bodyParameters)).toEqual([[visitTimeWords(visit.startsAt)]]);
    }
  }, 60_000);

  it('a move’s message and the cancel at one moment: the last word is always that nobody comes', async () => {
    for (let round = 0; round < 12; round += 1) {
      const project = await projectOf(await customer());
      const visit = await toldVisit(project, 3 * DAY_MS);
      await moveVisit(visit, daysLater(visit.startsAt, 1));
      const waiting = await tellAgain(project, visit);
      const worker = sender();
      await Promise.all([worker.send(waiting), cancelByHand(visit)]);
      // The event comes again while WhatsApp has the move's message and has not answered.
      const events = await eventsOf([visit]);
      await deliver(events).catch(() => deliver(events));
      for (const message of await cancellations(project)) await worker.send(message.id);
      const said = worker.sent.map((m) => m.bodyParameters);
      const own = visitTimeWords(visit.startsAt);
      const moved = visitTimeWords(daysLater(visit.startsAt, 1));
      // Either the move went and its day is called off, or it did not and the first day is.
      expect(said.at(-1)).toEqual([said.length === 2 ? moved : own]);
      expect(await cancellations(project)).toHaveLength(1);
      expect(await notTold(project)).toEqual([]);
    }
  }, 120_000);
});

describe('another visit at the same time', () => {
  it('is known to the question, and nothing is sent nor anybody told to call', async () => {
    const project = await projectOf(await customer());
    const engineers = await toldVisit(project, 3 * DAY_MS);
    const crews = await visitOf(project, engineers.startsAt);
    expect(await question(project, engineers)).toBe('time_taken');
    // The end of the project cancels both, so nobody comes.
    expect(await question(project)).toBe('queued');
    await cancelByHand(engineers);
    await deliver(await eventsOf([engineers]), 2);
    expect(await cancellations(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
    expect(await question(project, crews)).toBe('queued');
  });

  it('also when the company has no template, where nobody has to call either', async () => {
    await mapTo('visit_cancelled', approved.cancelled, false);
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await visitOf(project, visit.startsAt);
    expect(await question(project, visit)).toBe('time_taken');
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await notTold(project)).toEqual([]);
  });

  it('counts at the time the customer was told, not at one they never heard of', async () => {
    const project = await projectOf(await customer());
    const visit = await toldVisit(project, 3 * DAY_MS);
    const moved = daysLater(visit.startsAt, 1);
    await moveVisit(visit, moved);
    await visitOf(project, moved);
    expect(await question(project, visit)).toBe('queued');
    await visitOf(project, visit.startsAt);
    expect(await question(project, visit)).toBe('time_taken');
  });
});

// The visits' fix round (docs/runs/phase7/vs-visits.md, M4): a booking or a move that WhatsApp
// cannot tell asks somebody to call, as a cancellation does.
describe('a visit booked or moved that the customer is not told of', () => {
  it('asks whoever booked it to call, once for each time it is given', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    expect(await timeNotTold(project)).toEqual([]);
    await deliver(await bookings(visit), 3);
    expect(await messagesOf(project)).toEqual([]);
    expect(await timeNotTold(project)).toEqual([manager.id]);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    // The first booking again tells nothing of the time the visit left; the move's own event does.
    await deliver(await bookings(visit), 2);
    expect(await timeNotTold(project)).toEqual([manager.id, manager.id]);
    expect(await notTold(project)).toEqual([]);
  });

  it.each([
    { of: 'who has not agreed to messages', options: { consent: false }, template: true },
    { of: 'where no template is chosen', options: {}, template: false },
  ])('nor one $of; one who is told raises nothing', async ({ options, template: mapped }) => {
    if (!mapped)
      await asMigrator(
        (m) => m`delete from whatsapp_milestones
      where milestone = 'visit_booked' and entity_id = ${E}`,
      );
    const project = await projectOf(await customer(options));
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await bookings(visit));
    expect(await timeNotTold(project)).toEqual([manager.id]);
    if (!mapped) await mapTo('visit_booked', approved.booked);
    const told = await projectOf(await customer());
    await toldVisit(told, 4 * DAY_MS);
    expect(await timeNotTold(told)).toEqual([]);
  });

  // The visits' last check (docs/runs/phase7/vs-visits.md, N3).
  it('asks again when it is moved and moved back, however often each event comes', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await bookings(visit), 2);
    await moveVisit(visit, daysLater(visit.startsAt, 1));
    await deliver(await bookings(visit), 2);
    await moveVisit(visit, visit.startsAt);
    await deliver(await bookings(visit), 3);
    expect(await timeNotTold(project)).toEqual([manager.id, manager.id, manager.id]);
  });

  it.each(['refused', 'failed'] as const)(
    'asks once when the first message is %s after the page said that they are told',
    async (how) => {
      const c = await customer();
      const project = await projectOf(c);
      const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
      await confirmVisit(visit);
      const message = await tellAgain(project, visit);
      expect(await timeNotTold(project)).toEqual([]);
      if (how === 'refused') await stops(c.threadId);
      await sender(undefined, { refuses: how === 'failed' }).send(message);
      await deliver(await bookings(visit), 2);
      expect(await timeNotTold(project)).toEqual([manager.id]);
    },
  );

  it('asks nobody about a visit cancelled before its booking was handled: the cancellation does', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    const booked = await bookings(visit);
    await cancelByHand(visit);
    await deliver(booked);
    expect(await timeNotTold(project)).toEqual([]);
  });
});
