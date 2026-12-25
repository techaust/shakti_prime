'use client';

import type {
  AsReadChange,
  ChangedMeanwhile,
  CorrectedDayTimes,
  MoneyChangeDto,
  ReceiptMovedOnDto,
  ScheduleConflictDto,
  SentWith,
} from '@shakti/contracts';
import { useCallback, useRef, useState, useTransition } from 'react';
import type { ActionResult, FieldProblem } from '../../actions/result';
import { lookIfChanged, useInView, useOpenedFor } from './opened-for';
import { settle } from './settle';

/** A failed answer as a form shows it: the catalogue key, the reference and the field. */
export interface CommandFailure {
  error: string;
  /** The sentence itself, when the server's page brought it (`firstFailure()`). */
  sentence?: string | undefined;
  reference?: string | undefined;
  field?: string | undefined;
  /** The other fields that are wrong too, for a form that marks them all (`useEveryFieldFailure()`). */
  others?: readonly FieldProblem[] | undefined;
  /** How many people, leads or tasks stand in the way, when the refusal counted them. */
  count?: number | undefined;
  /** Who holds what was asked for, when the refusal named them. */
  name?: string | undefined;
  /** The serial number the refusal is about, one the person scanned or typed. */
  serialNo?: string | undefined;
  /** Who changed the setting since its form was opened, and what (`FormFailure` says it). */
  changed?: ChangedMeanwhile | undefined;
  /** The clashes a visit's or a crew's save was refused for. */
  conflicts?: ScheduleConflictDto[] | undefined;
  /** When the day would start and end, of a correction refused for them. */
  dayTimes?: CorrectedDayTimes | undefined;
  /** What changed since the page was read, when the press was refused for it (`useAsRead()`). */
  asRead?: AsReadChange | undefined;
  /** What moved in a sum of money since the page was read, when the act was refused for that. */
  moneyChanged?: MoneyChangeDto | undefined;
  /** The movement in the way of a receipt that was to be taken back. */
  movedOn?: ReceiptMovedOnDto | undefined;
  /** Counts failures, so the alert is announced again after another failed try (AUDIT M50). */
  attempt: number;
}

/** The idempotency key a form sends (docs/06-api.md §1), and the form it was made for. */
export interface FormKey {
  form: string | undefined;
  key: string;
}

/**
 * The key for the next send of `form`: the last key while the form is the same and not yet saved,
 * so a double press or a retry after a lost answer acts once; a new key for another form (another
 * lead in one workspace) or after a save (`last` is then undefined).
 */
export function formKeyFor(
  last: FormKey | undefined,
  form: string | undefined,
  fresh: () => string,
): FormKey {
  return last !== undefined && last.form === form ? last : { form, key: fresh() };
}

/**
 * What the page does by itself about a refused answer. It looks which company is in view when another
 * tab changed it meanwhile (`lookIfChanged()`), and leaves for sign-in when the answer says the person's sign-in has ended (`signInAfter()`). The way
 * back is worked out by code fetched at that moment, as every page with a form would carry it; if
 * it does not come, the person signs in without one.
 */
export function leaveIfSignedOut(error: string): void {
  lookIfChanged(error);
  if (error !== 'unauthorized') return;
  void import('./sign-in-after')
    .then(
      (m) => m.signInFromHere(),
      () => '/sign-in?reason=session_ended',
    )
    .then((address) => {
      window.location.assign(address);
    });
}

/**
 * The key for a run with `input` (its serialised details): the form's key, unless another run of
 * the same hook still waits for its answer under that key with other details (a second row's
 * button pressed while the first row's is in flight). That run gets a key of its own, so two
 * inputs never claim one key and the second is not refused as a mismatch (WEB-5). The same
 * details again (a double press) keep the key and act once.
 */
export function runKeyFor(
  last: FormKey | undefined,
  form: string | undefined,
  input: string,
  inFlight: ReadonlyMap<string, string>,
  fresh: () => string,
): FormKey {
  const key = formKeyFor(last, form, fresh);
  for (const [details, flying] of inFlight) {
    if (flying === key.key && details !== input) return { form, key: fresh() };
  }
  return key;
}

/** An input's details, to tell a double press from another row's run. */
function detailsOf(input: unknown): string {
  try {
    // `undefined` as `null`, so the answer is always text.
    return JSON.stringify(input ?? null);
  } catch {
    return '';
  }
}

/**
 * An action's second argument: the form's key, with the companies the form was opened for on a
 * screen of the BOS, so that a company chosen in another tab meanwhile is not saved into
 * (docs/07-security.md §3.1).
 */
export function sentWith(key: string, openedFor: readonly number[]): SentWith | string {
  return openedFor.length === 0 ? key : { key, openedFor: [...openedFor] };
}

/**
 * `sentWith()` for a write that a screen sends without `useCommand()` (an upload, the opening of a
 * paper): a key of its own each time, or the one a screen of many presses keeps for each, and the
 * companies the screen was opened for.
 */
