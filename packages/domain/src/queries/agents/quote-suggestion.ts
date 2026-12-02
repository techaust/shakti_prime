import {
  CreateQuoteInput,
  DomainError,
  isStaleSizing,
  QuoteSuggestionDto,
  QuoteSuggestionInput,
  type LineAvailabilityDto,
  type QuotePreviewDto,
  type SizingKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { latestSizing } from '../crm/latest-sizing';
import { previewLineAvailability } from '../inventory/availability';
import { parseQueryInput } from '../parse-input';
import { loadQuoteBuilder, previewQuote } from '../sales/quote-builder';
import { inboxScope } from './inbox';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The action type of the Sizing & Quote agent's suggestion. */
const QUOTE_ACTION = 'sales.quote.create';

/** The quotes of a lead that still stand. */
const LIVE_QUOTE_STATES = ['draft', 'sent', 'accepted'];

const SIZED_KIND: Partial<Record<string, SizingKind>> = {
  farmer_pumps: 'pump',
  residential_rooftop: 'rooftop',
};

/**
 * One open suggestion of the Sizing & Quote agent (AG1, docs/03-roadmap-appendix/phase6.md §5)
 * as its Inbox card shows it and the quote builder opens it, read under the viewer: the proposed
 * lines and scheme; the lead's newest sizing in words and whether it changed since; whether the
 * lead has a quote that still stands; and the quote as `sales.quote.preview` works it out now for
 * the viewer (the customer's tier, each line's name, quantity and tier price, the tax and the total),
 * with each line's availability as the viewer may read it. A suggestion the caller's inbox does not
 * reach, or of another kind, is `inbox_item_missing`; a caller who may not make quotes is refused
 * by the builder's own check. Nothing here is stored.
 */
export async function loadQuoteSuggestion(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuoteSuggestionDto> {
  const input = parseQueryInput(QuoteSuggestionInput, rawInput, 'agents.quote_suggestion.read');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the Agent Inbox is for people, not agents');
  }
  checkPermission(ctx.principal, 'agents.inbox.act', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const [row] = await ctx.tx
    .select({ autonomy: a.autonomy, input: a.inputJson })
    .from(i)
    .innerJoin(a, and(eq(a.id, i.agentActionId), eq(a.entityId, i.entityId)))
    .where(
      and(
        eq(i.id, input.itemId),
        eq(i.entityId, input.entityId),
        eq(i.state, 'open'),
        eq(a.actionType, QUOTE_ACTION),
        inboxScope(ctx),
      ),
    )
    .limit(1);
  const proposed = CreateQuoteInput.safeParse(row?.input);
  if (row === undefined || !proposed.success) {
    throw new DomainError('not_found', `inbox item ${input.itemId} is not visible`, {
      reason: 'inbox_item_missing',
    });
  }
  const quote = proposed.data;

  const builder = await loadQuoteBuilder(
    ctx,
    { entityId: quote.entityId, opportunityId: quote.opportunityId },
    now,
  );
  const kind = SIZED_KIND[builder.segment];
  const latest = await latestSizing(ctx, {
    entityId: quote.entityId,
    opportunityId: quote.opportunityId,
    ...(kind === undefined ? {} : { kind }),
  });
  const sizedAgain =
    quote.sizingId !== undefined &&
    (latest === null || isStaleSizing(latest) || latest.id !== quote.sizingId);

  const q = schema.quotes;
  const [live] = await ctx.tx
    .select({ id: q.id })
    .from(q)
    .where(
      and(
        eq(q.opportunityId, quote.opportunityId),
        eq(q.entityId, quote.entityId),
        inArray(q.state, LIVE_QUOTE_STATES),
      ),
    )
    .limit(1);

  // The figures as they stand now, from the newest sizing: a suggestion sized again since is
  // still shown, and its approval is refused.
  let preview: QuotePreviewDto | null = null;
  let problem: string | null = null;
  try {
    const { sizingId: _sizing, ...current } = quote;
    preview = await previewQuote(ctx, current, now);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    const reason = error.details?.reason;
    problem = typeof reason === 'string' && /^[a-z_]{1,64}$/.test(reason) ? reason : error.code;
  }
  let availability: LineAvailabilityDto | null = null;
  try {
    availability = await previewLineAvailability(ctx, {
      entityId: quote.entityId,
      lines: quote.lines.map((line, index) => ({
        position: index + 1,
        ...(line.itemId === undefined ? {} : { itemId: line.itemId }),
        ...(line.kitId === undefined ? {} : { kitId: line.kitId }),
        qty: line.qty,
      })),
    });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
  }

  return QuoteSuggestionDto.parse({
    itemId: input.itemId,
    entityId: quote.entityId,
    opportunityId: quote.opportunityId,
    accountId: builder.accountId,
    autonomy: row.autonomy,
    scheme: quote.scheme,
    lines: quote.lines.map((line) => ({
      ...(line.itemId === undefined ? {} : { itemId: line.itemId }),
      ...(line.kitId === undefined ? {} : { kitId: line.kitId }),
      qty: line.qty,
      worksContract: line.worksContract,
    })),
    sizing: builder.sizing,
    tierName: builder.tierName,
    sizedAgain,
    liveQuote: live !== undefined,
    preview,
    problem,
    availability,
  });
}
