import type { LeaveDecisionDto } from '@shakti/contracts';
import { Skeleton } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { readLeaveRequest, readLeaveVisits } from '../../../../../actions/hr';
import { AwayStrip } from '../../../../../components/hr/away-strip';
import { ApproveLeave, TurnDownLeave } from '../../../../../components/hr/leave-questions';
import { approveDetail, leaveSpan } from '../../../../../components/hr/leave-to-decide';
import { VisitsAsked } from '../../../../../components/leaving/visits-asked';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { istDate } from '../../../../../screens/attendance';
import { formatDate } from '../../../../../screens/format';
import { anyOf } from '../../../../../screens/goes-to';
import { istToday } from '../../../../../screens/ist';
import { LEAVE_TO_DECIDE_HREF } from '../../../../../screens/leave';
import { visitsShown } from '../../../../../screens/leaving';
import { recordId } from '../../../../../screens/money-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-leave'), (await getTranslations('leaveToDecide'))('title'));
}

/**
 * One person's leave to decide (docs/runs/phase7/vs-people.md point 17): the days and who else is
 * away, what is left of it, and the reason. Leave already answered says what was answered.
 */
export default async function LeaveRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const screen = await screenAccess(navRequires('hr-leave'));
  const id = recordId((await params).id);
  const [t, words, read, span] = await Promise.all([
    getTranslations('leaveToDecide.one'),
    getTranslations('leaveToDecide'),
    readLeaveRequest({ id }),
    leaveSpan(),
  ]);
  const back = { href: LEAVE_TO_DECIDE_HREF, label: words('title') };
  if (!read.ok) {
    if (read.error === 'leave_request_missing') notFound();
    return (
      <Page title={words('title')} back={back} width="detail">
        <ReadFailed
          title={t('failed')}
          failure={{ error: read.error, reference: read.reference, attempt: 0 }}
        />
      </Page>
    );
  }
  const r = read.data;
  const waits = r.state === 'requested';
  const plans = screen.can('projects.schedule.write', 'entity');
  const days = (count: number) => words('dayCount', { count });
  return (
    <Page
      width="detail"
      back={back}
      title={r.employeeName}
      description={`${r.leaveTypeName}.`}
      secondary={
        r.canDecide ? (
          <TurnDownLeave id={r.id} person={r.employeeName} to={LEAVE_TO_DECIDE_HREF} />
        ) : null
      }
      primary={
        r.canApprove ? (
          <ApproveLeave
            id={r.id}
            person={r.employeeName}
            days={r.days}
            detail={await approveDetail(r)}
            plans={plans}
            to={LEAVE_TO_DECIDE_HREF}
          />
        ) : null
      }
    >
      <LeaveStands request={r} dates={span(r.fromDate, r.toDate)} />
      {r.canDecide ? (
        <Suspense fallback={null}>
          <VisitsInLeave id={r.id} plans={plans} />
        </Suspense>
      ) : null}
      <div className="@container min-w-0">
        <div className="grid min-w-0 items-start gap-x-9 gap-y-7 @2xl:grid-cols-3">
          <div className="min-w-0 @2xl:col-span-2">
            <Suspense fallback={<Skeleton className="h-40 w-full" />}>
              <AwayStrip
                entityId={r.entityId}
                around={r.fromDate}
                today={istToday(new Date())}
                waiting={waits ? [r] : []}
                title={words('strip.titleOne')}
              />
            </Suspense>
          </div>
          <div className="flex min-w-0 flex-col gap-7">
            <Section title={t('balance')}>
              <Facts
                items={[
                  {
                    id: 'now',
                    label: t('now', { type: r.leaveTypeName }),
                    value: days(r.balance),
                    numeric: true,
                  },
                  {
                    id: 'this',
                    label: t('this'),
                    value: t('workingDays', { count: r.days }),
                    numeric: true,
                  },
                  ...(waits
                    ? [
                        {
                          id: 'then',
                          label: t('then'),
                          value:
                            r.leftAfter < 0 ? (
                              <span className="text-danger">
                                {words('below', { over: Math.abs(r.leftAfter) })}
                              </span>
                            ) : (
                              days(r.leftAfter)
                            ),
                          numeric: true,
                        },
                      ]
                    : []),
                ]}
              />
              {waits && r.otherWaitingDays > 0 ? (
                <p className="text-text-muted">
                  {words('otherWaiting', { count: r.otherWaitingDays })}
                </p>
              ) : null}
            </Section>
            <Section title={t('reason')}>
              {r.note === null ? (
                <p className="text-text-muted">{t('noReason')}</p>
              ) : (
                <blockquote className="break-words">{r.note}</blockquote>
              )}
            </Section>
          </div>
        </div>
      </div>
    </Page>
  );
}

/** The visits that stand in the days asked for, for whoever decides; nothing where there is none. */
async function VisitsInLeave({ id, plans }: { id: string; plans: boolean }) {
  const [t, read] = await Promise.all([
    getTranslations('leaveToDecide.one'),
    readLeaveVisits({ id }),
  ]);
  if (read.ok && visitsShown(read.data) === 0) return null;
  return (
    <Section title={t('visits')}>
      <VisitsAsked
        of="leave"
        visits={read.ok ? read.data : undefined}
        unread={!read.ok}
        plans={plans}
      />
    </Section>
  );
}

/** The days, and what stands between them and an answer; or the answer they got. */
async function LeaveStands({ request: r, dates }: { request: LeaveDecisionDto; dates: string }) {
  const t = await getTranslations('leaveToDecide.one');
  const words = await getTranslations('leaveToDecide');
  if (r.state !== 'requested') {
    const cancelled = r.withdrawnAt !== null && r.state === 'cancelled';
    const at = r.withdrawnAt ?? r.decidedAt;
    const said = [
      at === null ? null : t('answered', { day: formatDate(istDate(at)) }),
      r.withdrawReason ?? r.decisionNote,
    ].filter(Boolean);
    return (
      <NoticeBand
        tone={r.state === 'approved' ? 'done' : 'plain'}
        title={`${dates}. ${t(`state.${cancelled ? 'withdrawn' : r.state}`)}`}
        {...(said.length === 0 ? {} : { detail: said.join(' ') })}
      />
    );
  }
  const { count, names } = r.othersAway;
  const list = new Intl.ListFormat('en-IN').format(names);
  const away =
    count === 0
      ? t('alone')
      : count > names.length
        ? t('togetherMore', { names: list, count: count - names.length })
        : t('together', { names: list, count });
  return (
    <WaitBand
      tone={r.canDecide ? 'you' : 'others'}
      title={r.canDecide ? dates : `${dates}. ${t(r.mine ? 'mineTitle' : 'cannotTitle')}`}
      detail={away}
      {...(r.mine
        ? { who: t('mineNote') }
        : r.canDecide && !r.canApprove
          ? { who: words('someoneElse') }
          : r.yours || r.goesTo.length === 0
            ? {}
            : { who: words('goesTo', { names: anyOf(r.goesTo) }) })}
    />
  );
}
