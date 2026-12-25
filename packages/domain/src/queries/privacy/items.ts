import {
  ListPrivacyItemsInput,
  PRIVACY_ASKED_SHOWN,
  PRIVACY_THEIRS_SHOWN,
  type PrivacyItemDto,
  type PrivacyItemChoice,
  type PrivacyItemClosed,
  type PrivacyItemKind,
  PrivacyItemsDto,
  PrivacyLeftOutDto,
  PrivacyLeftOutInput,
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
  answers: PrivacyItemDto['answers'];
  archives: boolean;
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
 * Who else asked on the enquiry `o`, or was named on it, as its history says (`app.lead_asked()`),
 * under the caller's own policies. An enquiry nobody could name is told until somebody who works it
 * says who that was; its number is the one it came from, and a named person's is their main one.
 * Whom it named before is told once, and one said to have asked while the lead names them no more,
 * as after a join undone, by the day it was said.
 */
const ASKED = sql`
  coalesce((
    select json_agg(json_build_object('how', w.how, 'name', w.name, 'phoneLast4', w.last4, 'at', w.at)
                    order by w.at, w.id)
      from (select a.entry_id as id, a.at, coalesce(nullif(e.name, ''), g.body) as name,
                   case when a.how = 'before' then 'before' when e.id is not null then 'asked'
                        when g.body is not null then 'given' else 'unknown' end as how,
                   right(n.e164, 4) as last4
              from app.lead_asked(array[o.id]) a
              left join contacts e on e.id = a.person
              left join activities g
                on a.how = 'other' and g.opportunity_id = a.opportunity_id and g.type = 'note'
               and g.created_at = a.at and g.payload_json ->> 'nameGiven' = 'true'
              left join contact_phones n
                on case when a.person is null then n.id = a.asked_on
                        else n.contact_id = e.id and n.is_primary end
             where case a.how when 'answered' then false when 'other' then true when 'unknown' then true
                        else a.person is distinct from o.contact_id end
               and (a.how not in ('named', 'asked')
                    or not exists (select 1 from app.lead_asked(array[o.id]) b
                                    where b.person = a.person
                                      and (b.how = 'before'
                                           or (b.how = 'asked' and a.how = 'named')
                                           or (b.how = a.how and a.how = 'named' and b.at < a.at))))
             order by a.at, a.entry_id limit ${PRIVACY_ASKED_SHOWN}::int) w), '[]'::json)`;

/**
 * Records of an erasure request, named by `source` with the columns of
 * `app.privacy_erasure_items()` that it names, each read under the caller's own row security: one they may not
 * open has no words and says why it is `closed`.
 */
export const privacyItemsFrom = (source: SQL) => sql`
    select x.kind, x.record_id as "recordId", x.entity_id as "entityId", x.at,
           c.closed, r.text, r.detail,
           case when c.closed = 'uploader'
                then (select p.display_name from principals p where p.id = x.uploaded_by) end as "uploadedBy",
           case when x.kind in ('lead', 'answers')
                then (select p.display_name from opportunities o join principals p on p.id = o.owner_id
                       where o.id = x.record_id) end as owner,
           case when ca.id is not null then json_build_object('id', ca.id, 'name', ca.name) end as customer,
           -- A sign that the person is named is told only with the words it is in, or of a customer
           -- that is part of one the caller may open.
           coalesce(c.closed, 'joined') = 'joined' and x.names_asker as "namesAsker", x.choice,
           x.archives,
           case when x.kind = 'answers' and r.visible then (
             select json_build_object(
                      'consumerNo', case when 'discomConsumerNo' = any (f.since) then q.discom_consumer_no end,
                      'monthlyBill', case when 'monthlyBillRupees' = any (f.since) then q.monthly_bill_rupees::text end,
                      'sizings', (select count(*)::int from sizings z
                                   where z.opportunity_id = x.record_id and z.created_at >= x.at
                                     and z.inputs_json <> '{}'::jsonb))
               from (select app.privacy_facts_since(x.record_id, x.at) as since) f
               left join lead_qualifications q on q.opportunity_id = x.record_id) end as answers,
           case when x.kind in ('lead', 'answers') and r.visible then (
             select json_build_object(
                      'theirs', x.names_asker, 'names', nullif(n.name, ''),
                      'asked', ${ASKED})
               from opportunities o left join contacts n on n.id = o.contact_id
              where o.id = x.record_id) end as enquiry,
           ${ORDER} as "order"
      from ${source} x
      left join lateral (
        select true as visible, a.name as text, case when a.gstin is not null then 'gstin' end as detail,
               a.id as account_id
          from accounts a where x.kind = 'customer' and a.id = x.record_id
        union all
        select true, pl.name, o.state, o.account_id
          from opportunities o left join pipelines pl on pl.id = o.pipeline_id
         where x.kind in ('lead', 'answers') and o.id = x.record_id
        union all
        select true, nullif(concat_ws(', ', s.address, s.village, s.district, s.pin), ''), s.type, s.account_id
          from customer_sites s where x.kind = 'site' and s.id = x.record_id
        union all
        select true, n.body, case when n.payload_json ->> 'nameGiven' = 'true' then 'name_given' end, n.account_id
          from activities n where x.kind = 'note' and n.id = x.record_id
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

const dto = (r: PrivacyItemRow) => ({
  ...r,
  at: new Date(r.at).toISOString(),
  enquiry:
    r.enquiry === null
      ? null
      : {
          ...r.enquiry,
          asked: r.enquiry.asked.map((a) => ({ ...a, at: new Date(a.at).toISOString() })),
        },
});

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

/**
 * `privacy.request.left_out`: the enquiries an access case's copy leaves out, or leaves out from a
 * day on, because somebody else asked on them or nobody can say who did
 * (`app.privacy_copy_left_out()`), each with whom it names and who asked, by name, number's ending
 * and when, as far as the caller may read them. The copy itself says only that there are some.
 */
export async function listPrivacyLeftOut(ctx: Ctx, rawInput: unknown): Promise<PrivacyLeftOutDto> {
  const input = parseQueryInput(PrivacyLeftOutInput, rawInput, 'privacy.request.left_out');
  checkPermission(ctx.principal, 'privacy.write', 'entity');
  assertEntityInScope(ctx.entityIds, input.entityId);
  const rows = (await ctx.tx.execute(
    privacyItemsFrom(sql`(
      select k.*, null::text as choice, null::uuid as uploaded_by, null::uuid as joined_into,
             null::uuid as order_id, null::text as order_no, false as archives
        from app.privacy_copy_left_out(${input.entityId}::smallint, ${input.requestId}::uuid) k)`),
  )) as unknown as PrivacyItemRow[];
  return PrivacyLeftOutDto.parse({ items: rows.map(dto) });
}
