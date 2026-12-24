import { schema } from '@shakti/db';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { threadOptedOut } from '../commands/messaging/shared';

/**
 * Why a quote cannot go by WhatsApp now (docs/03-roadmap-appendix/phase2.md §7.1), each an
 * `errors.*` reason: the customer has no chat with the company's number, the number opted out, no
 * holder of the number among the customer's contacts gave WhatsApp consent, or the company maps no
 * approved template to the `quote_sent` milestone.
 */
export type QuoteWhatsAppRefusal =
  | 'whatsapp_quote_no_chat'
  | 'whatsapp_opted_out'
  | 'whatsapp_quote_no_consent'
  | 'whatsapp_quote_template_missing';

/** Whose chat a quote goes to: a holder of its number among the customer's contacts. */
export interface QuoteChatHolder {
  name: string | null;
  last4: string;
}

export type QuoteWhatsAppReadiness = (
  { ready: true; threadId: string } | { ready: false; reason: QuoteWhatsAppRefusal }
) & { to: QuoteChatHolder | null };

/**
 * Whether a quote can go by WhatsApp, read as the caller: the customer's chat in the company on a
 * number of the person the quote's lead names, else the one with the latest message from the
 * customer (a chat the caller reads under the customer's read rule, with a number, on a number the
 * company uses now), its opt-out, a WhatsApp consent of a holder of its number among the customer's
 * contacts, and the company's approved `quote_sent` template. That person's opt-out or missing
 * consent refuses the quote: it goes to nobody else instead. The platform checks each again on the
 * same chat, which the send names, when it queues the message (`app.whatsapp_queue_milestone()`).
 */
export async function quoteWhatsAppReadiness(
  ctx: Pick<CommandContext, 'tx'>,
  quote: { entityId: number; accountId: string; opportunityId: string },
): Promise<QuoteWhatsAppReadiness> {
  const { entityId, accountId } = quote;
  const t = schema.whatsappThreads;
  const theirs = sql`exists (
    select 1 from opportunities o
      join contact_phones n on n.contact_id = o.contact_id
     where o.id = ${quote.opportunityId} and n.e164 = '+' || ${t.waId})`;
  const ch = schema.entityChannels;
  const [thread] = await ctx.tx
    .select({ id: t.id, waId: t.waId })
    .from(t)
    .innerJoin(ch, and(eq(ch.id, t.channelId), eq(ch.isActive, true)))
    .where(and(eq(t.entityId, entityId), eq(t.accountId, accountId), isNotNull(t.waId)))
    .orderBy(sql`${theirs} desc`, sql`${t.lastInboundAt} desc nulls last`, desc(t.id))
    .limit(1);
  if (!thread?.waId) return { ready: false, reason: 'whatsapp_quote_no_chat', to: null };
  const to = await holderOf(ctx, quote, thread.waId);
  if (await threadOptedOut(ctx, thread.id)) {
    return { ready: false, reason: 'whatsapp_opted_out', to };
  }
  const cp = schema.contactPhones;
  const ac = schema.accountContacts;
  const c = schema.consents;
  const [consent] = await ctx.tx
    .select({ id: c.id })
    .from(cp)
    .innerJoin(ac, eq(ac.contactId, cp.contactId))
    .innerJoin(c, eq(c.contactId, cp.contactId))
    .where(
      and(
        eq(cp.e164, `+${thread.waId}`),
        eq(ac.accountId, accountId),
        eq(c.channel, 'whatsapp'),
        isNull(c.withdrawnAt),
      ),
    )
    .limit(1);
  if (!consent) return { ready: false, reason: 'whatsapp_quote_no_consent', to };
  const m = schema.whatsappMilestones;
  const w = schema.whatsappTemplates;
  const [template] = await ctx.tx
    .select({ id: w.id })
    .from(m)
    .innerJoin(w, and(eq(w.id, m.templateId), eq(w.entityId, m.entityId)))
    .where(
      and(
        eq(m.entityId, entityId),
        eq(m.milestone, 'quote_sent'),
        eq(m.isActive, true),
        eq(w.status, 'approved'),
      ),
    )
    .limit(1);
  if (!template) return { ready: false, reason: 'whatsapp_quote_template_missing', to };
  return { ready: true, threadId: thread.id, to };
}

/** Of several people with the chat's number, the one the lead names, then the Owner. */
async function holderOf(
  ctx: Pick<CommandContext, 'tx'>,
  quote: { accountId: string; opportunityId: string },
  waId: string,
): Promise<QuoteChatHolder> {
  const [holder] = (await ctx.tx.execute(sql`
    select c.name
      from contact_phones n
      join account_contacts ac on ac.contact_id = n.contact_id and ac.account_id = ${quote.accountId}::uuid
      join contacts c on c.id = n.contact_id and c.name <> ''
     where n.e164 = ${`+${waId}`}
     order by c.id = (select o.contact_id from opportunities o where o.id = ${quote.opportunityId}::uuid)
                desc nulls last,
              ac.role = 'owner' desc, c.id
     limit 1`)) as unknown as { name: string }[];
  return { name: holder?.name ?? null, last4: waId.slice(-4) };
}

export interface QuoteWhatsAppAnswer {
  ready: boolean;
  reason: QuoteWhatsAppRefusal | null;
  to: QuoteChatHolder | null;
  /** Who asked, when the quote's lead names them. */
  askedBy: string | null;
}

/**
 * Whether the caller's quote could go by WhatsApp now, for the quote page's send dialog: the
 * quote as the caller reads it, then `quoteWhatsAppReadiness()`, with whose chat it is and who
 * asked, who need not be the same. Null when the caller cannot read the quote. The send itself checks it all again.
 */
export async function readQuoteWhatsAppReadiness(
  ctx: Pick<CommandContext, 'tx'>,
  input: { entityId: number; quoteId: string },
): Promise<QuoteWhatsAppAnswer | null> {
  const q = schema.quotes;
  const [quote] = await ctx.tx
    .select({
      entityId: q.entityId,
      accountId: q.accountId,
      opportunityId: q.opportunityId,
      askedBy: schema.contacts.name,
    })
    .from(q)
    .leftJoin(schema.opportunities, eq(schema.opportunities.id, q.opportunityId))
    .leftJoin(schema.contacts, eq(schema.contacts.id, schema.opportunities.contactId))
    .where(and(eq(q.id, input.quoteId), eq(q.entityId, input.entityId)))
    .limit(1);
  if (!quote) return null;
  const readiness = await quoteWhatsAppReadiness(ctx, quote);
  return {
    ready: readiness.ready,
    reason: readiness.ready ? null : readiness.reason,
    to: readiness.to,
    askedBy: quote.askedBy === '' ? null : quote.askedBy,
  };
}
