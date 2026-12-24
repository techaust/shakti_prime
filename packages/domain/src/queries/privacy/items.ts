import {
  ListPrivacyItemsInput,
  PRIVACY_THEIRS_SHOWN,
  type PrivacyItemDto,
  type PrivacyItemChoice,
  type PrivacyItemClosed,
  type PrivacyItemKind,
  PrivacyItemsDto,
  type PrivacyOpenOrder,
  type PrivacyOwnCount,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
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
  owner: string | null;
  namesAsker: boolean;
  enquiry: PrivacyItemDto['enquiry'];
  order: PrivacyOpenOrder | null;
  choice: PrivacyItemChoice | null;
}

/** The order a row `x` names, with its company when the caller may open it. */
const ORDER = sql`
  case when x.order_id is not null then
    json_build_object('id', x.order_id, 'no', x.order_no,
                      'entityId', (select so.entity_id from sales_orders so where so.id = x.order_id))
  end`;

/**
 * Records of an erasure request, named by `source` with the columns of
 * `app.privacy_erasure_items()`, each read under the caller's own row security: one they may not
 * open has no words and says why it is `closed`.
 */
export const privacyItemsFrom = (source: SQL) => sql`
    select x.kind, x.record_id as "recordId", x.entity_id as "entityId", x.at,
           c.closed, r.text, r.detail,
           case when c.closed = 'uploader'
                then (select p.display_name from principals p where p.id = x.uploaded_by) end as "uploadedBy",
           case when x.kind = 'lead'
                then (select p.display_name from opportunities o join principals p on p.id = o.owner_id
                       where o.id = x.record_id) end as owner,
           case when ca.id is not null then json_build_object('id', ca.id, 'name', ca.name) end as customer,
           -- A sign that the person is named is told only with the words it is in, or of a customer
           -- that is part of one the caller may open.
           coalesce(c.closed, 'joined') = 'joined' and x.names_asker as "namesAsker", x.choice,
           case when x.kind = 'lead' and r.visible then (
             select json_build_object(
                      'theirs', x.names_asker, 'names', nullif(n.name, ''),
                      'again', (select e.name from activities a
                                  join contacts e on e.id = (a.payload_json ->> 'contactId')::uuid
                                 where a.opportunity_id = o.id and a.type = 'enquiry_repeated' and e.name <> ''
                                   and e.id is distinct from o.contact_id
                                 order by a.created_at desc, a.id desc limit 1),
                      'unnamed', exists (select 1 from activities a
                                          where a.opportunity_id = o.id and a.payload_json ? 'asker'
                                            and a.type in ('lead_created', 'enquiry_repeated')))
               from opportunities o left join contacts n on n.id = o.contact_id
              where o.id = x.record_id) end as enquiry,
           ${ORDER} as "order"
      from ${source} x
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
     order by x.at, x.record_id`;

interface Told {
  items: PrivacyItemRow[];
  theirs: PrivacyItemRow[] | null;
  version: string;
  own: PrivacyOwnCount[];
  people: number;
  orders: PrivacyOpenOrder[];
  others: string[];
}

/** The rows of `source` as one JSON list. */
const listed = (source: SQL) =>
  sql`coalesce((select json_agg(i) from (${privacyItemsFrom(source)}) i), '[]'::json)`;

const dto = (r: PrivacyItemRow) => ({ ...r, at: new Date(r.at).toISOString() });

/** What the case tells beside the records to choose about, of the rows `x`. */
const TOLD = sql`
  select max(x.version) as version,
         count(*) filter (where x.kind = 'person' and x.whose = 'asker')::int as people,
         coalesce((select json_agg(json_build_object('kind', k.kind, 'count', k.n))
                     from (select o.kind, count(*)::int as n from told o
                            where o.whose = 'asker' and o.kind not in ('person', 'order') group by o.kind) k),
                  '[]'::json) as own,
         coalesce(json_agg(${ORDER} order by x.at, x.record_id)
                    filter (where x.kind = 'order'), '[]'::json) as orders,
         -- Read as the viewer reads people: a name they may not read is left out.
         coalesce((select json_agg(c.name order by c.name)
                     from contacts c
                    where c.name <> ''
                      and c.id in (select o.record_id from told o where o.kind = 'person' and o.whose = 'other')),
                  '[]'::json) as others
    from told x`;

/**
 * `privacy.request.items`: what the person who handles an erasure request sees before it is done
 * (docs/runs/phase7/fu-erase-own.md, point 4): the records they decide about, one line each; how
 * many go without being asked, by kind; the other people of the customers; and the person's orders
 * under way. No record for a request that asks about nothing.
 */
export async function listPrivacyItems(ctx: Ctx, rawInput: unknown): Promise<PrivacyItemsDto> {
  const input = parseQueryInput(ListPrivacyItemsInput, rawInput, 'privacy.request.items');
  checkPermission(ctx.principal, 'privacy.write', 'entity');
  assertEntityInScope(ctx.entityIds, input.entityId);
  // Classified once: the rest is read from what that found.
  const [found] = (await ctx.tx.execute(sql`
    with told as materialized (
      select * from app.privacy_erasure_items(${input.entityId}::smallint, ${input.requestId}::uuid))
    select ${listed(sql`(select * from told where whose = 'unclear')`)} as items,
           ${
             input.theirs === true
               ? listed(sql`(select * from told where whose = 'asker' and kind not in ('person', 'order')
                              order by kind, at, record_id limit ${PRIVACY_THEIRS_SHOWN}::int)`)
               : sql`null::json`
           } as theirs, x.*
      from (${TOLD}) x`)) as unknown as Told[];
  return PrivacyItemsDto.parse({
    items: (found?.items ?? []).map(dto),
    theirs: found?.theirs?.map(dto) ?? null,
    own: found?.own ?? [],
    people: found?.people ?? 0,
    others: found?.others ?? [],
    orders: found?.orders ?? [],
    version: found?.version ?? '',
  });
}