export function useSentWith(): (key?: string) => SentWith | string {
  const openedFor = useOpenedFor();
  return useCallback((key) => sentWith(key ?? crypto.randomUUID(), openedFor), [openedFor]);
}

/** The key of what `sentWith()` made, for what looks for a press by it. */
export const keyOf = (sent: unknown): string =>
  typeof sent === 'object' && sent !== null && 'key' in sent
    ? String(sent.key)
    : typeof sent === 'string'
      ? sent
      : crypto.randomUUID();

/**
 * Runs a command action from a form or a confirmation (docs/06-api.md §1): one idempotency key per
 * rendered form, sent as the action's second argument (`sentWith()`), so a double press or a retry after a lost
 * answer acts once. A form is rendered afresh (a dialog opens again, a page loads) for the next
 * change, which gives it a new key; after a failure the key stays, because nothing was stored. A
 * screen that shows one form after another without rendering it afresh (the calling workspace's
 * leads) names the form it shows in `form`: another form gets a new key and none of the last
 * one's failure. A screen that acts on one of several things (the Co-pilot's suggestions) names the
 * thing in a run's `subject`, which gives each a key of its own. `onFailed` is told of a failure as
 * it lands, whichever form shows by then. A call whose answer never arrives is shown as a
 * sentence too (`settle()`), not the error boundary.
 */
export function useCommand<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
  form?: string,
) {
  const sent = useRef<FormKey | undefined>(undefined);
  // The runs waiting for their answer: their details and the key each was sent with.
  const inFlight = useRef(new Map<string, string>());
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState<{ form: string | undefined; failure: CommandFailure }>();
  const attempts = useRef(0);
  const openedFor = useOpenedFor();

  const run = useCallback(
    (
      input: I,
      onDone: (data: T) => void,
      {
        subject,
        onFailed,
      }: { subject?: string; onFailed?: (failure: CommandFailure) => void } = {},
    ) => {
      const details = detailsOf(input);
      const current = runKeyFor(
        sent.current,
        subject === undefined ? form : `${form ?? ''}:${subject}`,
        details,
        inFlight.current,
        () => crypto.randomUUID(),
      );
      sent.current = current;
      inFlight.current.set(details, current.key);
      startTransition(async () => {
        const result = await settle(() => action(input, sentWith(current.key, openedFor)));
        if (inFlight.current.get(details) === current.key) inFlight.current.delete(details);
        if (result.ok) {
          setFailed(undefined);
          if (sent.current === current) sent.current = undefined;
          onDone(result.data);
          return;
        }
        // It was looked for and is not there (`usePress()`): the next send is another press.
        if (result.error === 'answer_not_saved' && sent.current === current) {
          sent.current = undefined;
        }
        leaveIfSignedOut(result.error);
        const failure: CommandFailure = { ...result, attempt: (attempts.current += 1) };
        setFailed({ form, failure });
        onFailed?.(failure);
      });
    },
    [action, form, openedFor],
  );

  /** The last send is settled elsewhere: its failure goes, and the next one is another press. */
  const forget = useCallback(() => {
    sent.current = undefined;
    setFailed(undefined);
  }, []);

  return { run, forget, pending, failure: failed?.form === form ? failed?.failure : undefined };
}

/**
 * Reads for a list of the page: an answer read with other companies in view than the frame names is
 * no answer for it, but the same as a refusal for the company, after which the tab looks. So a list
 * never goes on with another company's rows, whichever way it reads on.
 */
export function useReadHere() {
  const here = useInView();
  return useCallback(
    async <T>(read: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
      const result = await settle(read);
      return result.ok && here !== '' && (result.inView ?? here) !== here
        ? { ok: false, error: 'company_changed' }
        : result;
    },
    [here],
  );
}

/**
 * A read action's answer for a client list: the data, or the failure to show in place of it. A
 * list never throws to the screen, because Next.js masks thrown errors in production. `form` names
 * what the read is of where the screen shows one after another (a lead), as in `useCommand`: a
 * failure is shown only under its own.
 */
export function useQuery<T>(form?: string) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState<{ form: string | undefined; failure: CommandFailure }>();
  const readHere = useReadHere();
  const load = useCallback(
    (read: () => Promise<ActionResult<T>>, onDone: (data: T) => void) => {
      startTransition(async () => {
        const result = await readHere(read);
        if (result.ok) {
          setFailed(undefined);
          onDone(result.data);
          return;
        }
        leaveIfSignedOut(result.error);
        setFailed((previous) => ({
          form,
          failure: {
            error: result.error,
            reference: result.reference,
            field: result.field,
            count: result.count,
            name: result.name,
            asRead: result.asRead,
            serialNo: result.serialNo,
            attempt: (previous?.failure.attempt ?? 0) + 1,
          },
        }));
      });
    },
    [form, readHere],
  );
  return { load, pending, failure: failed?.form === form ? failed?.failure : undefined };
}
