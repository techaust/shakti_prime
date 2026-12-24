import type {
  AttendanceDayCountsDto,
  AttendancePresence,
  TeamAttendanceDayRowDto,
} from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { istTime } from '../../screens/attendance';
import { dayWithName } from '../../screens/calendar-days';

/** The presences that ask for a look; the others are said in plain words. */
const TONE: Partial<Record<AttendancePresence, StatusTone>> = {
  not_in: 'danger',
  waiting: 'warning',
  late: 'warning',
};

/** The day in one line: how many came in, and what became of the rest. */
export async function DaySummary({
  counts: { people, byPresence },
  past,
}: {
  counts: AttendanceDayCountsDto;
  /** A day already over: nobody comes in any more. */
  past: boolean;
}) {
  const t = await getTranslations('teamAttendance.day');
  if (people === 0) return null;
  const { late, waiting, not_in: notIn, away, day_off: off, later, no_shift: noShift } = byPresence;
  return (
    <p>
      {t.rich('summary', {
        came: byPresence.in + late + waiting,
        people,
        late,
        b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
      })}
      {[
        t('waits', { count: waiting }),
        t(past ? 'notInPast' : 'notIn', { count: notIn }),
        t('away', { count: away }),
        t('off', { count: off }),
        t('later', { count: later }),
        t('noShift', { count: noShift }),
      ]
        .filter((words) => words !== '')
        .map((words) => ` ${words}`)
        .join('')}
    </p>
  );
}

/** The people of a day, by name: when and where each came in, when they left, and how it stands. */
export async function TeamDay({
  day,
  today,
  rows,
}: {
  day: string;
  today: string;
  rows: readonly TeamAttendanceDayRowDto[];
}) {
  const t = await getTranslations('teamAttendance.day');
  const how = (r: TeamAttendanceDayRowDto) => {
    if (r.presence === null) return <span className="text-text-muted">{t('notJoined')}</span>;
    const words =
      r.presence === 'not_in' && day < today ? t('absent') : t(`presence.${r.presence}`);
    const tone = TONE[r.presence];
    return tone === undefined ? words : <StatusBadge tone={tone}>{words}</StatusBadge>;
  };
  const nothing = <span className="text-text-muted">{t('none')}</span>;
  return (
    <PlainTable
      caption={t('caption', { day: dayWithName(day, 'long') })}
      columns={[
        {
          id: 'person',
          header: t('person'),
          primary: true,
          cell: (r) => (
            <span className="font-medium">{r.isSelf ? t('you', { name: r.name }) : r.name}</span>
          ),
        },
        {
          id: 'cameIn',
          header: t('cameIn'),
          align: 'end',
          numeric: true,
          cell: (r) =>
            r.firstInAt === null ? (
              <span className="text-text-muted">
                {r.presence === 'not_in' && day === today ? t('notYet') : t('none')}
              </span>
            ) : (
              istTime(r.firstInAt)
            ),
        },
        {
          id: 'where',
          header: t('where'),
          cell: (r) => r.placeName ?? (r.atSite ? t('site') : nothing),
        },
        {
          id: 'left',
          header: t('left'),
          align: 'end',
          numeric: true,
          cell: (r) => (r.lastOutAt === null ? nothing : istTime(r.lastOutAt)),
        },
        { id: 'how', header: t('how'), cell: how },
      ]}
      rows={rows}
      rowKey={(r) => r.employeeId}
    />
  );
}
