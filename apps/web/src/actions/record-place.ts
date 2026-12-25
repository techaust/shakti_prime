'use server';

import { LOOKED_AFTER_KINDS, PageAddressInput, type Principal } from '@shakti/contracts';
import {
  executeQuery,
  principalForEntity,
  recordIsHere,
  wentToColleague,
  type UserAccess,
} from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import { currentSession } from '../auth/current-principal';
import { visibleNav } from '../screens/menu-access';
import { askedRecord, opensRecord, recordAddress, type AskedRecord } from '../shell/record-place';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/** What the not-found page says of a record that belongs to another of the person's companies. */
export interface RecordElsewhere {
  title: string;
  body: string;
  /** The list of that kind in the company being viewed, when the person may open it there. */
  list: { href: Route; label: string } | null;
  /** The record in its own company, once that company is chosen. */
  back: { entityId: number; label: string; returnTo: string };
}

/** What it says of a record that is in none of them: its kind and its list, from the address alone. */
export interface RecordNowhere {
  title: string;
  body: string;
  /** The list of that kind, when the person may open it. */
  list: { href: Route; label: string } | null;
}
export type RecordPlace = ({ found: true } & RecordElsewhere) | ({ found: false } & RecordNowhere);

/**
 * Whether the address that showed nothing is a record of another company the person works in: they
 * changed company with it open, or followed a link while viewing another. Asked in each of their
 * companies with the role and team they hold there, under row security, and only where that role
 * opens the page; so of a record they could not read anywhere it says exactly what it says of one
 * that does not exist, with words made from the address alone. Null for an address that names no
 * record, for a part of a record's page, and for a page their role does not open. Only of a customer
 * or a quote they were told of themselves, when its lead was theirs, does it say that a colleague
 * has it now (`wentToColleague()`). The sentences are made here, so no page carries them until they are needed.
 */
export async function findRecordElsewhere(
  rawInput: unknown,
): Promise<ActionResult<RecordPlace | null>> {
  return toResult('findRecordElsewhere', async () => {
    const principal = await signedIn();
    const { pathname, search } = parseInput(PageAddressInput, rawInput);
    const asked = askedRecord(pathname, search);
    const access = (await currentSession())?.access;
    if (asked === undefined || access === undefined) return null;
    const { requestId } = await requestMeta();
    const viewed = principal.entityIds.length === 1 ? principal.entityIds[0] : undefined;
    const everywhere = { ...principal, entityIds: access.entities.map((e) => e.entityId) };
    const answers = await Promise.all(
      access.entities
        .filter((company) => company.entityId !== viewed)
        .map(async (company) => {
          const { entityId } = company;
          const there = principalForEntity(everywhere, access, entityId);
          if (there === undefined || !opensRecord(there.permissions, asked)) return undefined;
          const found = await executeQuery(
            there,
            { requestId, entityIds: [entityId] },
            (ctx) => recordIsHere(ctx, { kind: asked.kind, id: asked.id }),
            { name: 'findRecordElsewhere' },
          );
          return found ? company : undefined;
        }),
    );
    const owner = answers.find((company) => company !== undefined);
    const t = await getTranslations('recordPlace');
    const nav = await getTranslations('nav');
    const mayList = visibleNav(principal.permissions).some((i) => i.id === asked.list.screen);
    if (owner === undefined) {
      // A page that is not theirs to open, or a part of the record's own page: only a screen that
      // was not found, whatever record it asks about.
      if (!asked.whole || !opensRecord(principal.permissions, asked)) return null;
      const theirs = await wentOn(principal, access, requestId, asked);
      return {
        found: false,
        title: t(theirs ? 'withColleague' : `missing.${asked.kind}`),
        body: t(theirs ? 'withColleagueBody' : 'missingBody'),
        list: mayList
          ? { href: asked.list.href, label: t('toList', { screen: nav(asked.list.label) }) }
          : null,
      };
    }
    const company = owner.entityName;
    const chosen = access.entities.find((e) => e.entityId === viewed)?.entityName;
    const listed = chosen !== undefined && mayList;
    return {
      found: true,
      title: t(`title.${asked.kind}`, { company }),
      body:
        chosen === undefined
          ? t('bodyAll', { company })
          : t(listed ? 'body' : 'bodyNoList', { company, chosen }),
      list: listed
        ? { href: asked.list.href, label: t('toList', { screen: nav(asked.list.label) }) }
        : null,
      back: {
        entityId: owner.entityId,
        label: t(chosen === undefined ? 'show' : 'back', { company }),
        returnTo: recordAddress(pathname, search, owner.entityId),
      },
    };
  });
}

/** Whether their own notices say that the record was theirs, in any company they work in. */
async function wentOn(
  principal: Principal,
  access: UserAccess,
  requestId: string,
  asked: AskedRecord,
): Promise<boolean> {
  const kind = LOOKED_AFTER_KINDS.find((k) => k === asked.kind);
  if (kind === undefined) return false;
  const everywhere = { ...principal, entityIds: access.entities.map((e) => e.entityId) };
  const answers = await Promise.all(
    access.entities.map(({ entityId }) => {
      const there = principalForEntity(everywhere, access, entityId);
      return (
        there !== undefined &&
        executeQuery(
          there,
          { requestId, entityIds: [entityId] },
          (ctx) => wentToColleague(ctx, { kind, id: asked.id }),
          { name: 'findRecordElsewhere' },
        )
      );
    }),
  );
  return answers.includes(true);
}
