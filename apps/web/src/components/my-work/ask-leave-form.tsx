'use client';

import type {
  DaysOffDto,
  LeaveBalanceDto,
  LeavePreviewDto,
  NamedChoiceDto,
} from '@shakti/contracts';
import { Button, DateInput, EmptyState, Field, Textarea, toast } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { readLeavePreview, requestLeave } from '../../actions/hr';
import { dayWithName, monthName, monthOfDay } from '../../screens/calendar-days';
import { anyOf } from '../../screens/goes-to';
import { MY_LEAVE_HREF } from '../../screens/my-work';
import { MonthCalendar, MonthSteps } from '../hr/month-calendar';
import { useFieldFailure } from '../screens/failure';
import { FormFailure } from '../screens/form-failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useStillShown } from '../screens/use-still-shown';
import { FormPage } from '../shell/form-page';

const FORM = 'ask-leave';
const NOTE_MAX = 500;

/** One company whose staff list has the person, with what they may ask for there. */
export interface LeaveRecord {
  employeeId: string;
  company: string;
  kinds: readonly NamedChoiceDto[];
  balances: readonly LeaveBalanceDto[];
  daysOff: DaysOffDto['days'];
  /** Who decides their leave there now, by name. */
  goesTo: readonly string[];
}

/**
 * Ask for leave (`hr.leave.request`; docs/runs/phase7/vs-people.md point 14): the kind, the days
 * chosen on a calendar or typed, and a note. Before it is sent it says the working days it takes
 * and what is then left, counted by the server as the command counts them; more than is left is
 * said and not refused.
 */
