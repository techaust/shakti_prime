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
 * without a submit event; it waits like the others and then goes with what was typed.
 */
export function useCheckedForm(
  call: (previous: SetPasswordState, form: FormData) => Promise<SetPasswordState>,
) {
  const container = useRef<HTMLDivElement>(null);
  /** Stops the wait that is on; undefined when none is. */
  const stop = useRef<(() => void) | undefined>(undefined);
  /** The next form given to the action has done its waiting. */
  const ready = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [state, action, sending] = useActionState<SetPasswordState, FormData>(
    async (previous, form) => {
      if (!ready.current) {
        wait((answer) => {
          if (answer !== undefined) form.set(ANSWER_FIELD, answer);
          ready.current = true;
          startTransition(() => {
            action(form);
          });
        });
        return previous;
      }
      ready.current = false;
      return settleForm(() => call(previous, form));
    },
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

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    if (sending || stop.current !== undefined) {
      event.preventDefault();
      return;
    }
    if (ready.current || (answer() ?? '') !== '') {
      ready.current = true;
      return;
    }
    event.preventDefault();
    const form = event.currentTarget;
    wait(() => {
      ready.current = true;
      // The browser looks at the boxes again: one emptied meanwhile is said, and nothing goes.
      form.requestSubmit();
      ready.current = false;
    });
  }

  const check: RobotCheck = { container, slow };
  return { state, action, onSubmit, pending: waiting || sending, check };
}
