import { notFound } from 'next/navigation';
import { companyNames, type ScreenAccess } from './access';
import { companyParam } from './customers';

// Money screens read one company at a time (docs/runs/phase7/vs-money.md point 21): the one of the
// top bar, or, with All companies chosen there, the one the address names, else the first.

export interface MoneyCompany {
  entityId: number;
  name: string;
  /** What `?company=` holds for this company: nothing for the one that shows without being asked. */
  param: string | undefined;
  /** The choice of company for the filter row; undefined where the top bar has settled it. */
  choice:
    | { first: true; all: string; options: { value: string; label: string }[] }
    | undefined;
  /** The other companies the choice offers, for what waits in each (`CompaniesWaiting`). */
  others: readonly OtherCompany[];
}

export interface OtherCompany {
  entityId: number;
  name: string;
  param: string | undefined;
}

/** The company a money screen shows; the not-found screen for one the person does not work in. */
export function moneyCompany(
  { principal, access, activeEntityId }: ScreenAccess,
  asked: string | string[] | undefined,
): MoneyCompany {
  const ids = principal.entityIds;
  const usual = activeEntityId ?? ids[0];
  const entityId = companyParam(asked) ?? usual;
  if (usual === undefined || entityId === undefined || !ids.includes(entityId)) notFound();
  const names = companyNames(access);
  const nameOf = (id: number) => names[id] ?? String(id);
  const placeOf = (id: number): OtherCompany => ({
    entityId: id,
    name: nameOf(id),
    param: id === usual ? undefined : String(id),
  });
  return {
    ...placeOf(entityId),
    others: ids.filter((id) => id !== entityId).map(placeOf),
    choice:
      ids.length > 1
        ? {
            // It decides what all the rest is of, and on a phone the end of the row is out of sight.
            first: true,
            all: nameOf(usual),
            options: ids
              .filter((id) => id !== usual)
              .map((id) => ({ value: String(id), label: nameOf(id) })),
          }
        : undefined,
  };
}

/** One value of the address, trimmed; undefined for none, an empty one or several. */
export function oneParam(value: string | string[] | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text === '' ? undefined : text;
}

const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The record an address names; the not-found screen for anything that cannot be one. */
export function recordId(value: string): string {
  if (!RECORD_ID.test(value)) notFound();
  return value;
}
