'use client';

import { useEffect, useState, type RefObject } from 'react';

/**
 * The email of a sign-in form, which stays through a refusal while the form is cleared. One typed
 * before the page's code arrived counts too: the box shows it, and without this the page would
 * empty the box at its next drawing, as it never heard of it. (A staff page's forms have the
 * page's first script for that, `early-press.ts`; these pages' HTML is kept as small as can be.)
 */
export function useTypedEmail(form: RefObject<HTMLFormElement | null>) {
  const [email, setEmail] = useState('');
  useEffect(() => {
    // After the first drawing, which is the server's: the box is read as it stands then.
    queueMicrotask(() => {
      const box = form.current?.elements.namedItem('email');
      if (box instanceof HTMLInputElement && box.value !== '') setEmail(box.value);
    });
  }, [form]);
  return [email, setEmail] as const;
}
