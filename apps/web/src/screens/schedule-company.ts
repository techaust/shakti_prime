import { notFound } from 'next/navigation';
import { testNow } from '../actions/support';
import { navRequires } from '../nav';
import { screenAccess, type ScreenAccess } from './access';
import { companyParam } from './customers';

type Query = Record<string, string | string[] | undefined>;

export interface ScheduleCompany extends ScreenAccess {
  query: Query;
  /** The company the address names, else the one being worked in, else the first chosen. */
  entityId: number;
  now: Date;
}

/** What each page of the schedule starts from: the reader, the one company it shows and the time. */
export async function openSchedule(searchParams: Promise<Query>): Promise<ScheduleCompany> {
  const access = await screenAccess(navRequires('projects-schedule'));
  const { principal, activeEntityId } = access;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  return { ...access, query, entityId, now: (await testNow()) ?? new Date() };
}
