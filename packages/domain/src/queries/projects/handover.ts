import {
  CmcRegisterCountsDto,
  CmcRegisterCountsInput,
  CmcRegisterPageDto,
  CMC_STATES,
  DomainError,
  GetProjectInput,
  HandoverMilestoneSchema,
  ListCmcRegisterInput,
  ProjectHandoverDto,
  ProjectMilestoneSendDto,
  WhatsAppMessageStatusSchema,
  type CmcState,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { cmcAnniversary } from '../../projects/cmc';
import { addDays } from '../../projects/schedule';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { cmcDtoOf } from './cmc-register';

/*
 * J11's reads (docs/03-roadmap-appendix/phase4.md §9.1, point 9): a project's Handover tab and the
 * CMC register, as the caller reads them. The handover and the register's rows are read under
 * their row security (the project's readers); the installed serials, the milestones' outcomes and
 * the customers through narrow definers for the same readers (`app.project_handover_serials()`,
 * `app.project_milestone_sends()`, `app.project_customers()`), since a Project Manager reads no
 * serial, message or customer of the store otherwise.
 */

type ReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: ReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const iso = (value: Date | string): string => new Date(value).toISOString();

/**
 * What came of a project's `installed` and `handover_kit` milestones (`app.project_milestone_sends()`),
 * for its readers; nothing for a project the caller does not read.
 */
export async function listProjectMilestoneSends(
  ctx: Pick<RequestContext, 'tx'>,
  projectId: string,
): Promise<ProjectMilestoneSendDto[]> {
  const rows = (await ctx.tx.execute(sql`
    select milestone, outcome, message_status, recorded_at
      from app.project_milestone_sends(${projectId}::uuid)`)) as unknown as {
    milestone: string;
    outcome: string;
    message_status: string | null;
    recorded_at: Date | string;
  }[];
  return rows.map((r) =>
    ProjectMilestoneSendDto.parse({
      milestone: HandoverMilestoneSchema.parse(r.milestone),
      outcome: r.outcome,
      messageStatus:
        r.message_status === null ? null : WhatsAppMessageStatusSchema.parse(r.message_status),
      recordedAt: iso(r.recorded_at),
    }),
  );
}

/**
 * The Handover tab (point 10): the project's handover with its kit's state, its installed serials'
 * warranties, its milestones' outcomes and, for PM Surya Ghar, its live CMC term, else the latest.
 * Not found when the caller does not read the project.
 */
export async function getProjectHandover(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<ProjectHandoverDto> {
  const input = parseQueryInput(GetProjectInput, rawInput, 'projects.handover.get');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id, entityId: p.entityId, flow: p.flow })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (project === undefined) {
    throw new DomainError('not_found', `project ${input.projectId} not found`);
  }
  const h = schema.projectHandovers;
  const [handover] = await ctx.tx
    .select()
    .from(h)
    .where(and(eq(h.projectId, project.id), eq(h.entityId, project.entityId)))
    .limit(1);
  const c = schema.cmcRegister;
  // The live term first (at most one), else the latest.
  const [cmc] =
    project.flow === 'surya_ghar'
      ? await ctx.tx
          .select()
          .from(c)
          .where(and(eq(c.projectId, project.id), eq(c.entityId, project.entityId)))
          .orderBy(sql`(${c.state} in ('active', 'due')) desc`, desc(c.startsOn), desc(c.id))
          .limit(1)
      : [];
  const serials =
    handover === undefined
      ? []
      : ((await ctx.tx.execute(sql`
          select serial_id, item_name, serial_no, starts_on::text as starts_on,
                 ends_on::text as ends_on
            from app.project_handover_serials(${project.id}::uuid)`)) as unknown as {
          serial_id: string;
          item_name: string;
          serial_no: string;
          starts_on: string | null;
          ends_on: string | null;
        }[]);
  return ProjectHandoverDto.parse({
    projectId: project.id,
    entityId: project.entityId,
    flow: project.flow,
    handover:
      handover === undefined
        ? null
        : {
            id: handover.id,
            handedOverAt: handover.handedOverAt.toISOString(),
            warrantyBasis: handover.warrantyBasis,
            serialsRegistered: handover.serialsRegistered,
            kitRequestedAt: handover.kitRequestedAt.toISOString(),
            kitFileId: handover.kitFileId,
            kitReadyAt: handover.kitReadyAt?.toISOString() ?? null,
          },
    serials: serials.map((s) => ({
      serialId: s.serial_id,
      itemName: s.item_name,
      serialNo: s.serial_no,
      startsOn: s.starts_on,
      endsOn: s.ends_on,
    })),
    sends: handover === undefined ? [] : await listProjectMilestoneSends(ctx, project.id),
    cmc: cmc === undefined ? null : cmcDtoOf(cmc),
  });
}

/**
 * The day the next yearly reminder of a live term is raised: the next year not yet reminded, its
 * anniversary less the reminder days; null when every year was reminded, or the term is not live.
 */
export function cmcNextReminderOn(term: {
  state: CmcState;
  startsOn: string;
  termYears: number;
  remindedYear: number;
}): string | null {
  if (term.state !== 'active' && term.state !== 'due') return null;
  const year = term.remindedYear + 1;
  if (year > term.termYears) return null;
  return addDays(
    cmcAnniversary(term.startsOn, year),
    -WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore,
  );
}

