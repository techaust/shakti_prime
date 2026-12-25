'use client';

import type {
  AttendanceDayDto,
  MyAttendanceMonthDto,
  RegularisationRowDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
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
import { cancelRegularisation, requestRegularisation } from '../../actions/attendance';
import { canAskToCorrect, instantOf, myAttendanceHref } from '../../screens/attendance';
import { ATTENDANCE_NOTE_MAX, ATTENDANCE_NOTE_MIN } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import {
  DayStatus,
  RegularisationState,
  timeText,
  useMarksText,
  useWorkedText,
} from './attendance-text';

export interface MonthChoice {
  value: string;
  label: string;
}

/**
 * My attendance (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): the caller's month day by
 * day, each as the server decided it, with its totals; asking to correct a past working day with
 * the times and a reason; and the caller's requests, a page at a time, with Take back while one
 * waits.
 */
export function MyAttendanceScreen({
  screen,
  requests,
  requestsNext,
  months,
  companies,
}: {
  screen: MyAttendanceMonthDto;
  requests: readonly RegularisationRowDto[];
  /** The cursor of the next page of the caller's requests, or null on the last. */
  requestsNext: string | null;
  months: readonly MonthChoice[];
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('hr.attendance');
  const router = useRouter();
  const marksText = useMarksText();
  const workedText = useWorkedText();
  const cancel = useCommand(cancelRegularisation);
  const askButtons = useFocusTargets<string>();
  const [asking, setAsking] = useState<AttendanceDayDto | undefined>();
  const record = screen.employeeId ?? undefined;

  function choose(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const chosen = formText(form, 'record');
    router.push(
      myAttendanceHref(formText(form, 'month') || screen.month, chosen === '' ? record : chosen),
    );
  }

  const days: DataGridColumn<AttendanceDayDto>[] = [
    { id: 'date', header: t('columns.date'), primary: true, cell: (d) => formatDate(d.date) },
    { id: 'status', header: t('columns.status'), cell: (d) => <DayStatus status={d.status} /> },
    { id: 'marks', header: t('columns.marks'), cell: (d) => marksText(d.marks) },
    { id: 'in', header: t('columns.firstIn'), cell: (d) => timeText(d.firstInAt) },
    { id: 'out', header: t('columns.lastOut'), cell: (d) => timeText(d.lastOutAt) },
    {
      id: 'worked',
      header: t('columns.worked'),
      numeric: true,
      cell: (d) => workedText(d.minutesWorked),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (d) =>
        d.waitingRegularisationId !== null ? (
          <span className="text-muted-foreground text-sm">{t('mine.waiting')}</span>
        ) : canAskToCorrect(d, screen.today) ? (
          <Button
            ref={askButtons.ref(d.date)}
            variant="secondary"
            size="sm"
            aria-label={t('mine.askLabel', { day: formatDate(d.date) })}
            onClick={() => {
              setAsking(d);
            }}
          >
            {t('mine.askToCorrect')}
          </Button>
        ) : null,
    },
  ];

  const asked: DataGridColumn<RegularisationRowDto>[] = [
    { id: 'day', header: t('columns.date'), primary: true, cell: (r) => formatDate(r.onDate) },
    { id: 'in', header: t('columns.checkIn'), cell: (r) => timeText(r.checkInAt) },
    { id: 'out', header: t('columns.checkOut'), cell: (r) => timeText(r.checkOutAt) },
    { id: 'reason', header: t('columns.reason'), cell: (r) => r.reason },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) => <RegularisationState state={r.state} />,
    },
    { id: 'note', header: t('columns.decisionNote'), cell: (r) => r.decisionNote ?? '' },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (r) =>
        r.state === 'requested' && r.askedByMe ? (
          <Button
            variant="ghost"
            size="sm"
            pending={cancel.pending}
            aria-label={t('mine.takeBackLabel', { day: formatDate(r.onDate) })}
            onClick={() => {
              cancel.run({ id: r.id }, () => {
                toast.success(t('mine.takenBack'));
                router.refresh();
              });
            }}
          >
            {t('mine.takeBack')}
          </Button>
        ) : null,
    },
  ];

  const totals = screen.totals;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <p className="text-muted-foreground max-w-prose text-sm">{t('mine.photoNote')}</p>
      <form onSubmit={choose} className="flex flex-col gap-3" aria-label={t('mine.chooseLabel')}>
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <Field id="attendance-month" label={t('month')}>
            <Select name="month" defaultValue={screen.month}>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
          {screen.records.length > 1 ? (
            <Field id="attendance-record" label={t('company')}>
              <Select name="record" defaultValue={record}>
                {screen.records.map((r) => (
                  <option key={r.employeeId} value={r.employeeId}>
                    {companies[r.entityId] ?? ''}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        <div>
          <Button type="submit" variant="secondary">
            {t('show')}
          </Button>
        </div>
      </form>
      {screen.employeeId === null ? (
        <EmptyState message={t('mine.noRecord')} />
      ) : (
        <>
          {totals === null ? null : (
            <ul className="flex flex-wrap gap-2" aria-label={t('totals.label')}>
              {(
                [
                  ['daysPresent', totals.daysPresent],
                  ['late', totals.late],
                  ['halfDays', totals.halfDays],
                  ['absent', totals.absent],
                  ['onLeave', totals.onLeave],
                  ['holidays', totals.holidays],
                  ['weeklyOff', totals.weeklyOff],
                  ['waitingReview', totals.waitingReview],
                ] as const
              ).map(([key, count]) => (
                <li key={key} className="border-border rounded-lg border px-3 py-2 text-sm">
                  {t(`totals.${key}`, { count })}
                </li>
              ))}
            </ul>
          )}
          <FailureMessage failure={cancel.failure} />
          <DataGrid
            caption={t('mine.daysCaption')}
            columns={days}
            rows={screen.days}
            rowKey={(d) => d.date}
            empty={<EmptyState message={t('mine.noDays')} />}
          />
          <section className="flex flex-col gap-3" aria-labelledby="attendance-requests">
            <h2 id="attendance-requests" className="text-lg font-semibold">
              {t('mine.requestsTitle')}
            </h2>
            <DataGrid
              caption={t('mine.requestsCaption')}
              columns={asked}
              rows={requests}
              rowKey={(r) => r.id}
              empty={<EmptyState message={t('mine.noRequests')} />}
            />
            {requestsNext === null ? null : (
              <div>
                <Button asChild variant="secondary" size="sm">
                  <Link href={myAttendanceHref(screen.month, record, requestsNext)}>
                    {t('mine.nextPage')}
                  </Link>
                </Button>
              </div>
            )}
          </section>
        </>
      )}
      {asking === undefined || screen.employeeId === null ? null : (
        <AskDialog
          employeeId={screen.employeeId}
          day={asking}
          returnFocusTo={() => [askButtons.get(asking.date)]}
          onClose={() => {
            setAsking(undefined);
          }}
          onSaved={() => {
            setAsking(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Asks to correct one day: the check-in or check-out time it should have had, and why. */
function AskDialog({
  employeeId,
  day,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  employeeId: string;
  day: AttendanceDayDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.attendance.ask');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(requestRegularisation);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'checkInAt',
    'checkOutAt',
    'reason',
  ]);
  const [problem, setProblem] = useState<'times' | 'reason' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const inTime = formText(data, 'checkIn');
    const outTime = formText(data, 'checkOut');
    const reason = formText(data, 'reason');
    const checkInAt = inTime === '' ? null : instantOf(day.date, inTime);
    // A check-out earlier than the check-in is after midnight, on the next day.
    const checkOutAt =
      outTime === '' ? null : instantOf(day.date, outTime, inTime !== '' && outTime < inTime);
    if (
      checkInAt === undefined ||
      checkOutAt === undefined ||
      (checkInAt === null && checkOutAt === null)
    ) {
      setProblem('times');
      return;
    }
    if (reason.length < ATTENDANCE_NOTE_MIN) {
      setProblem('reason');
      return;
    }
    setProblem(undefined);
    run({ employeeId, onDate: day.date, checkInAt, checkOutAt, reason }, () => {
      toast.success(t('saved'));
      onSaved();
    });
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
            <DialogTitle>{t('title', { day: formatDate(day.date) })}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="ask-check-in"
              label={t('checkIn')}
              helper={t('timeHelper')}
              error={problem === 'times' ? t('timesMissing') : fieldError('checkInAt')}
            >
              <Input name="checkIn" type="time" />
            </Field>
            <Field
              id="ask-check-out"
              label={t('checkOut')}
              helper={t('checkOutHelper')}
              error={fieldError('checkOutAt')}
            >
              <Input name="checkOut" type="time" />
            </Field>
          </div>
          <Field
            id="ask-reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={problem === 'reason' ? t('reasonMissing') : fieldError('reason')}
          >
            <Textarea name="reason" maxLength={ATTENDANCE_NOTE_MAX} />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
