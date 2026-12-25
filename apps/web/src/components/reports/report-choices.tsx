'use client';

import type { ReportPeriodChoice } from '@shakti/contracts';
import { Button, DateInput, Field, Select, toast, useDeferredPart } from '@shakti/ui';
import { NeedsYouIcon, OpenDownIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { reportAddress, type Chosen } from '../../screens/report-choices';

/** One choice from a list: the company, the business line, a hub. */
export interface ReportSelect {
  /** Its name in the address. */
  param: string;
  label: string;
  options: readonly { value: string; label: string }[];
  /** It stands before the dates, as whose figures they are does. */
  first?: boolean;
}

/** The period of a report that has one. */
export interface ReportPeriodChoices {
  legend: string;
  options: readonly { value: ReportPeriodChoice; label: string }[];
  fromLabel: string;
  toLabel: string;
  helper: string;
  /** The days the report covers now, which "Choose dates" begins with. */
  days: { from: string; to: string };
  /** The dates in words, for the one line a phone shows. */
  daysText: string;
  /** Said of a date that is no date. */
  notADate: string;
  /** What is wrong with the dates of the address, and the box to change. */
  problem?: { at: 'from' | 'to'; text: string } | undefined;
}

export interface ReportChoicesProps {
  /** The report's own address. */
  path: string;
  /** Everything the address chooses now, the tab too. */
  chosen: Chosen;
  selects: readonly ReportSelect[];
  period?: ReportPeriodChoices | undefined;
  words: { label: string; close: string; done: string; failed: string; offline: string };
}

const openSheet = () => import('./report-choices-sheet').then((m) => m.ReportChoicesSheet);

/**
 * What a report shows, in one row (docs/08-design-system.md §6): whose figures, which days, and the
 * report's other choices. Each applies at once and stands in the address, so the way back and a
 * sent link keep them. On a phone the row is one line that opens a sheet, so that the first figure
 * is on the first screen.
 */
export function ReportChoices(props: ReportChoicesProps) {
  const { path, chosen, selects, period, words } = props;
  const router = useRouter();
  const [, start] = useTransition();
  // A choice shows at once and holds until its page has come. The next one is added to it, so two
  // quick ones never undo each other, and one taken back is taken back.
  const [shown, setShown] = useOptimistic(chosen);
  const ask = (change: Chosen) => {
    // With no signal the browser would leave the page for its own error; the figures stay instead.
    if (!navigator.onLine) {
      toast.error(words.offline);
      return;
    }
    const next = { ...shown, ...change };
    start(() => {
      setShown(next);
      router.replace(reportAddress(path, next), { scroll: false });
    });
  };
  const Sheet = useDeferredPart(openSheet);
  const [open, setOpen] = useState(false);
  const [Part, setPart] = useState<Awaited<ReturnType<typeof openSheet>>>();
  const opener = useRef<HTMLButtonElement>(null);
  const line = [
    ...(period === undefined
      ? []
      : [
          shown.period === 'dates'
            ? period.daysText
            : (period.options.find((o) => o.value === shown.period)?.label ?? ''),
        ]),
    ...selects.map(
      (select) =>
        select.options.find((o) => o.value === (shown[select.param] ?? ''))?.label ?? select.label,
    ),
  ];
  const wrong = period?.problem;
  return (
    <div role="group" aria-label={words.label} className="flex min-w-0 flex-col gap-3">
      <div className="max-md:hidden">
        <Choices shown={shown} selects={selects} period={period} ask={ask} />
      </div>
      <div className="md:hidden">
        <Button
          ref={opener}
          variant="secondary"
          pending={Sheet.pending}
          aria-haspopup="dialog"
          aria-expanded={open}
          onPointerEnter={Sheet.preload}
          onClick={() => {
            const here = opener.current;
            Sheet.request(
              here === null ? [] : [here],
              (part) => {
                setPart(() => part);
                setOpen(true);
              },
              () => {
                toast.error(words.failed);
              },
            );
          }}
          // The words fill the button, so that its arrow stands at the end of the line.
          className="w-full text-left whitespace-normal max-md:h-auto max-md:min-h-control-phone max-md:py-2 [&>span]:w-full [&>span]:justify-between"
        >
          <span className="min-w-0 grow break-words">{line.join(', ')}</span>
          <OpenDownIcon aria-hidden className="shrink-0" />
        </Button>
        {/* Beside the closed line too, since a sent link may open with it. */}
        {wrong === undefined || open ? null : <Wrong className="pt-1.5">{wrong.text}</Wrong>}
        {Part === undefined ? null : (
          <Part
            open={open}
            onOpenChange={setOpen}
            title={words.label}
            closeLabel={words.close}
            doneLabel={words.done}
            returnFocusTo={() => [opener.current]}
          >
            <Choices shown={shown} selects={selects} period={period} ask={ask} />
          </Part>
        )}
      </div>
    </div>
  );
}

/** What is wrong with the dates: a sign and a sentence, read out as it comes. */
function Wrong({
  id,
  className = '',
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p id={id} role="alert" className={`text-danger flex items-start gap-1.5 ${className}`}>
      <NeedsYouIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

interface ChoicesProps {
  shown: Chosen;
  selects: readonly ReportSelect[];
  period: ReportPeriodChoices | undefined;
  ask: (change: Chosen) => void;
}

/** The choices themselves: in a row on a page, one under another in a phone's sheet. */
function Choices({ shown, selects, period, ask }: ChoicesProps) {
  const id = useId();
  const pick = (select: ReportSelect) => (
    <span key={select.param} className="flex w-full md:w-auto md:max-w-56">
      <Select
        aria-label={select.label}
        value={shown[select.param] ?? ''}
        onChange={(event) => {
          ask({ [select.param]: event.target.value });
        }}
      >
        {select.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </span>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 gap-2 max-md:flex-col md:flex-wrap md:items-center">
        {selects.filter((select) => select.first === true).map(pick)}
        {period === undefined ? null : (
          <RadioField
            legend={period.legend}
            legendHidden
            look="chips"
            name={`${id}-period`}
            value={shown.period as ReportPeriodChoice}
            options={period.options}
            onValueChange={(value) => {
              // Its own dates begin with the days on the page, so nothing moves until one changes.
              ask(value === 'dates' ? { period: value, ...period.days } : { period: value });
            }}
          />
        )}
        {selects.filter((select) => select.first !== true).map(pick)}
      </div>
      {period !== undefined && shown.period === 'dates' ? (
        <Dates period={period} from={shown.from ?? ''} to={shown.to ?? ''} ask={ask} />
      ) : null}
    </div>
  );
}

/**
 * The two dates. A date applies as soon as it is whole, which the line under them says beforehand;
 * a pair the report cannot take is told beside the dates, and the cursor goes to the one to change.
 */
function Dates({
  period,
  from,
  to,
  ask,
}: {
  period: ReportPeriodChoices;
  from: string;
  to: string;
  ask: (change: Chosen) => void;
}) {
  const id = useId();
  const message = `${id}-message`;
  const helper = `${id}-helper`;
  const [typed, setTyped] = useState({ from, to });
  const [notADate, setNotADate] = useState<'from' | 'to'>();
  // The way back, or another choice, changed the dates: the boxes follow.
  const [seen, setSeen] = useState({ from, to, made: 0 });
  if (seen.from !== from || seen.to !== to) {
    const mine = typed.from === from && typed.to === to;
    setSeen({ from, to, made: mine ? seen.made : seen.made + 1 });
    if (!mine) {
      setTyped({ from, to });
      setNotADate(undefined);
    }
  }
  const wrong = notADate === undefined ? period.problem : undefined;
  const at = notADate ?? wrong?.at;
  const place = wrong?.at;
  const said = wrong?.text;
  useEffect(() => {
    if (place !== undefined && said !== undefined) {
      document.getElementById(`${id}-${place}`)?.focus();
    }
  }, [id, place, said]);
  const box = (name: 'from' | 'to', label: string) => (
    <Field id={`${id}-${name}`} label={label} className="w-44 max-md:w-full">
      <DateInput
        key={`${name}-${String(seen.made)}`}
        defaultValue={typed[name]}
        invalid={at === name ? true : undefined}
        aria-describedby={at === name ? `${message} ${helper}` : helper}
        onValueChange={(iso, text) => {
          if (iso === undefined) {
            setNotADate(text.length === 10 ? name : undefined);
            return;
          }
          setNotADate(undefined);
          const next = { ...typed, [name]: iso };
          setTyped(next);
          if (next.from !== from || next.to !== to) ask({ period: 'dates', ...next });
        }}
      />
    </Field>
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex gap-3 max-md:flex-col md:flex-wrap">
        {box('from', period.fromLabel)}
        {box('to', period.toLabel)}
      </div>
      {at === undefined ? null : (
        <Wrong id={message}>{notADate === undefined ? said : period.notADate}</Wrong>
      )}
      <p id={helper} className="text-text-muted text-body-dense">
        {period.helper}
      </p>
    </div>
  );
}
