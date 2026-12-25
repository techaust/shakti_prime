import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestVoicePrincipal,
  principalFor,
  sweepPrincipals,
  testTag,
  withoutContext,
  testPhone,
  whatsappChannel,
} from '../../src/testing/index';

// G4's Phase 4 alerts (docs/runs/phase4/g4-phase4-exit.md point 3): `app.field_alert_counts()` is
// the hourly jobs check's read of the phones' sync, the field photos that did not arrive and what
// the daily reminders run left unsent, which only the workers principal may call (ADR 0020) and
// which answers ids, codes, counts and ages only, never a row.

afterAll(async () => {
  await closeDb();
});

// Companies 1 and 3 are archived here (rolled back), which the last Executive's only one may not be.
beforeAll(async () => {
  await createTestExecutive([2]);
});

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

class Undo<T> extends Error {
  constructor(readonly answer: T) {
    super('undo');
  }
}

interface Counts {
  phones: {
    id: string;
    failures: number;
    failingSeconds: number | null;
    syncedSecondsAgo: number | null;
    photosWaiting: number | null;
    oldestPhotoMinutes: number | null;
    commandsWaiting: number | null;
  }[];
  uploads: {
    entityId: number;
    code: string;
    stuck: number;
    abandoned: number;
    oldestHours: number;
  }[];
  reminders: { entityId: number; code: string; visits: number; cmc: number }[];
}

