'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import type { SetPasswordState } from '../../actions/auth';
import { robotCheckAnswer } from './robot-check-wait';
import { settleForm } from './settle-form';

/** The field the widget fills in the form that holds it, which the server reads. */
const ANSWER_FIELD = 'cf-turnstile-response';

/** What the check's own part of the page needs (`TurnstileWidget`). */
export interface RobotCheck {
  container: RefObject<HTMLDivElement | null>;
  /** The check has taken so long that it may be waiting for the person. */
  slow: boolean;
}

/**
 * Whether a click or a step back takes the person from this page. The app's own links hold the
 * click back and load the next page themselves, while this one still stands.
 */
function leaves(event: Event, pathname: string): boolean {
  if (event.type === 'popstate') return window.location.pathname !== pathname;
  return event.defaultPrevented && event.target instanceof Element
    ? event.target.closest('a[href]') !== null
    : false;
}

/**
 * A form with a robot check. A form pressed before the check has answered waits for it here, before
 * its action starts: the page's links keep working meanwhile, a person who leaves sends nothing,
 * and however often it is pressed it goes once. What an answer is worth, and a form without one,
 * is decided by the server alone.
 *
 * A form sent before the page's scripts have arrived is kept by React, which gives it to `action`
 * without a submit event, once for every press. The last press is the form that is remembered; it
 * waits like the others and goes, and the presses before it are dropped.
 */
export function useCheckedForm(
  call: (previous: SetPasswordState, form: FormData) => Promise<SetPasswordState>,
) {
  const container = useRef<HTMLDivElement>(null);
  /** Stops the wait that is on; undefined when none is. */
  const stop = useRef<(() => void) | undefined>(undefined);
  /** A submit event has let its form pass; React gives that form to `action` in the same event. */
  const passed = useRef(false);
  /** The form sent before the scripts arrived; null once it is on its way. */
  const early = useRef<FormData | null | undefined>(undefined);
  const [waiting, setWaiting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [state, send, sending] = useActionState<SetPasswordState, FormData>(
    (previous, form) => settleForm(() => call(previous, form)),
    {},
  );
  // A page that is gone waits for nothing.
  useEffect(() => () => stop.current?.(), []);

  const answer = () =>
    container.current?.querySelector<HTMLInputElement>(`input[name="${ANSWER_FIELD}"]`)?.value;

  function wait(then: (answer: string | undefined) => void) {
    if (stop.current !== undefined) return;
    const waited = new AbortController();
    const { pathname } = window.location;
    const end = () => {
      waited.abort();
      stop.current = undefined;
      setWaiting(false);
      setSlow(false);
    };
    const onLeave = (event: Event) => {
      if (leaves(event, pathname)) end();
    };
    window.addEventListener('click', onLeave, { signal: waited.signal });
    window.addEventListener('popstate', onLeave, { signal: waited.signal });
    stop.current = end;
    setWaiting(true);
    void robotCheckAnswer(
      answer,
      () => {
        setSlow(true);
      },
      waited.signal,
    ).then((given) => {
      if (waited.signal.aborted) return;
      end();
      then(given);
    });
  }

  function action(form: FormData) {
    if (passed.current) {
      passed.current = false;
      send(form);
      return;
    }
    if (early.current === null) return;
    const first = early.current === undefined;
    early.current = form;
    if (!first) return;
    wait((given) => {
      const kept = early.current;
      early.current = null;
      if (kept === null || kept === undefined) return;
      if (given !== undefined) kept.set(ANSWER_FIELD, given);
      startTransition(() => {
        send(kept);
      });
    });
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    if (sending || stop.current !== undefined) {
      event.preventDefault();
      return;
    }
    if (passed.current || (answer() ?? '') !== '') {
      passed.current = true;
      return;
    }
    event.preventDefault();
    const form = event.currentTarget;
    wait(() => {
      passed.current = true;
      // The browser looks at the boxes again: one emptied meanwhile is said, and nothing goes.
      form.requestSubmit();
      passed.current = false;
    });
  }

  const check: RobotCheck = { container, slow };
  return { state, action, onSubmit, pending: waiting || sending, check };
}
