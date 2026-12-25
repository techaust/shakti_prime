import {
  CONVERTING_BOARD_LIMIT,
  DomainError,
  ListQuoteLeadsInput,
  QUOTE_LEADS_SHOWN,
  type QuoteGap,
  QuoteLeadRowDto,
  QuoteLeadsDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { checkPerson } from '../../command/run-command';
import { quoteReadiness } from '../../sales/ready-to-quote';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { parseQueryInput } from '../parse-input';
import { customerMatches, uuidList } from './customer-matches';
import { quoteReadinessFactsOf } from './quote-readiness';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Filter = z.output<typeof ListQuoteLeadsInput>;

/** As many leads as `quoteReadinessFactsOf()` reads at once. */
const JUDGED = CONVERTING_BOARD_LIMIT;

/**
 * The leads a quote is due for, changed last first, unexecuted so the plan can be read
 * (`tests/spike/open-leads-explain.ts`): open, Qualified or past it, with no quote that stands, of
 * those the person may quote. It bounds what `quoteReadiness()` then judges by the whole rule.
 */
export function quoteLeadsQuery(
  ctx: Ctx,
  input: Filter,
  accounts: readonly string[] | null,
  now: Date,
) {
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const o = schema.opportunities;
  const p = schema.pipelines;
  const ps = schema.pipelineStages;
  const qualified = alias(ps, 'qualified');
  const due = ctx.tx
    .select({ id: ps.id })
    .from(ps)
    .innerJoin(
      qualified,
      and(
        eq(qualified.pipelineId, ps.pipelineId),
        eq(qualified.key, 'qualified'),
        isNull(qualified.archivedAt),
      ),
    )
    .where(sql`${ps.position} >= ${qualified.position}`);
  return ctx.tx
    .select({
      id: o.id,
      entityId: o.entityId,
      accountId: o.accountId,
      segment: p.segment,
      pipelineName: p.name,
      updatedAt: o.updatedAt,
      customerName: sql<
        string | null
      >`(select a.name from accounts a where a.id = opportunities.account_id)`,
      village: sql<
        string | null
      >`(select cs.village from customer_sites cs where cs.id = opportunities.site_id)`,
      ownerName: sql<
        string | null
      >`(select pr.display_name from principals pr where pr.id = opportunities.owner_id)`,
    })
    .from(o)
    .innerJoin(p, eq(p.id, o.pipelineId))
    .where(
      and(
        inArray(o.entityId, input.entityId === undefined ? [...ctx.entityIds] : [input.entityId]),
        eq(o.state, 'open'),
        isNull(o.archivedAt),
        inArray(o.stageId, due),
        input.ownerId === undefined ? undefined : eq(o.ownerId, input.ownerId),
        accounts === null ? undefined : sql`${o.accountId} = any(${uuidList(accounts)})`,
        sql`app.scope_ok('sales.quote.create', ${o.ownerId}, ${o.teamId})`,
        sql`not exists (select 1 from quotes q
              where q.opportunity_id = opportunities.id
                and (q.state = 'accepted' or (q.state in ('draft', 'sent')
                     and q.valid_until >= ${now.toISOString()}::timestamptz)))`,
      ),
    )
    .orderBy(desc(o.updatedAt), desc(o.id))
    .limit(JUDGED + 1);
}

interface JudgedLead {
  updatedAt: Date;
  row: QuoteLeadRowDto;
}

/** One request context's leads, judged by the rule. */
async function readLeads(ctx: Ctx, input: Filter, now: Date) {
  checkPerson(ctx.principal, 'sales.quote.leads');
  // Asked before anything is read, so a caller without the rule's three rights is refused.
  await quoteReadinessFactsOf(ctx, { leadIds: [] }, now);
  const accounts = input.q === undefined ? null : await customerMatches(ctx, input.q);
  const found = await quoteLeadsQuery(ctx, input, accounts, now);
  const leads = found.slice(0, JUDGED);
  const facts = await quoteReadinessFactsOf(ctx, { leadIds: leads.map((l) => l.id) }, now);
  const ready: JudgedLead[] = [];
  const missing: JudgedLead[] = [];
  for (const lead of leads) {
    const known = facts.get(lead.id);
    if (known === undefined) continue;
    const readiness = quoteReadiness(known, now);
    if (readiness.state !== 'ready' && readiness.state !== 'missing') continue;
    const gaps: readonly QuoteGap[] = readiness.state === 'missing' ? readiness.gaps : [];
    const row = QuoteLeadRowDto.parse({
      opportunityId: lead.id,
      entityId: lead.entityId,
      accountId: lead.accountId,
      customerName: lead.customerName,
      village: lead.village,
      segment: lead.segment,
      pipelineName: lead.pipelineName,
      ownerName: lead.ownerName,
      gaps,
      size: known.sized === null ? null : { ...known.sized, at: known.sized.at.toISOString() },
      tierName: known.tierName,
    });
    (gaps.length === 0 ? ready : missing).push({ updatedAt: lead.updatedAt, row });
  }
  return { ready, missing, more: found.length > JUDGED };
}

/** The newest of a group over every read, and whether some were left out. */
function newest(parts: readonly JudgedLead[][]): { rows: QuoteLeadRowDto[]; more: boolean } {
  const all = parts.flat().sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return {
    rows: all.slice(0, QUOTE_LEADS_SHOWN).map((lead) => lead.row),
    more: all.length > QUOTE_LEADS_SHOWN,
  };
}

/**
 * Who a new quote is for: the leads a quote can be made for now, and those that lack something,
 * with what, by the one rule of `quoteReadiness()`. For people who make quotes. The page looks at
 * the 200 leads changed last whose quote is due, of each read, and shows the newest 25 of each
 * group; the search by customer or village and the person look among all. A team reader's page of
 * several companies is read company by company.
 */
export async function listQuoteLeads(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuoteLeadsDto> {
  const input = parseQueryInput(ListQuoteLeadsInput, rawInput, 'sales.quote.leads');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read'],
    input.entityId,
    read,
    (ctx) => readLeads(ctx, input, now),
  );
  const ready = newest(parts.map((p) => p.ready));
  const missing = newest(parts.map((p) => p.missing));
  return QuoteLeadsDto.parse({
    ready: ready.rows,
    missing: missing.rows,
    more: ready.more || missing.more || parts.some((p) => p.more),
  });
}