const call = sql`select app.field_alert_counts(null, 30) as counts`;
const workers = () => principalFor('system:workers', [], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

describe('app.field_alert_counts() (G4 alerts)', () => {
  it('only the request roles may call it', async () => {
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('app_user', 'app.field_alert_counts(timestamptz, integer)', 'execute') as app,
             has_function_privilege('app_reader', 'app.field_alert_counts(timestamptz, integer)', 'execute') as reader,
             has_function_privilege('auth_service', 'app.field_alert_counts(timestamptz, integer)', 'execute') as auth,
             has_function_privilege('outbox_publisher', 'app.field_alert_counts(timestamptz, integer)', 'execute') as outbox,
             has_function_privilege('webhook_receiver', 'app.field_alert_counts(timestamptz, integer)', 'execute') as receiver,
             has_function_privilege('readonly_reporter', 'app.field_alert_counts(timestamptz, integer)', 'execute') as reporter,
             has_function_privilege('public', 'app.field_alert_counts(timestamptz, integer)', 'execute') as pub
    `);
    expect(grants).toEqual({
      app: true,
      reader: true,
      auth: false,
      outbox: false,
      receiver: false,
      reporter: false,
      pub: false,
    });
  });

  it('refuses every person, agent, voice session and call with no context; the workers principal alone reads', async () => {
    const callers = [
      ...sweepPrincipals(1).filter((p) => p.label !== 'system:workers'),
      { label: 'voice executive', principal: await createTestVoicePrincipal('executive') },
      // The workers principal acting in a company, as the reminders run does: still the jobs
      // check's permission alone opens it.
      { label: 'executive of every company', principal: principalFor('executive') },
    ];
    for (const { label, principal } of callers) {
      expect(await failure(asPrincipal(principal, ({ tx }) => tx.execute(call))), label).toMatch(
        /platform\.jobs\.check:all is required/,
      );
    }
    expect(await failure(withoutContext(call))).toMatch(/platform\.jobs\.check:all is required/);
    const counts = await asPrincipal(workers(), async ({ tx }) => {
      const rows = (await tx.execute(call)) as unknown as { counts: Counts }[];
      return rows[0]?.counts;
    });
    expect(Object.keys(counts ?? {}).sort()).toEqual(['phones', 'reminders', 'uploads']);
    // No run given: the reminders are not read.
    expect(counts?.reminders).toEqual([]);
  });

  it('counts the phones, the photos and the reminders left unsent, ids and counts only', async () => {
    const secretName = `Never Shown ${testTag(6)}`;
    const secretFile = `never-shown-${testTag(6)}.jpg`;
    const waNumber = `91${String(9_000_000_000 + Math.floor(Math.random() * 999_999_999))}`;
    const person = newId();
    const failing = newId();
    const revoked = newId();
    const holding = newId();
    const idle = newId();
    const channels = new Map<number, string>();
    for (const entity of [1, 2, 3, 4]) {
      channels.set(entity, (await whatsappChannel(entity)).channelId);
    }
    const read = await asMigrator(async (m) => {
      try {
        await m.begin(async (tx) => {
          // Rows with only what the counts read: the keys to rows elsewhere are not checked.
          await tx`set local session_replication_role = replica`;
          const device = async (
            id: string,
            values: {
              failures: number;
              failingSince: string | null;
              synced: string;
              photos: number | null;
              oldest: string | null;
              commands: number | null;
              revoked: boolean;
            },
          ) => {
            await tx`
              insert into mobile_devices (id, user_id, device_id, name, app_version,
                                          refresh_token_hash, refresh_family_id,
                                          refresh_expires_at, signed_in_at, sync_failures,
                                          sync_failing_since, last_synced_at, photos_waiting,
                                          oldest_photo_at, commands_waiting, status_reported_at,
                                          revoked_at, revoked_reason)
              values (${id}, ${person}, ${newId()}, ${secretName.slice(0, 40)}, '1.0.0',
                      ${createHashHex(id)}, ${newId()}, now() + interval '30 days',
                      now() - interval '3 days', ${values.failures},
                      now() - ${values.failingSince}::interval,
                      now() - ${values.synced}::interval, ${values.photos},
                      now() - ${values.oldest}::interval, ${values.commands},
                      case when ${values.photos}::int is null then null else now() end,
                      case when ${values.revoked} then now() end,
                      case when ${values.revoked} then 'signed_out' end)`;
          };
          await device(failing, {
            failures: 6,
            failingSince: '40 minutes',
            synced: '2 hours',
            photos: null,
            oldest: null,
            commands: null,
            revoked: false,
          });
          await device(revoked, {
            failures: 9,
            failingSince: '3 hours',
            synced: '4 hours',
            photos: null,
            oldest: null,
            commands: null,
            revoked: true,
          });
          await device(holding, {
            failures: 0,
            failingSince: null,
            synced: '10 minutes',
            photos: 2,
            oldest: '26 hours',
            commands: 3,
            revoked: false,
          });
          await device(idle, {
            failures: 0,
            failingSince: null,
            synced: '1 minute',
            photos: 0,
            oldest: null,
            commands: 0,
            revoked: false,
          });
          // Company 2's field photos: one in its checks for 25 hours and one abandoned 2 hours ago
          // count; one young, one refused by its checks, one ready and an office job photo do not.
          const file = (
            purpose: string,
            status: string,
            begun: string,
            reason: string | null,
            changed: string,
          ) => tx`
            insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                               sha256, status, scan_result, created_by, created_at, updated_at)
            values (${newId()}, 2, ${purpose}, 'memory', ${`g4/${newId()}`}, ${secretFile},
                    'image/jpeg', 100, ${createHashHex(newId())}, ${status},
                    ${reason === null ? null : tx.json({ rejectReason: reason })},
                    ${SYSTEM_WORKERS_PRINCIPAL_ID}, now() - ${begun}::interval,
                    now() - ${changed}::interval)`;
          await file('survey_photo', 'scanning', '25 hours', null, '25 hours');
          await file('expense_receipt', 'rejected', '3 hours', 'file_upload_abandoned', '2 hours');
          await file('qc_photo', 'pending', '1 hour', null, '1 hour');
          await file('signature', 'rejected', '30 hours', 'file_infected', '1 hour');
          await file('arrival_photo', 'ready', '40 hours', null, '40 hours');
          await file('job_photo', 'scanning', '30 hours', null, '30 hours');
          await file(
            'expense_receipt',
            'rejected',
            '50 hours',
            'file_upload_abandoned',
            '30 hours',
          );

          // The reminders run finished an hour ago. Company 3 has its `visit_reminder` milestone
          // mapped and on; of its visits the day after the run's day two count. Set aside, as the
          // run sends nothing for them (`app.whatsapp_queue_milestone()`'s order): a customer with
          // no chat, an opted-out chat, a chat whose number has no live consent. Not counted
          // either: one held, one changed after the run, a cancelled one and one of a project on
          // hold. A reachable customer's visit of company 1 (archived), company 2 (its milestone
          // switched off) and company 4 (no milestone mapped) is not counted.
          const project = async (entity: number, state: string, account: string) => {
            const id = newId();
            await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id,
                                           account_id, segment, scheme, flow, state, hold_reason,
                                           owner_id, created_by)
                     values (${id}, ${entity}, ${`G4/${testTag(8)}`}, '2098-99', ${newId()},
                             ${account}, 'residential_rooftop', 'none', 'standard', ${state},
                             ${state === 'on_hold' ? 'g4' : null}, ${person}, ${person})`;
            return id;
          };
          // A customer's chat in a company, its number with a WhatsApp consent (live or none).
          const chat = async (
            entity: number,
            account: string,
            number: string,
            options: { optedOut?: boolean; consent?: boolean } = {},
          ) => {
            const contact = newId();
            await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                                   opted_out_at, created_by)
                     values (${newId()}, ${entity}, ${channels.get(entity) ?? ''}, ${number}, ${account},
                             ${options.optedOut === true ? new Date(Date.now() - 5 * 86_400_000) : null},
                             ${person})`;
            await tx`insert into account_contacts (account_id, contact_id, role, created_by)
                     values (${account}, ${contact}, 'owner', ${person})`;
            await tx`insert into contact_phones (id, contact_id, e164, is_whatsapp, created_by)
                     values (${newId()}, ${contact}, ${`+${number}`}, true, ${person})`;
            if (options.consent !== false) {
              await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                             given_at, created_by)
                       values (${newId()}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'g4',
                               now() - interval '30 days', ${person})`;
            }
          };
          const milestone = (entity: number, active: boolean) => tx`
            insert into whatsapp_milestones (id, entity_id, milestone, template_id, is_active,
                                             created_by)
            values (${newId()}, ${entity}, 'visit_reminder', ${newId()}, ${active}, ${person})
            on conflict on constraint whatsapp_milestones_entity_milestone_unique
            do update set is_active = excluded.is_active`;
          await milestone(3, true);
          await milestone(2, false);
          await tx`delete from whatsapp_milestones where entity_id in (1, 4)
                     and milestone = 'visit_reminder'`;
          await milestone(1, true);
          await tx`update entities set archived_at = now() - interval '1 day' where id = 1`;
          const number = () =>
            `91${String(9_000_000_000 + Math.floor(Math.random() * 999_999_999))}`;
          const accountA = newId();
          const accountNoChat = newId();
          const accountOptedOut = newId();
          const accountNoConsent = newId();
          await chat(3, accountA, number());
          await chat(3, accountOptedOut, waNumber, { optedOut: true });
          await chat(3, accountNoConsent, number(), { consent: false });
          const live = await project(3, 'active', accountA);
          const noChatProject = await project(3, 'active', accountNoChat);
          const optedOutProject = await project(3, 'active', accountOptedOut);
          const noConsentProject = await project(3, 'active', accountNoConsent);
          const onHold = await project(3, 'on_hold', accountA);
          const elsewhere = new Map<number, string>();
          for (const entity of [1, 2, 4]) {
            const account = newId();
            await chat(entity, account, number());
            elsewhere.set(entity, await project(entity, 'active', account));
          }
          const tomorrowAt = await tx<{ at: Date; run: Date }[]>`
            select (((now() - interval '1 hour') at time zone 'Asia/Kolkata')::date + 1)::timestamp
                     at time zone 'Asia/Kolkata' + interval '10 hours' as at,
                   now() - interval '1 hour' as run`;
          const at = tomorrowAt[0]?.at ?? new Date();
          const run = tomorrowAt[0]?.run ?? new Date();
          const slot = async (
            projectId: string,
            state: string,
            changedAfterRun: boolean,
            entity = 3,
          ) => {
            const id = newId();
            await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id,
                                                 engineer_id, starts_at, ends_at, state,
                                                 proposed_by, confirmed_at, confirmed_by,
                                                 cancel_reason, created_by, updated_at)
                     values (${id}, ${entity}, ${projectId}, ${newId()}, ${person}, ${at},
                             ${new Date(at.getTime() + 2 * 3_600_000)}, ${state}, ${person},
                             ${state === 'cancelled' ? null : new Date(run.getTime() - 86_400_000)},
                             ${state === 'cancelled' ? null : person},
                             ${state === 'cancelled' ? 'g4' : null}, ${person},
                             ${new Date(run.getTime() + (changedAfterRun ? 600_000 : -600_000))})`;
            return id;
          };
          await slot(live, 'confirmed', false); // counted
          await slot(live, 'confirmed', false); // counted
          const held = await slot(live, 'confirmed', false);
          await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind,
                                                         subject_id, occasion, outcome, created_by)
                   select ${newId()}, 3, 'visit_reminder', 'project', ${live},
                          app.visit_milestone_occasion('visit_reminder', s.id, s.starts_at), 'held',
                          ${SYSTEM_WORKERS_PRINCIPAL_ID}
                     from schedule_slots s where s.id = ${held}`;
          await slot(noChatProject, 'confirmed', false);
          await slot(optedOutProject, 'confirmed', false);
          await slot(noConsentProject, 'confirmed', false);
          await slot(live, 'confirmed', true); // changed after the run
          await slot(live, 'cancelled', false);
          await slot(onHold, 'confirmed', false);
          for (const [entity, projectId] of elsewhere) {
            await slot(projectId, 'confirmed', false, entity);
          }
          // Company 4's CMC terms: a first year due in ten days (inside the 30 days' notice) not
          // reminded counts; one reminded of it, one renewed after the run and an expired one do
          // not.
          const term = (
            reminded: number,
            state: string,
            changedAfterRun: boolean,
            entity = 4,
          ) => tx`
            insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years,
                                      state, reminded_year, created_by, created_at, updated_at)
            values (${newId()}, ${entity}, ${newId()},
                    ((${run} at time zone 'Asia/Kolkata')::date - interval '1 year' + interval '10 days')::date,
                    ((${run} at time zone 'Asia/Kolkata')::date + interval '4 years' + interval '9 days')::date,
                    5, ${state}, ${reminded}, ${person}, ${new Date(run.getTime() - 86_400_000)},
                    ${new Date(run.getTime() + (changedAfterRun ? 600_000 : -600_000))})`;
          await term(0, 'active', false); // counted
          await term(0, 'active', false, 1); // company 1 is archived: the run skips it
          await term(1, 'active', false);
          await term(0, 'active', true);
          await term(0, 'expired', false);
          await tx`select set_config('app.permissions', 'platform.jobs.check:all', true)`;
          const [row] = await tx<{ counts: Counts }[]>`
            select app.field_alert_counts(${run}, 30) as counts`;
          throw new Undo(row?.counts);
        });
      } catch (e) {
        if (e instanceof Undo) return e.answer as Counts;
        throw e;
      }
      return undefined;
    });
    const phones = new Map((read?.phones ?? []).map((p) => [p.id, p]));
    expect(phones.get(failing)).toMatchObject({ failures: 6, photosWaiting: null });
    expect(phones.get(failing)?.failingSeconds).toBeGreaterThanOrEqual(40 * 60);
    expect(phones.get(failing)?.syncedSecondsAgo).toBeGreaterThanOrEqual(2 * 3_600);
    expect(phones.get(holding)).toMatchObject({
      failures: 0,
      failingSeconds: null,
      photosWaiting: 2,
      commandsWaiting: 3,
    });
    expect(phones.get(holding)?.oldestPhotoMinutes).toBeGreaterThanOrEqual(26 * 60);
    expect(phones.has(revoked)).toBe(false);
    expect(phones.has(idle)).toBe(false);
    for (const p of read?.phones ?? []) {
      expect(Object.keys(p).sort()).toEqual([
        'commandsWaiting',
        'failingSeconds',
        'failures',
        'id',
        'oldestPhotoMinutes',
        'photosWaiting',
        'syncedSecondsAgo',
      ]);
    }
    const company2 = read?.uploads.find((u) => u.entityId === 2);
    expect(company2).toMatchObject({ stuck: 1, abandoned: 1 });
    expect(company2?.oldestHours).toBeGreaterThanOrEqual(25);
    const reminders = (read?.reminders ?? []).map(({ entityId, visits, cmc }) => ({
      entityId,
      visits,
      cmc,
    }));
    expect(reminders).toContainEqual({ entityId: 3, visits: 2, cmc: 0 });
    expect(reminders).toContainEqual({ entityId: 4, visits: 0, cmc: 1 });
    expect(reminders.filter((r) => r.entityId === 1 || r.entityId === 2)).toEqual([]);
    const text = JSON.stringify(read);
    expect(text).not.toContain(secretName);
    expect(text).not.toContain(secretFile);
    expect(text).not.toContain(waNumber);
    // Nothing was left behind.
    const left = await asMigrator(
      (m) =>
        m<{ n: number }[]>`select count(*)::int as n from mobile_devices where user_id = ${person}`,
    );
    expect(left).toEqual([{ n: 0 }]);
  });
});

