'use client';

import { useEffect, type RefObject } from 'react';
import type {} from './early-press';

/**
 * Tells the first script of the page (`early-press.ts`) that the page's code has taken over a form,
 * so that what was typed and pressed in it before then counts. A submit button holds one for its
 * form, and `FormPage` one for its page; `inside` is anything within either. It draws nothing.
 */
export function FormReady({ inside }: { inside: RefObject<Element | null> }) {
  useEffect(() => {
    window.formReady?.(inside.current);
  }, [inside]);
  return null;
}

/**
 * The form as the server drew it, for a count of what the person changed: what was typed or chosen
 * before the page was ready stands in its boxes already when the page first looks at them, and would
 * be taken for what the record holds. A form nobody touched by then is itself. Asked before
 * `FormReady` has told the page of it: in a `ref`, or in an effect of the form's own part.
 */
export function formAsDrawn(form: HTMLFormElement): HTMLFormElement {
  if (![...form.elements].some((box) => 'typedEarly' in box)) return form;
  const drawn = form.cloneNode(true) as HTMLFormElement;
  drawn.reset();
  return drawn;
}
