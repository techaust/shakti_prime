import type { AttendanceToDecideDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { decisionHref } from '../../screens/attendance';
import { daysLater, dayWithName } from '../../screens/calendar-days';
import { formatDate } from '../../screens/format';
import { AcceptDecision } from './attendance-questions';
import { decisionWords } from './attendance-words';

/** The question each kind of decision asks, and what it says under it. */
export async function acceptWords(row: AttendanceToDecideDto): Promise<{
  question: string;
  detail: string;
}> {
  const [t, say] = await Promise.all([getTranslations('teamAttendance.accept'), decisionWords()]);
  const { what, before } = say(row);
  const said = before === undefined ? what : `${what}. ${before}`;
  if (row.kind === 'correction') {
    return {
      question: t('questionDay', { day: formatDate(row.day), person: row.employeeName }),
      detail: t('detailDay', { said }),
    };
  }
  const came = row.type === 'office_in' || row.type === 'site_in';
  return {
    question: t(came ? 'questionIn' : 'questionOut', { person: row.employeeName }),
    detail: t('detailEvent', { said }),
  };
}

/** The one queue of check-ins to look at and days to correct, oldest first. */
export async function AttendanceToDecide({
  rows,
  company,
  today,
}: {
  rows: readonly AttendanceToDecideDto[];
  /** What `?company=` holds, when the address names one. */
  company: string | undefined;
  today: string;
}) {
  const t = await getTranslations('teamAttendance.decide');
  const say = await decisionWords();
  const asks = new Map(
    await Promise.all(rows.map(async (r) => [r.id, await acceptWords(r)] as const)),
  );
  const dayOf = (day: string) =>
    day === today ? t('today') : day === daysLater(today, -1) ? t('yesterday') : dayWithName(day);
  return (
    <PlainTable
      caption={t('caption')}
      columns={[
        {
          id: 'person',
          header: t('person'),
          primary: true,
          cell: (r) => (
            <Link href={decisionHref(r, company)} className="font-medium">
              {r.employeeName}
            </Link>
          ),
        },
        {
          id: 'day',
          header: t('day'),
          cell: (r) => (
            <time dateTime={r.day} className="whitespace-nowrap tabular-nums">
              {dayOf(r.day)}
            </time>
          ),
        },
        {
          id: 'what',
          header: t('what'),
          cell: (r) => {
            const { what, before, why } = say(r);
            return (
              <>
                <span className="block">{what}</span>
                {before === undefined ? null : (
                  <span className="text-body-dense block">{`${before}.`}</span>
                )}
                <span className="text-text-muted text-body-dense block break-words">{why}</span>
              </>
            );
          },
        },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
      actions={{
        label: t('actions'),
        cell: (r) => {
          const words = asks.get(r.id);
          return words === undefined ? null : (
            <AcceptDecision
              row={{ kind: r.kind, id: r.id, employeeName: r.employeeName, day: r.day }}
              {...words}
            />
          );
        },
      }}
    />
  );
}