type SetAside =
  | 'archived'
  | 'unmapped'
  | 'switched off'
  | 'no chat'
  | 'on a number out of use'
  | 'opted out'
  | 'no consent';

/**
 * One visit of company 3 the day after a run an hour ago, beside a reachable customer's visit
 * (the control), with the one reason the run sends nothing for it, or none: what the counts
 * answer for company 3's visits.
 */
async function visitsCounted(reason: SetAside | null): Promise<number> {
  const person = newId();
  const { channelId } = await whatsappChannel(3);
  return asMigrator(async (m) => {
    try {
      await m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const [times] = await tx<{ at: Date; run: Date }[]>`
          select (((now() - interval '1 hour') at time zone 'Asia/Kolkata')::date + 1)::timestamp
                   at time zone 'Asia/Kolkata' + interval '10 hours' as at,
                 now() - interval '1 hour' as run`;
        if (times === undefined) throw new Error('no time');
        await tx`delete from whatsapp_milestones where entity_id = 3 and milestone = 'visit_reminder'`;
        if (reason !== 'unmapped') {
          await tx`insert into whatsapp_milestones (id, entity_id, milestone, template_id, is_active,
                                                    created_by)
                   values (${newId()}, 3, 'visit_reminder', ${newId()},
                           ${reason !== 'switched off'}, ${person})`;
        }
        if (reason === 'archived') {
          await tx`update entities set archived_at = now() - interval '1 day' where id = 3`;
        }
        const former = newId();
        await tx`insert into entity_channels (id, entity_id, channel, number_e164, provider_ref,
                                              is_active, created_by)
                 values (${former}, 3, 'whatsapp', ${`+91${testPhone()}`}, ${`former${testTag(12)}`},
                         false, ${person})`;
        const visit = async (options: {
          chat: string | null;
          optedOut: boolean;
          consent: boolean;
        }) => {
          const account = newId();
          const contact = newId();
          const number = `91${String(9_000_000_000 + Math.floor(Math.random() * 999_999_999))}`;
          if (options.chat !== null) {
            await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                                   opted_out_at, created_by)
                     values (${newId()}, 3, ${options.chat}, ${number}, ${account},
                             ${options.optedOut ? new Date(Date.now() - 5 * 86_400_000) : null},
                             ${person})`;
          }
          await tx`insert into account_contacts (account_id, contact_id, role, created_by)
                   values (${account}, ${contact}, 'owner', ${person})`;
          await tx`insert into contact_phones (id, contact_id, e164, is_whatsapp, created_by)
                   values (${newId()}, ${contact}, ${`+${number}`}, true, ${person})`;
          if (options.consent) {
            await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                           given_at, created_by)
                     values (${newId()}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'g4',
                             now() - interval '30 days', ${person})`;
          }
          const project = newId();
          await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                                         segment, scheme, flow, state, owner_id, created_by)
                   values (${project}, 3, ${`G4/${testTag(8)}`}, '2098-99', ${newId()}, ${account},
                           'residential_rooftop', 'none', 'standard', 'active', ${person}, ${person})`;
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                                               starts_at, ends_at, state, proposed_by, confirmed_at,
                                               confirmed_by, created_by, updated_at)
                   values (${newId()}, 3, ${project}, ${newId()}, ${person}, ${times.at},
                           ${new Date(times.at.getTime() + 2 * 3_600_000)}, 'confirmed', ${person},
                           ${new Date(times.run.getTime() - 86_400_000)}, ${person}, ${person},
                           ${new Date(times.run.getTime() - 600_000)})`;
        };
        await visit({ chat: channelId, optedOut: false, consent: true });
        await visit({
          chat:
            reason === 'no chat' ? null : reason === 'on a number out of use' ? former : channelId,
          optedOut: reason === 'opted out',
          consent: reason !== 'no consent',
        });
        await tx`select set_config('app.permissions', 'platform.jobs.check:all', true)`;
        const [row] = await tx<{ counts: Counts }[]>`
          select app.field_alert_counts(${times.run}, 30) as counts`;
        throw new Undo(row?.counts.reminders.find((r) => r.entityId === 3)?.visits ?? 0);
      });
    } catch (e) {
      if (e instanceof Undo) return e.answer as number;
      throw e;
    }
    throw new Error('the case was not undone');
  });
}

describe("app.field_alert_counts()'s reminders: what the run sends nothing for is set aside", () => {
  it('counts both visits of reachable customers of a live company with its milestone on (the control)', async () => {
    expect(await visitsCounted(null)).toBe(2);
  });

  it.each([
    ['archived', 0],
    ['unmapped', 0],
    ['switched off', 0],
    ['no chat', 1],
    ['on a number out of use', 1],
    ['opted out', 1],
    ['no consent', 1],
  ] as const)('sets aside a visit where the company or customer is %s', async (reason, counted) => {
    expect(await visitsCounted(reason)).toBe(counted);
  });
});

function createHashHex(seed: string): string {
  return createHash('sha256').update(seed).digest('hex');
}
