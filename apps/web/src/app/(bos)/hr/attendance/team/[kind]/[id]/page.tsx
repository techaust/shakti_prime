import type { AttendanceDayFiguresDto, AttendanceDecisionDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readAttendanceDecision } from '../../../../../../../actions/attendance';
import {
  AcceptDecision,
  TurnDownDecision,
} from '../../../../../../../components/hr/attendance-questions';
import { acceptWords } from '../../../../../../../components/hr/attendance-to-decide';
import { decisionWords } from '../../../../../../../components/hr/attendance-words';
import { WherePhoneWas } from '../../../../../../../components/hr/where-phone-was';
import { Picture } from '../../../../../../../components/files/picture-viewer';
import { ReadFailed } from '../../../../../../../components/screens/read-failed';
import { Page } from '../../../../../../../components/shell/page';
import { navRequires } from '../../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../../screens/access';
import {
  decisionKind,
  hoursAndMinutes,
  istDate,
  istTime,
  teamAttendanceHref,
} from '../../../../../../../screens/attendance';
import { dayWithName } from '../../../../../../../screens/calendar-days';
import { formatDate } from '../../../../../../../screens/format';
import { moneyCompany, recordId } from '../../../../../../../screens/money-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-attendance-team'),
    (await getTranslations('teamAttendance'))('title'),
  );
}

/** What the reads answer once a check-in or a correction waits for nobody any more. */
const DECIDED = new Set(['check_in_reviewed', 'regularisation_transition_not_allowed']);

/**
 * One check-in or one correction to decide (docs/runs/phase7/vs-people.md point 16): how far the
 * phone was and, for HR and the Executive, the photo; or the day now beside the day as it would be.
 */
export default async function AttendanceDecisionPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-attendance-team'));
  const [{ kind: word, id }, query] = await Promise.all([params, searchParams]);
  const kind = decisionKind(word);
  if (kind === undefined) notFound();
  const { entityId, param } = moneyCompany(screen, query.company);
  const [t, read] = await Promise.all([
    getTranslations('teamAttendance.one'),
    readAttendanceDecision({ entityId, kind, id: recordId(id) }),
  ]);
  const list = teamAttendanceHref({ company: param });
  const back = { href: list, label: t('back') };
  if (!read.ok) {
    if (DECIDED.has(read.error)) {
      return (
        <Page title={t('back')} back={back} width="detail">
          <NoticeBand tone="plain" title={t('decidedTitle')} detail={t('decidedNote')} />
        </Page>
      );
    }
    if (read.error === 'check_in_missing' || read.error === 'regularisation_missing') notFound();
    return (
      <Page title={t('back')} back={back} width="detail">
        <ReadFailed
          title={t('failed')}
          failure={{ error: read.error, reference: read.reference, attempt: 0 }}
        />
      </Page>
    );
  }
  const row = read.data;
  const [say, asks] = await Promise.all([decisionWords(), acceptWords(row)]);
  const { what, before, why } = say(row);
  const about = { kind: row.kind, id: row.id, employeeName: row.employeeName, day: row.day };
  const came = row.kind === 'check_in' && (row.type === 'office_in' || row.type === 'site_in');
  return (
    <Page
      width="detail"
      back={back}
      title={row.employeeName}
      description={`${dayWithName(row.day, 'long')}.`}
      secondary={<TurnDownDecision row={about} to={list} />}
      primary={<AcceptDecision row={about} {...asks} to={list} />}
    >
      <WaitBand
        tone="you"
        title={t(row.kind === 'correction' ? 'waitsDay' : came ? 'waitsIn' : 'waitsOut')}
        detail={
          row.kind === 'check_in'
            ? `${what}. ${why}`
            : [what, before]
                .filter((words) => words !== undefined)
                .map((words) => `${words}.`)
                .join(' ')
        }
      />
      {row.kind === 'check_in' ? (
        <CheckIn row={row} came={came} />
      ) : (
        <Correction row={row} asked={formatDate(istDate(row.requestedAt))} />
      )}
    </Page>
  );
}

