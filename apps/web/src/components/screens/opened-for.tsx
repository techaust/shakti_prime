'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

const CompaniesInView = createContext<readonly number[]>([]);

/** Says which companies are in view: the `(bos)` layout's, as the top bar names them. */
export function CompaniesInViewProvider({
  companies,
  children,
}: {
  companies: readonly number[];
  children: ReactNode;
}) {
  return <CompaniesInView value={companies}>{children}</CompaniesInView>;
}

/** The companies in view now, as the frame names them. */
export const useCompaniesInView = (): readonly number[] => useContext(CompaniesInView);

/**
 * The companies in view when this form was opened. They stay the form's own while it is open: when
 * another tab changes the company and the page is drawn again around what the person typed, the
 * form still says what it was opened for, and the server refuses to save it anywhere else
 * (docs/07-security.md §3.1). Empty outside the BOS's own screens.
 */
export function useOpenedFor(): readonly number[] {
  const companies = useCompaniesInView();
  return useState(companies)[0];
}