export function AskLeaveForm({
  records,
  today,
  first,
  last,
}: {
  records: readonly [LeaveRecord, ...LeaveRecord[]];
  today: string;
  /** The first and the last day the calendar offers; a day farther away is typed. */
  first: string;
  last: string;
}) {
  const t = useTranslations('myWork.leave.ask');
  const words = useTranslations('myWork');
  const common = useTranslations('common');
  const router = useRouter();
  const stillShown = useStillShown();
  const [record, setRecord] = useState(records[0]);
  const [kind, setKind] = useState(record.kinds[0]?.id);
  const [days, setDays] = useState<{ from?: string | undefined; to?: string | undefined }>({});
  // Counts the days picked on the calendar, which the two boxes then show afresh.
  const [picks, setPicks] = useState(0);
  const [half, setHalf] = useState({ from: false, to: false });
  const [month, setMonth] = useState(monthOfDay(today));
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const { run, pending, failure } = useCommand(requestLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, ['fromDate', 'toDate', 'note']);
  const { from, to } = days;
  const changes = [from ?? to, note.trim() === '' ? undefined : note].filter(Boolean).length;
  const guard = useLeaveGuard(changes > 0);

  const whole = from !== undefined && to !== undefined && from <= to;
  const preview = usePreview(
    whole && kind !== undefined
      ? { employeeId: record.employeeId, leaveTypeId: kind, fromDate: from, toDate: to }
      : undefined,
  );
  const noWork = preview.answer?.days === 0;
  const held = preview.answer?.overlaps ?? null;
  const spanOf = (one: string, other: string) =>
    one === other
      ? dayWithName(one)
      : t('span', { from: dayWithName(one), to: dayWithName(other) });
  const problem = !whole
    ? half.from || half.to
      ? t('dateWrong')
      : from === undefined || to === undefined
        ? t('noDays')
        : t('backwards')
    : held !== null
      ? t('overlaps', { state: held.state, span: spanOf(held.fromDate, held.toDate) })
      : noWork
        ? t('noWork')
        : undefined;

  /** The first day, then the last; a day before the first, or a third one, starts anew. */
  function choose(day: string) {
    const start = from === undefined || day < from || from !== to;
    setDays(start ? { from: day, to: day } : { from, to: day });
    setHalf({ from: false, to: false });
    setPicks((n) => n + 1);
  }

  function type(name: 'from' | 'to', day: string | undefined, text: string) {
    setDays((before) => ({ ...before, [name]: day }));
    setHalf((before) => ({ ...before, [name]: day === undefined && text !== '' }));
    if (day !== undefined && first <= day && day <= last) setMonth(monthOfDay(day));
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setTried(true);
    if (problem !== undefined || kind === undefined || from === undefined || to === undefined) {
      document.getElementById('leave-from')?.focus();
      return;
    }
    const text = note.trim();
    run(
      {
        employeeId: record.employeeId,
        leaveTypeId: kind,
        fromDate: from,
        toDate: to,
        note: text === '' ? null : text,
      },
      (asked) => {
        toast.success(t('saved', { days: asked.days }));
        if (stillShown()) router.push(MY_LEAVE_HREF);
        router.refresh();
      },
    );
  }

  const { kinds, balances } = record;
  const kindName = kinds.find((k) => k.id === kind)?.name ?? '';
  const off = Object.fromEntries(
    record.daysOff.map((d) => [
      d.date,
      { tone: 'off' as const, spoken: t(d.kind === 'holiday' ? 'holiday' : 'dayOff') },
    ]),
  );
  return (
    <FormPage
      title={t('title')}
      back={{ href: MY_LEAVE_HREF, label: words('yourLeave') }}
      changes={changes}
      note={
        record.goesTo.length === 0
          ? t('goesToNobody')
          : t('goesTo', { names: anyOf(record.goesTo) })
      }
      cancel={
        <Button asChild variant="secondary">
          <Link href={MY_LEAVE_HREF}>{common('cancel')}</Link>
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={pending} disabled={kinds.length === 0}>
          {preview.answer === undefined || preview.answer.days === 0
            ? t('submit')
            : t('submitDays', { count: preview.answer.days })}
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-5">
        {records.length > 1 ? (
          <RadioField
            legend={t('whichCompany')}
            name="record"
            look="chips"
            value={record.employeeId}
            onValueChange={(id) => {
              const next = records.find((r) => r.employeeId === id);
              if (next === undefined) return;
              setRecord(next);
              setKind(next.kinds[0]?.id);
            }}
            options={records.map((r) => ({ value: r.employeeId, label: r.company }))}
          />
        ) : null}
        {kinds.length === 0 ? (
          <EmptyState title={t('noKindsTitle')} message={t('noKindsNote')} />
        ) : (
          <>
            <RadioField
              legend={t('which')}
              name="kind"
              look="chips"
              value={kind}
              onValueChange={setKind}
              options={kinds.map((k) => ({
                value: k.id,
                label: t('chip', {
                  type: k.name,
                  count: balances.find((b) => b.leaveTypeId === k.id)?.days ?? 0,
                }),
              }))}
            />
            <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby="leave-days-help">
              <legend className="text-text-muted text-body mb-1.5 font-medium">{t('days')}</legend>
              <p id="leave-days-help" className="text-text-subtle text-caption">
                {t('daysHelp')}
              </p>
              <div className="border-border flex w-full max-w-sm flex-col gap-2 rounded-xl border p-3">
                <div className="self-center">
                  <MonthSteps
                    month={month}
                    first={monthOfDay(first)}
                    last={monthOfDay(last)}
                    words={{ before: t('steps.before'), after: t('steps.after') }}
                    onStep={setMonth}
                  />
                </div>
                <MonthCalendar
                  month={month}
                  label={t('calendar', { month: monthName(month) })}
                  marks={off}
                  today={today}
                  first={first}
                  last={last}
                  chosen={
                    from !== undefined && to !== undefined && from <= to ? { from, to } : undefined
                  }
                  onChoose={choose}
                />
              </div>
              <div className="grid max-w-sm grid-cols-2 gap-4">
                <Field
                  id="leave-from"
                  label={t('from')}
                  helper={t('dateHelper')}
                  error={fieldError('fromDate')}
                >
                  <DateInput
                    key={`from-${String(picks)}`}
                    {...(from === undefined ? {} : { defaultValue: from })}
                    onValueChange={(day, text) => {
                      type('from', day, text);
                    }}
                  />
                </Field>
                <Field
                  id="leave-to"
                  label={t('to')}
                  helper={t('dateHelper')}
                  error={fieldError('toDate')}
                >
                  <DateInput
                    key={`to-${String(picks)}`}
                    {...(to === undefined ? {} : { defaultValue: to })}
                    onValueChange={(day, text) => {
                      type('to', day, text);
                    }}
                  />
                </Field>
              </div>
            </fieldset>
            <div role="status" className="flex max-w-form flex-col gap-1">
              {problem !== undefined ? (
                tried || whole || (from !== undefined && to !== undefined) ? (
                  <p className="text-danger">{problem}</p>
                ) : null
              ) : preview.answer !== undefined && from !== undefined && to !== undefined ? (
                <Counted answer={preview.answer} span={spanOf(from, to)} kind={kindName} />
              ) : (
                <p className="text-text-muted">{t(preview.failed ? 'notCounted' : 'counting')}</p>
              )}
            </div>
            <Field
              id="leave-note"
              label={t('note')}
              helper={t('noteHelper')}
              error={fieldError('note')}
            >
              <Textarea
                name="note"
                rows={2}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(event) => {
                  setNote(event.currentTarget.value);
                }}
              />
            </Field>
          </>
        )}
        <FormFailure failure={formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}

/** What the leave takes, and what of its kind is then left. */
function Counted({ answer, span, kind }: { answer: LeavePreviewDto; span: string; kind: string }) {
  const t = useTranslations('myWork.leave.ask');
  const { days, balance, leftAfter, waitingDays } = answer;
  return (
    <>
      <p>
        {t.rich('count', {
          count: days,
          span,
          b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
        })}{' '}
        {leftAfter < 0
          ? t('below', { over: Math.abs(leftAfter) })
          : t('then', { after: leftAfter, balance, type: kind })}
      </p>
      {waitingDays === 0 ? null : (
        <p className="text-text-muted">{t('waits', { count: waitingDays })}</p>
      )}
    </>
  );
}

interface Asked {
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
}

/** The server's count for the leave as it stands in the form; the last answer asked for wins. */
function usePreview(asked: Asked | undefined): {
  answer: LeavePreviewDto | undefined;
  failed: boolean;
} {
  const key = asked === undefined ? undefined : Object.values(asked).join('/');
  const [got, setGot] = useState<{ key: string; answer: LeavePreviewDto }>();
  const { load, failure } = useQuery<LeavePreviewDto>(key);
  const latest = useRef(asked);
  useEffect(() => {
    latest.current = asked;
  });
  useEffect(() => {
    if (key === undefined) return undefined;
    const timer = setTimeout(() => {
      const input = latest.current;
      load(
        () => readLeavePreview(input),
        (answer) => {
          setGot({ key, answer });
        },
      );
    }, 200);
    return () => {
      clearTimeout(timer);
    };
  }, [key, load]);
  return {
    answer: got !== undefined && got.key === key ? got.answer : undefined,
    failed: failure !== undefined,
  };
}
