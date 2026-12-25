import type { HomeLeaveBesideDto } from '@shakti/contracts';
import { LeaveIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { teamAttendanceHref } from '../../screens/attendance';
import { formatCount, formatDate, formatTime } from '../../screens/format';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { istDay } from '../../screens/ist';
import { leaveRequestHref } from '../../screens/leave';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { readLeaves, readNow, readStaffToday } from './reads';
import { ScreenLink } from './screen-link';
import { LineButton } from './waiting';

// HR's own parts of Home (docs/runs/phase7/vs-home-work.md point 18): each leave asked for with
// what decides it, and who is not in yet. Why somebody is away is never said, only that they are.

/** How many leaves Home names before the leave screen has the rest. */
export const LEAVES_SHOWN = 5;

/** The leaves to decide over the companies, the one asked first at the top, and how many there are. */
export async function readLeavesAsked() {
  const leaves = await readLeaves();
  if (!leaves.ok) return { ok: false as const, failure: firstFailure(leaves) };
  return {
    ok: true as const,
    count: leaves.data.reduce((n, l) => n + l.waiting.count, 0),
    rows: leaves.data
      .flatMap((l) =>
        l.waiting.rows.map((row) => ({
          row,
          entityId: l.waiting.entityId,
          beside: l.beside.find((b) => b.id === row.id),
        })),
      )
      .sort((a, b) => Date.parse(a.row.at) - Date.parse(b.row.at)),
  };
}

/** Each leave to decide: whose, how long, what they have left and who else is away. */
export async function LeavesAsked({ reach, primary }: { reach: HomeReach; primary: boolean }) {
  const leaves = await readLeavesAsked();
  if (!leaves.ok) return null;
  const t = await getTranslations('home.leaves');
  const say = await getTranslations('home.waiting');
  const beside = (b: HomeLeaveBesideDto) => {
    const others = b.away.count - b.away.names.length;
    return [
      b.left < 0 ? t('overLeft', { count: -b.left }) : t('left', { count: b.left }),
      b.away.count === 0
        ? t('nobodyAway')
        : others > 0
          ? t('awayMore', { names: b.away.names.join(', '), count: others })
          : t('away', { names: b.away.names.join(', '), count: b.away.count }),
    ].join(' ');
  };
  return (
    <>
      {leaves.rows.slice(0, LEAVES_SHOWN).map(({ row, entityId, beside: b }, i) => {
        const who = row.name ?? say('somebody');
        const title =
          b === undefined ? t('asked', { who }) : t('askedDays', { who, count: b.days });
        const from = row.from === null ? '' : formatDate(row.from);
        const to = row.to === null ? '' : formatDate(row.to);
        const days = from === to ? t('day', { from }) : t('days', { from, to });
        return (
          <TodoItem
            key={row.id}
            icon={<LeaveIcon />}
            title={title}
            detail={b === undefined ? days : `${days} ${beside(b)}`}
            {...(reach.opens(entityId, 'hr-leave', ['hr.leave.approve'])
              ? {
                  action: (
                    <LineButton
                      href={leaveRequestHref(row.id)}
                      word={say('button.decide')}
                      what={title}
                      primary={primary && i === 0}
                    />
                  ),
                }
              : {})}
          />
        );
      })}
    </>
  );
}

/** Who should be at work by now and has not checked in, the earliest shift first. */
export async function NotInYet({
  reach,
  companies,
}: {
  reach: HomeReach;
  companies: Record<number, string>;
}) {
  const [staff, now] = await Promise.all([readStaffToday(), readNow()]);
  if (!staff.ok) return <FailedPart part="notIn" failure={firstFailure(staff)} />;
  const [company, ...others] = staff.data;
  if (company === undefined) return null;
  const t = await getTranslations('home.notIn');
  const names = await getTranslations('roles');
  const people = await getTranslations('home.people');
  const count = staff.data.reduce((n, s) => n + s.people.notIn.count, 0);
  const rows = staff.data
    .flatMap(({ people, roles }) =>
      people.notIn.rows.map((row) => ({
        ...row,
        entityId: people.entityId,
        roleKey: roles.find((r) => r.employeeId === row.id)?.roleKey,
      })),
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, 10);
  const today = istDay(now);
  return (
    <Section
      title={t('title')}
      {...(count > rows.length
        ? {
            link: (
              <Link href={homeListHref('people_not_in', { figureOf: 'hr' })}>
                {t('linkAll', { count: formatCount(count) })}
              </Link>
            ),
          }
        : others.length > 0 || !reach.opens(company.people.entityId, 'hr-attendance-team')
          ? {}
          : {
              link: (
                <Link
                  href={teamAttendanceHref({
                    company: String(company.people.entityId),
                    view: 'day',
                    date: today,
                  })}
                >
                  {t('link')}
                </Link>
              ),
            })}
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">
          {staff.data.every((s) => s.people.total === 0) ? people('empty') : t('empty')}
        </p>
      ) : (
        <PlainTable
          caption={t('title')}
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              id: 'person',
              header: t('person'),
              primary: true,
              cell: (r) => (
                <ScreenLink
                  opens={reach.opens(r.entityId, 'hr-attendance-team')}
                  href={teamAttendanceHref({
                    company: String(r.entityId),
                    view: 'day',
                    date: today,
                  })}
                  className={LINK}
                >
                  {r.name}
                </ScreenLink>
              ),
            },
            {
              id: 'role',
              header: t('role'),
              phoneLabel: null,
              cell: (r) =>
                r.roleKey === undefined
                  ? t('noRole')
                  : r.roleKey === null
                    ? t('noRoleHere')
                    : names(r.roleKey),
            },
            ...(others.length === 0
              ? []
              : [
                  {
                    id: 'company',
                    header: t('company'),
                    phoneLabel: null,
                    cell: (r: (typeof rows)[number]) => companies[r.entityId] ?? '',
                  },
                ]),
            {
              id: 'shift',
              header: t('shift'),
              align: 'end',
              numeric: true,
              phonePlace: 'end',
              cell: (r) => formatTime(r.at),
            },
          ]}
        />
      )}
    </Section>
  );
}