async function CheckIn({
  row,
  came,
}: {
  row: Extract<AttendanceDecisionDto, { kind: 'check_in' }>;
  came: boolean;
}) {
  const t = await getTranslations('teamAttendance.one');
  const { distanceM, allowedM, accuracyM, selfieFileId } = row;
  const metres = (count: number | null) =>
    count === null ? t('notKnown') : t('metres', { count });
  const place = row.atSite ? t('site') : row.placeName;
  const time = istTime(row.occurredAt);
  return (
    <div className="grid min-w-0 items-start gap-x-9 gap-y-7 md:grid-cols-2">
      <Section title={t('where')}>
        {distanceM === null || allowedM === null ? (
          <p className="text-text-muted">
            {t(
              row.cause === 'no_place'
                ? 'noPlace'
                : row.cause === 'no_job_site'
                  ? 'noJobSite'
                  : 'nothingToMeasure',
            )}
          </p>
        ) : (
          <WherePhoneWas
            distanceM={distanceM}
            allowedM={allowedM}
            accuracyM={accuracyM}
            legend={{
              place:
                place === null
                  ? t('placeUnnamed', { allowed: allowedM })
                  : t('place', { place, allowed: allowedM }),
              phone: t('phone'),
              could: t('could'),
            }}
          />
        )}
      </Section>
      <div className="flex min-w-0 flex-col gap-7">
        <Section title={t(came ? 'checkIn' : 'checkOut')}>
          <Facts
            items={[
              { id: 'time', label: t('time'), value: time, numeric: true },
              // At a job with no place set nothing was measured, as the sentence beside says.
              ...(row.cause === 'no_job_site'
                ? []
                : [
                    { id: 'from', label: t('from'), value: place ?? t('notKnown') },
                    {
                      id: 'distance',
                      label: t('distance'),
                      value: metres(distanceM),
                      numeric: true,
                    },
                  ]),
              { id: 'accuracy', label: t('accuracy'), value: metres(accuracyM), numeric: true },
              ...(allowedM === null
                ? []
                : [{ id: 'allowed', label: t('allowed'), value: metres(allowedM), numeric: true }]),
            ]}
          />
        </Section>
        {selfieFileId === undefined ? null : (
          <Section title={t('photo')} note={t('photoNote')}>
            <div className="max-w-xs">
              <Picture
                file={{ id: selfieFileId, alt: t('photoAlt', { person: row.employeeName, time }) }}
              />
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}

async function Correction({
  row,
  asked,
}: {
  row: Extract<AttendanceDecisionDto, { kind: 'correction' }>;
  asked: string;
}) {
  const t = await getTranslations('teamAttendance.one');
  const status = await getTranslations('myWork.attendance.status');
  const hours = await getTranslations('myWork.attendance.day');
  const { before, after } = row;
  const items = (day: AttendanceDayFiguresDto, other?: AttendanceDayFiguresDto) => {
    // On the day as it would be, what changes stands out, in weight as well as in colour.
    const value = (text: string, changed: boolean) =>
      changed ? <strong className="text-success font-semibold">{text}</strong> : text;
    const at = (time: string | null) => (time === null ? t('none') : istTime(time));
    const worked = (minutes: number | null) =>
      minutes === null ? t('none') : hours('hours', hoursAndMinutes(minutes));
    const line = (id: 'cameIn' | 'left' | 'worked' | 'counts', now: string, then?: string) => ({
      id,
      label: t(id),
      value: value(now, then !== undefined && then !== now),
      numeric: true,
    });
    return [
      line('cameIn', at(day.firstInAt), other && at(other.firstInAt)),
      line('left', at(day.lastOutAt), other && at(other.lastOutAt)),
      line('worked', worked(day.minutesWorked), other && worked(other.minutesWorked)),
      line('counts', status(day.status), other && status(other.status)),
    ];
  };
  return (
    <>
      <div className="grid min-w-0 items-start gap-x-9 gap-y-7 md:grid-cols-2">
        <Section title={t('now')}>
          <Facts items={items(before)} />
        </Section>
        <Section title={t('then')}>
          <Facts items={items(after, before)} />
        </Section>
      </div>
      <Section title={t('reason')} note={t('asked', { day: asked })}>
        <blockquote className="max-w-prose break-words">{row.reason}</blockquote>
      </Section>
    </>
  );
}
