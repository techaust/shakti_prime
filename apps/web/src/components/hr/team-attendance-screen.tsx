'use client';

import type {
  CheckInToReviewDto,
  CheckInsToReviewDto,
  RegularisationListDto,
  RegularisationRowDto,
  TeamAttendanceDayDto,
  TeamAttendanceDayRowDto,
  TeamAttendanceMonthDto,
  TeamAttendanceMonthRowDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Select,
  Textarea,
  toast,
  useFocusTargets,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import {
  approveRegularisation,
  cancelRegularisation,
  rejectRegularisation,
  reviewCheckIns,
} from '../../actions/attendance';
import { teamAttendanceHref, type TeamAttendanceView } from '../../screens/attendance';
import { ATTENDANCE_NOTE_MAX, ATTENDANCE_NOTE_MIN } from '../../screens/contract-values';
import { formatDate, formatDateTime } from '../../screens/format';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { DayStatus, timeText, useMarksText, useWorkedText } from './attendance-text';
import type { MonthChoice } from './my-attendance-screen';

type Rejecting =
  | { kind: 'checkIns'; rows: readonly CheckInToReviewDto[]; key: string }
  | { kind: 'request'; row: RegularisationRowDto; key: string };

/**
 * Team attendance (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): a company's day for the
 * people the caller's `hr.attendance.read` covers, their month's totals, the check-ins waiting for
 * review and the requests to correct a day. A decision is offered only to someone who may take it,
 * never on their own row; the selfie opens only for HR and the Executive.
 */
export function TeamAttendanceScreen({
  view,
  companies,
  months,
  day,
  month,
  review,
  requests,
}: {
  view: TeamAttendanceView;
  companies: Readonly<Record<number, string>>;
  months: readonly MonthChoice[];
  day: TeamAttendanceDayDto;
  month: TeamAttendanceMonthDto;
  review: CheckInsToReviewDto;
  requests: RegularisationListDto;
}) {
  const t = useTranslations('hr.attendance');
  const router = useRouter();
  const marksText = useMarksText();
  const workedText = useWorkedText();
  const decide = useCommand(reviewCheckIns);
  const approve = useCommand(approveRegularisation);
  const cancel = useCommand(cancelRegularisation);
  const selfie = useOpenFile();
  const rejectButtons = useFocusTargets<string>();
  const [rejecting, setRejecting] = useState<Rejecting | undefined>();
  const ids = Object.keys(companies).map(Number);
  const decidable = review.rows.filter((r) => r.canDecide);

  function choose(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    router.push(
      teamAttendanceHref({
        company: Number(formText(form, 'company') || String(view.company)),
        date: formText(form, 'date') || view.date,
        month: formText(form, 'month') || view.month,
      }),
    );
  }

  function accept(rows: readonly CheckInToReviewDto[]) {
    decide.run({ eventIds: rows.map((r) => r.id), decision: 'accepted' }, (done) => {
      toast.success(t('team.accepted', { count: done.reviews.length }));
      router.refresh();
    });
  }

  const dayColumns: DataGridColumn<TeamAttendanceDayRowDto>[] = [
    {
      id: 'name',
      header: t('columns.person'),
      primary: true,
      cell: (r) => (r.isSelf ? t('team.you', { name: r.name }) : r.name),
    },
    { id: 'status', header: t('columns.status'), cell: (r) => <DayStatus status={r.status} /> },
    { id: 'in', header: t('columns.firstIn'), cell: (r) => timeText(r.firstInAt) },
    { id: 'out', header: t('columns.lastOut'), cell: (r) => timeText(r.lastOutAt) },
    {
      id: 'worked',
      header: t('columns.worked'),
      numeric: true,
      cell: (r) => workedText(r.minutesWorked),
    },
    { id: 'marks', header: t('columns.marks'), cell: (r) => marksText(r.marks) },
  ];

  const monthColumns: DataGridColumn<TeamAttendanceMonthRowDto>[] = [
    {
      id: 'name',
      header: t('columns.person'),
      primary: true,
      cell: (r) => (r.isSelf ? t('team.you', { name: r.name }) : r.name),
    },
    ...(
      [
        'daysPresent',
        'late',
        'halfDays',
        'absent',
        'onLeave',
        'holidays',
        'weeklyOff',
        'waitingReview',
      ] as const
    ).map((key): DataGridColumn<TeamAttendanceMonthRowDto> => ({
      id: key,
      header: t(`totals.columns.${key}`),
      numeric: true,
      cell: (r) => String(r.totals[key]),
    })),
  ];

  const reviewColumns: DataGridColumn<CheckInToReviewDto>[] = [
    { id: 'name', header: t('columns.person'), primary: true, cell: (r) => r.employeeName },
    { id: 'time', header: t('columns.time'), cell: (r) => formatDateTime(r.occurredAt) },
    { id: 'type', header: t('columns.type'), cell: (r) => t(`types.${r.type}`) },
    {
      id: 'place',
      header: t('columns.place'),
      cell: (r) =>
        r.atSite
          ? t('team.atSite')
          : // With no place sent, no office was looked for: the distance says so.
            (r.placeName ?? (r.accuracyM === null ? '' : t('team.noOffice'))),
    },
    {
      id: 'distance',
      header: t('columns.distance'),
      numeric: true,
      cell: (r) =>
        r.accuracyM === null
          ? t('team.noPlaceSent')
          : r.distanceM === null
            ? // Nothing to measure from: a job with no place set is said, never a distance.
              r.noJobSite
              ? t('team.noJobSite')
              : ''
            : t('team.metres', { count: r.distanceM }),
    },
    {
      id: 'accuracy',
      header: t('columns.accuracy'),
      numeric: true,
      cell: (r) => (r.accuracyM === null ? '' : t('team.metres', { count: r.accuracyM })),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (r) => (
        <span className="flex justify-end gap-2">
          {r.selfieFileId === null ? null : (
            <Button
              variant="ghost"
              size="sm"
              pending={selfie.opening}
              aria-label={t('team.photoLabel', { name: r.employeeName })}
              onClick={() => {
                if (r.selfieFileId !== null) selfie.open(r.selfieFileId);
              }}
            >
              {t('team.openPhoto')}
            </Button>
          )}
          {r.canDecide ? (
            <>
              <Button
                size="sm"
                pending={decide.pending}
                aria-label={t('team.acceptLabel', { name: r.employeeName })}
                onClick={() => {
                  accept([r]);
                }}
              >
                {t('team.acceptOne')}
              </Button>
              <Button
                ref={rejectButtons.ref(`event-${r.id}`)}
                variant="secondary"
                size="sm"
                aria-label={t('team.rejectLabel', { name: r.employeeName })}
                onClick={() => {
                  setRejecting({ kind: 'checkIns', rows: [r], key: `event-${r.id}` });
                }}
              >
                {t('team.reject')}
              </Button>
            </>
          ) : null}
        </span>
      ),
    },
  ];

  const requestColumns: DataGridColumn<RegularisationRowDto>[] = [
    { id: 'name', header: t('columns.person'), primary: true, cell: (r) => r.employeeName },
    { id: 'day', header: t('columns.date'), cell: (r) => formatDate(r.onDate) },
    { id: 'in', header: t('columns.checkIn'), cell: (r) => timeText(r.checkInAt) },
    { id: 'out', header: t('columns.checkOut'), cell: (r) => timeText(r.checkOutAt) },
    { id: 'reason', header: t('columns.reason'), cell: (r) => r.reason },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (r) =>
        r.canDecide ? (
          <span className="flex justify-end gap-2">
            <Button
              size="sm"
              pending={approve.pending}
              aria-label={t('team.approveLabel', { name: r.employeeName })}
              onClick={() => {
                approve.run({ id: r.id }, () => {
                  toast.success(t('team.approved'));
                  router.refresh();
                });
              }}
            >
              {t('team.approve')}
            </Button>
            <Button
              ref={rejectButtons.ref(`request-${r.id}`)}
              variant="secondary"
              size="sm"
              aria-label={t('team.turnDownLabel', { name: r.employeeName })}
              onClick={() => {
                setRejecting({ kind: 'request', row: r, key: `request-${r.id}` });
              }}
            >
              {t('team.turnDown')}
            </Button>
          </span>
        ) : r.askedByMe && r.state === 'requested' ? (
          // HR asked for someone else's day; only the asker takes it back.
          <Button
            variant="ghost"
            size="sm"
            pending={cancel.pending}
            aria-label={t('team.takeBackLabel', { name: r.employeeName })}
            onClick={() => {
              cancel.run({ id: r.id }, () => {
                toast.success(t('team.takenBack'));
                router.refresh();
              });
            }}
          >
            {t('team.takeBack')}
          </Button>
        ) : null,
    },
  ];

  const more = (cursor: string | null, key: keyof TeamAttendanceView) =>
    cursor === null ? null : (
      <div>
        <Button asChild variant="secondary" size="sm">
          <Link href={teamAttendanceHref({ ...view, [key]: cursor })}>{t('team.nextPage')}</Link>
        </Button>
      </div>
    );

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <form onSubmit={choose} className="flex flex-col gap-3" aria-label={t('team.chooseLabel')}>
        <div className="grid max-w-3xl gap-4 sm:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="team-company" label={t('company')}>
              <Select name="company" defaultValue={String(view.company)}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {companies[id]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field id="team-date" label={t('day')} helper={t('dateHelper')}>
            <DateInput name="date" defaultValue={view.date} />
          </Field>
          <Field id="team-month" label={t('month')}>
            <Select name="month" defaultValue={view.month}>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div>
          <Button type="submit" variant="secondary">
            {t('show')}
          </Button>
        </div>
      </form>
      <FailureMessage
        failure={decide.failure ?? approve.failure ?? cancel.failure ?? selfie.failure}
      />
      <section className="flex flex-col gap-3" aria-labelledby="team-review">
        <h2 id="team-review" className="text-lg font-semibold">
          {t('team.reviewTitle')}
        </h2>
        <p className="text-muted-foreground max-w-prose text-sm">{t('team.reviewIntro')}</p>
        {decidable.length > 1 ? (
          <div>
            <Button
              variant="secondary"
              size="sm"
              pending={decide.pending}
              onClick={() => {
                accept(decidable);
              }}
            >
              {t('team.acceptAll')}
            </Button>
          </div>
        ) : null}
        <DataGrid
          caption={t('team.reviewCaption')}
          columns={reviewColumns}
          rows={review.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState message={t('team.nothingToReview')} />}
        />
        {more(review.nextCursor, 'reviewCursor')}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="team-requests">
        <h2 id="team-requests" className="text-lg font-semibold">
          {t('team.requestsTitle')}
        </h2>
        <DataGrid
          caption={t('team.requestsCaption')}
          columns={requestColumns}
          rows={requests.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState message={t('team.noRequests')} />}
        />
        {more(requests.nextCursor, 'requestCursor')}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="team-day">
        <h2 id="team-day" className="text-lg font-semibold">
          {t('team.dayTitle', { day: formatDate(day.date) })}
        </h2>
        <DataGrid
          caption={t('team.dayCaption')}
          columns={dayColumns}
          rows={day.rows}
          rowKey={(r) => r.employeeId}
          empty={<EmptyState message={t('team.nobody')} />}
        />
        {more(day.nextCursor, 'dayCursor')}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="team-month-title">
        <h2 id="team-month-title" className="text-lg font-semibold">
          {t('team.monthTitle', {
            month: months.find((m) => m.value === month.month)?.label ?? '',
          })}
        </h2>
        <DataGrid
          caption={t('team.monthCaption')}
          columns={monthColumns}
          rows={month.rows}
          rowKey={(r) => r.employeeId}
          empty={<EmptyState message={t('team.nobody')} />}
        />
        {more(month.nextCursor, 'monthCursor')}
      </section>
      {rejecting === undefined ? null : (
        <RejectDialog
          rejecting={rejecting}
          returnFocusTo={() => [rejectButtons.get(rejecting.key)]}
          onClose={() => {
            setRejecting(undefined);
          }}
          onSaved={() => {
            setRejecting(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Rejects check-ins, or turns a request down, always with a note the person sees. */
function RejectDialog({
  rejecting,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  rejecting: Rejecting;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.attendance.reject');
  const common = useTranslations('common');
  const checkIns = useCommand(reviewCheckIns);
  const request = useCommand(rejectRegularisation);
  const command = rejecting.kind === 'checkIns' ? checkIns : request;
  const [problem, setProblem] = useState(false);
  const name =
    rejecting.kind === 'checkIns'
      ? (rejecting.rows[0]?.employeeName ?? '')
      : rejecting.row.employeeName;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending) return;
    const note = formText(new FormData(e.currentTarget), 'note');
    if (note.length < ATTENDANCE_NOTE_MIN) {
      setProblem(true);
      return;
    }
    setProblem(false);
    if (rejecting.kind === 'checkIns') {
      checkIns.run(
        { eventIds: rejecting.rows.map((r) => r.id), decision: 'rejected', note },
        () => {
          toast.success(t('checkInsRejected'));
          onSaved();
        },
      );
    } else {
      request.run({ id: rejecting.row.id, note }, () => {
        toast.success(t('requestRejected'));
        onSaved();
      });
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {rejecting.kind === 'checkIns'
                ? t('checkInsTitle', { name })
                : t('requestTitle', { name, day: formatDate(rejecting.row.onDate) })}
            </DialogTitle>
            <DialogDescription>
              {rejecting.kind === 'checkIns' ? t('checkInsIntro') : t('requestIntro')}
            </DialogDescription>
          </DialogHeader>
          <Field
            id="reject-note"
            label={t('note')}
            helper={t('noteHelper')}
            error={problem ? t('noteMissing') : undefined}
          >
            <Textarea name="note" maxLength={ATTENDANCE_NOTE_MAX} />
          </Field>
          <FailureMessage failure={command.failure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" variant="danger" pending={command.pending}>
              {rejecting.kind === 'checkIns' ? t('rejectSubmit') : t('turnDownSubmit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
