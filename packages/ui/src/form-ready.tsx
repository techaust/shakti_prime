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
