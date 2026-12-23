import {
  ListPrivacyItemsInput,
  type PrivacyItemChoice,
  type PrivacyItemClosed,
  type PrivacyItemKind,
  PrivacyItemsDto,
} from '@shakti/contracts';
import type { RequestContext, RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { assertEntityInScope } from '../../commands/imports/shared';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

export interface PrivacyItemRow {
  kind: PrivacyItemKind;
  recordId: string;
  entityId: number | null;
  at: string | Date;
  closed: PrivacyItemClosed | null;
  uploadedBy: string | null;
  text: string | null;
  detail: string | null;
  customer: { id: string; name: string } | null;
  namesAsker: boolean;
  choice: PrivacyItemChoice | null;
}

/**
 * The records an erasure request asks about (`app.privacy_erasure_items()` names them in every
 * company), each read under the caller's own row security: one they may not open has no words and
 * says why it is `closed`. With `recordId`, only that one.
 */
export async function privacyItemRows(
  tx: RequestTx,
  request: { entityId: number; requestId: string; recordId?: string },
): Promise<PrivacyItemRow[]> {
  const only =
    request.recordId === undefined ? sql`true` : sql`x.record_id = ${request.recordId}::uuid`;
  return (await tx.execute(sql`
    select x.kind, x.record_id as "recordId", x.entity_id as "entityId", x.at,
           c.closed, r.text, r.detail,
           case when c.closed = 'uploader'
                then (select p.display_name from principals p where p.id = x.uploaded_by) end as "uploadedBy",
           case when ca.id is not null then json_build_object('id', ca.id, 'name', ca.name) end as customer,
           -- A sign that the person is named is told only with the words it is in, or of a customer
           -- that is part of one the caller may open.
           coalesce(c.closed, 'joined') = 'joined' and x.names_asker as "namesAsker", x.choice
      from app.privacy_erasure_items(${request.entityId}::smallint, ${request.requestId}::uuid) x
      left join lateral (
        select true as visible, a.name as text, null::text as detail, a.id as account_id
          from accounts a where x.kind = 'customer' and a.id = x.record_id
        union all
        select true, pl.name, o.state, o.account_id
          from opportunities o left join pipelines pl on pl.id = o.pipeline_id
         where x.kind = 'lead' and o.id = x.record_id
        union all
        select true, nullif(concat_ws(', ', s.address, s.village, s.district, s.pin), ''), s.type, s.account_id
          from customer_sites s where x.kind = 'site' and s.id = x.record_id
        union all
        select true, n.body, null, n.account_id from activities n where x.kind = 'note' and n.id = x.record_id
        union all
        select true, t.title, t.kind, t.account_id from tasks t where x.kind = 'task' and t.id = x.record_id
        union all
        select true, f.name, d.kind, d.account_id
          from documents d left join files f on f.id = d.file_id
         where x.kind = 'document' and d.id = x.record_id
        union all
        select true, f.name, null, f.account_id from files f where x.kind = 'upload' and f.id = x.record_id
        union all
        select true, (select m.body_masked from whatsapp_messages m
                       where m.thread_id = h.id and m.direction = 'inbound' and m.body_masked is not null
                       order by m.created_at desc, m.id desc limit 1), null, h.account_id
          from whatsapp_threads h where x.kind = 'chat' and h.id = x.record_id
        union all
        select true, null, c.direction, o.account_id
          from provider_calls c left join opportunities o on o.id = c.opportunity_id
         where x.kind = 'call' and c.id = x.record_id
        union all
        select true, i.note, null,
               coalesce((select o.account_id from opportunities o where o.id = i.subject_id), i.subject_id)
          from inbox_items i where x.kind = 'enquiry_note' and i.id = x.record_id
      ) r on true
      left join accounts ca on ca.id = coalesce(r.account_id, x.joined_into)
      cross join lateral (
        select case when r.visible then null
                    when x.kind = 'upload' and x.entity_id = any (app.entity_ids()) then 'uploader'
                    when x.kind = 'customer' and ca.id is not null then 'joined'
                    else 'elsewhere' end as closed) c
     where ${only}`)) as unknown as PrivacyItemRow[];
}

/**
 * `privacy.request.items`: what the person who handles an erasure request decides about before it
 * is done, one line each (docs/runs/phase7/fu-erase-own.md, point 4). Empty for a request that
 * asks about nothing.
 */
export async function listPrivacyItems(ctx: Ctx, rawInput: unknown): Promise<PrivacyItemsDto> {
  const input = parseQueryInput(ListPrivacyItemsInput, rawInput, 'privacy.request.items');
  checkPermission(ctx.principal, 'privacy.write', 'entity');
  assertEntityInScope(ctx.entityIds, input.entityId);
  const rows = await privacyItemRows(ctx.tx, input);
  return PrivacyItemsDto.parse({
    items: rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() })),
  });
}
