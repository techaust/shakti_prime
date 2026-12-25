'use client';

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { OpenedFor } from '../../opened-for';
import { coverPage, personChanged, showPage } from './this-page';

const PageOf = createContext<OpenedFor | undefined>(undefined);

/**
 * Says whose page this is and which companies are in view: the `(bos)` layout's, as the frame
 * names them. A tab stays the person's it was opened for: when the server draws the frame again for
 * another one, who signed in since, `other-person.tsx` covers it.
 */
export function PageOfProvider({
  person,
  companies,
  children,
}: {
  person: string;
  companies: readonly number[];
  children: ReactNode;
}) {
  const [mine] = useState(person);
  const page = useMemo(() => ({ person, companies }), [person, companies]);
  // Before the effects of what stands in the page, which may already ask for something.
  useLayoutEffect(() => {
    showPage({ person: mine, companies });
  }, [mine, companies]);
  // The server drew the frame for somebody else, around what the first person has here.
  useLayoutEffect(() => {
    if (person !== mine) personChanged();
  }, [person, mine]);
  useLayoutEffect(
    () => () => {
      showPage(undefined);
      coverPage(false);
    },
    [],
  );
  return <PageOf value={page}>{children}</PageOf>;
}

/** For whom and for which companies the server last drew the frame. */
export const usePageOf = (): OpenedFor | undefined => useContext(PageOf);

/**
 * Whose page this form stands on, and the companies in view when it was opened. They stay the
 * form's own while it is open: when another tab changes the company or the person and the page is
 * drawn again around what was typed, the form still says what it was opened for, and the server
 * refuses to save it anywhere else (docs/07-security.md §3.1). Undefined outside the BOS's own
 * screens.
 */
export function useOpenedFor(): OpenedFor | undefined {
  const page = usePageOf();
  return useState(page)[0];
}
