import type { RegularisationRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { istTime, REGULARISATION_STATE_TONE } from '../../screens/attendance';
import { dayWithName } from '../../screens/calendar-days';
import { TakeBackCorrection } from './take-back';

/** The corrections a person asked for: the times, the reason, and what was answered. */
export async function Corrections({ rows }: { rows: readonly RegularisationRowDto[] }) {
  const t = await getTranslations('myWork.attendance.corrections');
  const times = ({ checkInAt, checkOutAt }: RegularisationRowDto) =>
    checkInAt === null
      ? t('out', { time: istTime(checkOutAt) })
      : checkOutAt === null
        ? t('in', { time: istTime(checkInAt) })
        : t('both', { in: istTime(checkInAt), out: istTime(checkOutAt) });
  const columns: PlainTableColumn<RegularisationRowDto>[] = [
    {
      id: 'day',
      header: t('day'),
      primary: true,
      cell: (r) => (
        <time dateTime={r.onDate} className="font-medium whitespace-nowrap">
          {dayWithName(r.onDate)}
        </time>
      ),
    },
    {
      id: 'asked',
      header: t('asked'),
      cell: (r) => (
        <>
          <span className="block tabular-nums">{times(r)}</span>
          <span className="text-text-muted text-body-dense">{r.reason}</span>
        </>
      ),
    },
    {
      id: 'answer',
      header: t('answer'),
      cell: (r) => (
        <>
          <StatusBadge tone={REGULARISATION_STATE_TONE[r.state]}>
            {t(`state.${r.state}`)}
          </StatusBadge>
          {r.decisionNote === null ? null : (
            <span className="text-text-muted text-body-dense block">{r.decisionNote}</span>
          )}
        </>
      ),
    },
  ];
  return (
    <PlainTable
      caption={t('caption')}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      {...(rows.some((r) => r.state === 'requested' && r.askedByMe)
        ? {
            actions: {
              label: t('actions'),
              cell: (r: RegularisationRowDto) =>
                r.state === 'requested' && r.askedByMe ? (
                  <TakeBackCorrection correction={r} />
                ) : null,
            },
          }
        : {})}
    />
  );
}
