// HR2's journey fixtures (`e2e/attendance.spec.ts`), written by the seed on the host as the table
// owner after the HR journeys put the tele-caller and her team lead on company 1's staff. Every
// seed starts the days afresh: the check-ins it wrote before (found by their selfies' keys), their
// decisions and the asker's corrections of those days are removed, then per project its three days
// are written again (`support/attendance.ts`). The check-ins are append-only for every request
// role; only the table owner, here, takes them back, in one transaction, so a seed stopped halfway
// leaves no append-only trigger switched off and no day half written.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { ATTENDANCE_JOURNEY as J, type AttendanceJourneySeed } from '../support/attendance';
import { PROJECTS } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];
/** The transaction `Sql.begin()` hands its callback. */
type Tx = Parameters<Parameters<Sql['begin']>[1]>[0];

const SHA = 'a'.repeat(64);
const IST_OFFSET_MS = 330 * 60_000;

/** The day in India `n` days before today. */
function daysAgo(n: number): string {
  return new Date(Date.now() + IST_OFFSET_MS - n * 86_400_000).toISOString().slice(0, 10);
}

async function employeeOf(m: Tx, userId: string): Promise<string> {
  const [row] = await m<{ id: string }[]>`
    select id from employees where entity_id = ${J.entityId} and user_id = ${userId}`;
  if (!row) throw new Error('the HR journeys put the person on the staff list first');
  return row.id;
}

/** A check-in of the employee at `HH:MM` in India on `day`, with a selfie file of its own. */
async function checkIn(
  m: Tx,
  spec: {
    employee: string;
    userId: string;
    day: string;
    time: string;
    review: boolean;
    type?: 'office_in' | 'office_out';
    /** Sent by a phone whose location was off. */
    unplaced?: boolean;
  },
): Promise<void> {
  const [event, selfie] = [newId(), newId()];
  const [lat, lng, accuracy, distance] = spec.unplaced
    ? [null, null, null, null]
    : [28.0229, 73.3119, 12, spec.review ? 850 : 20];
  await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                             status, created_by)
          values (${selfie}, ${J.entityId}, 'attendance_selfie', 'journeys',
                  ${`${J.selfieKeyPrefix}${selfie}`}, 'selfie.jpg', 'image/jpeg', 1, ${SHA},
                  'ready', ${spec.userId})`;
  await m`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                         accuracy_m, distance_m, within_geofence, needs_review,
                                         selfie_file_id, created_by)
          values (${event}, ${J.entityId}, ${spec.employee}, ${spec.type ?? 'office_in'},
                  ${`${spec.day}T${spec.time}:00+05:30`}, ${lat}, ${lng}, ${accuracy},
                  ${distance}, ${!spec.review}, ${spec.review}, ${selfie},
                  ${spec.userId})`;
}

export async function ensureAttendanceJourneys(ids: {
  executive: string;
  teleCaller: string;
  teamLead: string;
}): Promise<AttendanceJourneySeed> {
  // The days, worked out before the transaction: per project, its own three days back.
  const days = {} as AttendanceJourneySeed;
  for (const project of PROJECTS) {
    const back = J.daysBack[project];
    days[project] = {
      late: daysAgo(back.late),
      absent: daysAgo(back.absent),
      waiting: daysAgo(back.waiting),
    };
  }
  const all = PROJECTS.flatMap((p) => Object.values(days[p]));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const by = ids.executive;
      const asker = await employeeOf(tx, ids.teleCaller);
      const lead = await employeeOf(tx, ids.teamLead);
      // The pattern, archived so no list of shifts shows it; the asker works on it.
      const [found] = await tx<{ id: string }[]>`
        select id from shifts where entity_id = ${J.entityId} and name = ${J.shift.name}`;
      const shift = found?.id ?? newId();
      if (!found) {
        await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min,
                                     grace_min, weekly_off_days, archived_at, created_by)
                 values (${shift}, ${J.entityId}, ${J.shift.name}, ${J.shift.start},
                         ${J.shift.end}, 30, ${J.shift.grace}, '{}', now(), ${by})`;
      }
      await tx`update employees set shift_id = ${shift}, updated_by = ${by} where id = ${asker}`;

      // The days afresh: what an earlier seed wrote, and what the journeys did on those days.
      await tx`alter table attendance_event_reviews
                 disable trigger attendance_event_reviews_append_only`;
      await tx`delete from attendance_event_reviews r using attendance_events e, files f
                where r.event_id = e.id and f.id = e.selfie_file_id
                  and f.key like ${`${J.selfieKeyPrefix}%`}`;
      await tx`alter table attendance_event_reviews
                 enable trigger attendance_event_reviews_append_only`;
      const selfies = await tx<{ id: string }[]>`
        select f.id from files f where f.key like ${`${J.selfieKeyPrefix}%`}`;
      await tx`alter table attendance_events disable trigger attendance_events_append_only`;
      await tx`delete from attendance_events e using files f
                where f.id = e.selfie_file_id and f.key like ${`${J.selfieKeyPrefix}%`}`;
      await tx`alter table attendance_events enable trigger attendance_events_append_only`;
      if (selfies.length > 0) {
        await tx`delete from files where id in ${tx(selfies.map((s) => s.id))}`;
      }
      // The offices HR › Offices' journey added and archived, unless a check-in names one.
      await tx`delete from attendance_sites s
                where s.entity_id = ${J.entityId} and s.name like ${`${J.officePrefix}%`}
                  and not exists (select 1 from attendance_events e
                                   where e.attendance_site_id = s.id)`;
      // Older journey days fall back to a month no journey reads; these are cleared.
      await tx`delete from regularisations
                where employee_id = ${asker} and on_date in ${tx(all)}`;

      for (const project of PROJECTS) {
        const d = days[project];
        await checkIn(tx, {
          employee: asker,
          userId: ids.teleCaller,
          day: d.late,
          time: J.lateAt,
          review: false,
        });
        await checkIn(tx, {
          employee: asker,
          userId: ids.teleCaller,
          day: d.late,
          time: J.lateOutAt,
          review: false,
          type: 'office_out',
        });
        await checkIn(tx, {
          employee: asker,
          userId: ids.teleCaller,
          day: d.waiting,
          time: J.waitingAt,
          review: true,
        });
        // The lead's own check-in waiting on the same day, sent with no place: he sees it and may
        // not decide it.
        await checkIn(tx, {
          employee: lead,
          userId: ids.teamLead,
          day: d.waiting,
          time: J.waitingAt,
          review: true,
          unplaced: true,
        });
      }
    }),
  );
  return days;
}