const CmcCursor = z.object({ endsOn: z.iso.date(), id: z.uuid() }).strict();

/**
 * `/projects/cmc` (point 10): one company's terms in one state, the soonest end first, keyset on
 * `(ends_on, id)` within the state (`cmc_register_entity_state_ends_idx`), under the register's
 * row security; with each project's number, customer and village.
 */
export async function listCmcRegister(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<CmcRegisterPageDto> {
  const input = parseQueryInput(ListCmcRegisterInput, rawInput, 'projects.cmc.list');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  return cmcRegisterPage(ctx.tx, {
    entityIds: [input.entityId],
    states: [input.state],
    cursor: input.cursor,
    limit: input.limit,
  });
}

/**
 * A page of the register over several companies and states, the soonest end first. Each company and
 * state is a read of its own on the register's index, and the page is the first of them all, so the
 * order and the cursor are those of one list.
 */
export async function cmcRegisterPage(
  tx: RequestTx,
  input: {
    entityIds: readonly number[];
    states: readonly CmcState[];
    cursor: string | undefined;
    limit: number;
  },
): Promise<CmcRegisterPageDto> {
  const after = input.cursor === undefined ? null : decodeCursor(CmcCursor, input.cursor);
  const rows = [];
  for (const entityId of input.entityIds) {
    for (const state of input.states) {
      rows.push(...(await cmcRegisterRows(tx, entityId, state, after, input.limit + 1)));
    }
  }
  const order = (r: { endsOn: string; id: string }) => `${r.endsOn} ${r.id}`;
  rows.sort((a, b) => (order(a) < order(b) ? -1 : 1));
  const shown = rows.slice(0, input.limit);
  const customers = new Map<string, { name: string; village: string | null }>();
  if (shown.length > 0) {
    const found = (await tx.execute(
      sql`select project_id, account_name, village
            from app.project_customers(${`{${[...new Set(shown.map((r) => r.projectId))].join(',')}}`}::uuid[])`,
    )) as unknown as { project_id: string; account_name: string; village: string | null }[];
    for (const f of found)
      customers.set(f.project_id, { name: f.account_name, village: f.village });
  }
  const last = shown.at(-1);
  return CmcRegisterPageDto.parse({
    items: shown.map((r) => ({
      id: r.id,
      entityId: r.entityId,
      projectId: r.projectId,
      projectNo: r.projectNo,
      customerName: customers.get(r.projectId)?.name ?? '',
      village: customers.get(r.projectId)?.village ?? null,
      startsOn: r.startsOn,
      endsOn: r.endsOn,
      termYears: r.termYears,
      state: r.state,
      remindedYear: r.remindedYear,
      nextReminderOn: cmcNextReminderOn({
        state: r.state as CmcState,
        startsOn: r.startsOn,
        termYears: r.termYears,
        remindedYear: r.remindedYear,
      }),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ endsOn: last.endsOn, id: last.id })
        : null,
  });
}

/** The register's rows of one state after the cursor, with each project's number. */
export function cmcRegisterRows(
  tx: RequestTx,
  entityId: number,
  state: CmcState,
  after: { endsOn: string; id: string } | null,
  limit: number,
) {
  const c = schema.cmcRegister;
  const p = schema.projects;
  return tx
    .select({
      id: c.id,
      entityId: c.entityId,
      projectId: c.projectId,
      projectNo: p.projectNo,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      termYears: c.termYears,
      state: c.state,
      remindedYear: c.remindedYear,
    })
    .from(c)
    .innerJoin(p, and(eq(p.id, c.projectId), eq(p.entityId, c.entityId)))
    .where(
      and(
        eq(c.entityId, entityId),
        eq(c.state, state),
        after === null
          ? undefined
          : sql`(${c.endsOn}, ${c.id}) > (${after.endsOn}::date, ${after.id}::uuid)`,
      ),
    )
    .orderBy(asc(c.endsOn), asc(c.id))
    .limit(limit);
}

/** The register's counts by state for one company, under the register's row security. */
export async function cmcRegisterCounts(
  ctx: ReadContext,
  rawInput: unknown,
): Promise<CmcRegisterCountsDto> {
  const input = parseQueryInput(CmcRegisterCountsInput, rawInput, 'projects.cmc.counts');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  return cmcRegisterCountsAcross(ctx.tx, [input.entityId]);
}

/** The register's counts by state over several companies, under the register's row security. */
export async function cmcRegisterCountsAcross(
  tx: RequestTx,
  entityIds: readonly number[],
): Promise<CmcRegisterCountsDto> {
  const c = schema.cmcRegister;
  const rows = await tx
    .select({ state: c.state, count: sql<number>`count(*)::int` })
    .from(c)
    .where(and(inArray(c.entityId, [...entityIds]), inArray(c.state, [...CMC_STATES])))
    .groupBy(c.state);
  const by = new Map(rows.map((r) => [r.state, r.count]));
  return CmcRegisterCountsDto.parse(Object.fromEntries(CMC_STATES.map((s) => [s, by.get(s) ?? 0])));
}
