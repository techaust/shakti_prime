import type { ScheduleVisitDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { ActionResult } from '../actions/result';
import { scheduleVisit } from '../actions/schedule';
import { testNow } from '../actions/support';
import { navRequires } from '../nav';
import { screenAccess, screenTitle, type ScreenAccess } from './access';
import { isId } from './schedule';

export interface VisitParams {
  entityId: string;
  slotId: string;
}

/** One read of a visit for its page, whose browser tab says whom it is to. */
const read = cache((entityId: number, slotId: string): Promise<ActionResult<ScheduleVisitDto>> =>
  scheduleVisit({ entityId, slotId }),
);

function refOf({ entityId: raw, slotId }: VisitParams) {
  const entityId = Number(raw);
  const known =
    Number.isInteger(entityId) && entityId >= 1 && entityId <= 32_767 && isId(slotId);
  return known ? { entityId, slotId } : undefined;
}

/** "Suresh Jat, Chomu": how every screen names a visit. */
export async function visitName({
  customerName,
  village,
}: {
  customerName: string | null;
  village: string | null;
}): Promise<string> {
  const t = await getTranslations('schedule');
  const name = customerName ?? t('noCustomer');
  return village === null ? name : t('namePlace', { name, place: village });
}

export interface OpenVisit extends ScreenAccess {
  ref: { entityId: number; slotId: string };
  now: Date;
  read: ActionResult<ScheduleVisitDto>;
}

/** The visit an address names; one the caller may not see, or none, shows the not-found page. */
export async function openVisit(params: Promise<VisitParams>): Promise<OpenVisit> {
  const access = await screenAccess(navRequires('projects-schedule'));
  const ref = refOf(await params);
  if (ref === undefined || !access.principal.entityIds.includes(ref.entityId)) notFound();
  const result = await read(ref.entityId, ref.slotId);
  if (!result.ok && ['slot_missing', 'forbidden'].includes(result.error)) notFound();
  return { ...access, ref, now: (await testNow()) ?? new Date(), read: result };
}

/** The browser tab says whom the visit is to, or the schedule's own title when it cannot be read. */
export async function visitTitle(
  params: Promise<VisitParams>,
  title: (name: string) => string,
): Promise<Metadata> {
  const t = await getTranslations('schedule');
  const ref = refOf(await params);
  const own = await screenTitle(navRequires('projects-schedule'), t('title'));
  // Somebody who may not open the schedule gets the app's own name, and nothing is read for them.
  if (ref === undefined || own.title === undefined) return own;
  const result = await read(ref.entityId, ref.slotId);
  return result.ok ? { title: title(await visitName(result.data.visit)) } : own;
}
