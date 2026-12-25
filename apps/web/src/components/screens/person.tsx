'use client';

import { createContext, useContext, type ReactNode } from 'react';

const PersonContext = createContext<string | undefined>(undefined);

/** Who is signed in, for what the browser keeps: the next person must never read the last one's. */
export function SignedInPerson({ id, children }: { id: string; children?: ReactNode }) {
  return <PersonContext value={id}>{children}</PersonContext>;
}

/** The id of the person who is signed in; undefined where no page said so, and nothing is kept. */
export const usePerson = () => useContext(PersonContext);
