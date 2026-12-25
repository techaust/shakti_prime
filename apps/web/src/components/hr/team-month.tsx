import type { TeamAttendanceMonthRowDto } from '@shakti/contracts';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { monthName } from '../../screens/calendar-days';

/** Each person's month in numbers; a nought stands as a dash, so that what is there is seen. */
export async function TeamMonth({
  month,
  rows,
}: {
  month: string;
  rows: readonly TeamAttendanceMonthRowDto[];
}) {
  const t = await getTranslations('teamAttendance.month');
  const day = await getTranslations('teamAttendance.day');
  const count = (
    id: 'late' | 'onLeave' | 'absent' | 'waits',
    of: 'late' | 'onLeave' | 'absent' | 'waitingReview',
  ): PlainTableColumn<TeamAttendanceMonthRowDto> => ({
    id,
    header: t(id),
    align: 'end',
    numeric: true,
    cell: ({ totals }) =>
      totals[of] === 0 ? (
        <span className="text-text-muted">{day('none')}</span>
      ) : (
        <span className={id === 'absent' ? 'text-danger' : undefined}>{totals[of]}</span>
      ),
  });
  return (
    <PlainTable
      caption={t('caption', { month: monthName(month) })}
      columns={[
        {
          id: 'person',
          header: day('person'),
          primary: true,
          cell: (r) => (
            <span className="font-medium">{r.isSelf ? day('you', { name: r.name }) : r.name}</span>
          ),
        },
        {
          id: 'present',
          header: t('present'),
          align: 'end',
          numeric: true,
          cell: ({ totals }) => (
            <>
              <span className="font-medium">{totals.daysPresent}</span>
              {totals.halfDays === 0 ? null : (
                <span className="text-text-muted text-body-dense block">
                  {t('half', { count: totals.halfDays })}
                </span>
              )}
            </>
          ),
        },
        count('late', 'late'),
        count('onLeave', 'onLeave'),
        count('absent', 'absent'),
        count('waits', 'waitingReview'),
      ]}
      rows={rows}
      rowKey={(r) => r.employeeId}
    />
  );
}
