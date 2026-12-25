-- Whoever sold an order can answer its customer (docs/runs/phase7/fu-seller-sees.md): how the
-- order's project stands, and a warranty claim for the goods delivered on it.
--
-- The seller of an order is the owner of its lead today, or the team lead of the lead's team; of a
-- dealer's own order, which has no lead, the dealer's owner or their team lead. The scope of the
-- permission says which (app.scope_ok()), and only an order the caller opens today counts
-- (app.order_person_reads()). Definers answer the few columns a seller may have; every read policy
-- of projects, visits, papers, dispatches and claims stays as it is. A person only: an agent, the
-- platform and a voice session are answered nothing.

-- Whether the caller, a person, reads the order as sales_orders_read lets them: one made from a quote
-- with its lead; a dealer's own with the dealer and, where every customer is read, leads too. For
-- definers to ask; no request role runs it. The function of the orders' views, line for line.
create or replace function app.order_person_reads(p_order uuid) returns boolean
  language sql stable set search_path = '' as $$
  select app.request_is_person() is true and exists (
    select 1
      from public.sales_orders so
      left join public.opportunities o on o.id = so.opportunity_id
      left join public.account_entities ae
             on so.opportunity_id is null
            and ae.account_id = so.account_id
            and ae.entity_id = so.entity_id
     where so.id = p_order
       and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and case when so.opportunity_id is not null
                then app.scope_ok('crm.lead.read', o.owner_id, o.team_id)
                else ae.account_id is not null
                     and (not app.has_perm('crm.account.read:entity')
                          or app.has_perm('crm.lead.read:own'))
                     and (app.scope_ok('crm.account.read', ae.owner_id, ae.team_id)
                          or exists (
                            select 1 from public.opportunities lo
                             where lo.account_id = ae.account_id
                               and lo.entity_id = ae.entity_id
                               and lo.archived_at is null
                               and app.scope_ok('crm.lead.read', lo.owner_id, lo.team_id))) end)
$$;
--> statement-breakpoint
revoke execute on function app.order_person_reads(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
-- 1. The orders of a customer, or one order, that the caller sold, for one of the two permissions.
--    Called only inside the definers below. No row without the permission, the company or the reach.
create function app.sold_order_ids(p_perm text, p_entity smallint, p_account uuid, p_order uuid)
  returns setof uuid
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
  rows 10
as $$
begin
  if p_perm is null or p_perm not in ('projects.sold.read', 'inventory.warranty.raise') then
    raise exception 'sold_order_ids answers only for the seller''s two permissions'
      using errcode = 'invalid_parameter_value';
  end if;
  if app.user_id() is null
     or not app.request_is_person()
     or not app.has_perm(p_perm || ':own')
     or (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) is not true
     or (p_account is null and p_order is null) then
    return;
  end if;
  return query
    select so.id
      from public.sales_orders so
      left join public.opportunities o on o.id = so.opportunity_id and o.entity_id = so.entity_id
      left join public.account_entities ae
        on so.opportunity_id is null and ae.account_id = so.account_id
       and ae.entity_id = so.entity_id
     cross join lateral (
       select case when so.opportunity_id is not null then o.owner_id else ae.owner_id end as owner_id,
              case when so.opportunity_id is not null then o.team_id else ae.team_id end as team_id) seller
     where so.entity_id = p_entity
       and (p_order is null or so.id = p_order)
       and (p_account is null or so.account_id = p_account)
       -- Each permission by its name, so the rule of who needs a team finds it (needsTeam()).
       and case p_perm
             when 'projects.sold.read' then
               app.scope_ok('projects.sold.read', seller.owner_id, seller.team_id)
             else app.scope_ok('inventory.warranty.raise', seller.owner_id, seller.team_id) end
       and app.order_person_reads(so.id);
end
$$;
--> statement-breakpoint
revoke execute on function app.sold_order_ids(text, smallint, uuid, uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 2. What a project misses and where its goods are, once: the two definers of the project screens
--    keep their checks and ask these, which check nothing and are called only inside definers, so
--    that the seller hears what the project's page says.
create function app.papers_missing_of(p_projects uuid[])
  returns table (project_id uuid, step_key text, missing text[])
  language sql stable security definer
  set search_path = ''
as $$
  with asked as materialized (
    select p.id, p.entity_id, p.account_id, p.flow,
           case p.flow
             when 'surya_ghar' then
               (select a.state from public.subsidy_applications a where a.project_id = p.id)
             else (select m.key from public.project_milestones m
                    where m.project_id = p.id and m.state = 'open'
                    order by m.position limit 1)
           end as step
      from public.projects p
     where p.id = any (p_projects)
  )
  select a.id, a.step,
         pg_catalog.array_agg(r.requirement_key order by r.position, r.requirement_key)
    from asked a
    join public.document_requirements r
      on r.entity_id = a.entity_id and r.flow = a.flow and r.step_key = a.step
     and r.active and r.mandatory
   where not exists (
     select 1 from public.documents d
      where d.entity_id = a.entity_id
        and d.account_id = a.account_id
        and d.unfiled_at is null
        and d.requirement_key = r.requirement_key
        and d.kind = any (r.accepted_kinds)
        and (d.project_id is null or d.project_id = a.id))
     -- The site photos taken with the project's survey count, as app.documents_missing() has it.
     and not (r.requirement_key = 'site_photos'
              and exists (select 1 from public.survey_photos sp
                            join public.files f on f.id = sp.file_id
                           where sp.project_id = a.id
                             and sp.entity_id = a.entity_id
                             and sp.requirement_code = 'site_photos'
                             and sp.removed_at is null
                             and f.status not in ('pending', 'rejected')
                             and f.deleted_at is null))
   group by a.id, a.step
$$;
--> statement-breakpoint
revoke execute on function app.papers_missing_of(uuid[])
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create function app.goods_of_projects(p_projects uuid[])
  returns table (project_id uuid, goods text)
  language sql stable security definer
  set search_path = ''
as $$
  select p.id,
         case when pg_catalog.bool_or(d.state = 'in_transit') then 'on_the_way'
              when pg_catalog.count(d.id) = 0
                or pg_catalog.bool_or(d.state in ('draft', 'ready'))
                or pg_catalog.bool_or(o.state in ('confirmed', 'partially_dispatched'))
                then 'waiting'
              else 'arrived' end
    from public.projects p
    left join public.sales_orders o on o.id = p.sales_order_id and o.entity_id = p.entity_id
    left join public.dispatches d
      on d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
     and d.kind in ('delivery', 'collect') and d.state <> 'cancelled'
   where p.id = any (p_projects)
   group by p.id
$$;
--> statement-breakpoint
revoke execute on function app.goods_of_projects(uuid[])
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create or replace function app.projects_missing_documents(p_projects uuid[])
  returns table (project_id uuid, step_key text, missing text[])
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_company boolean := app.has_perm('projects.read:entity');
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select m.project_id, m.step_key, m.missing
      from app.papers_missing_of(array(
             select p.id from public.projects p
              where p.id = any (p_projects)
                and p.entity_id = any (v_entities)
                and (v_company or app.project_is_mine(p.id)))) m;
end
$$;
--> statement-breakpoint
create or replace function app.projects_goods(p_projects uuid[])
  returns table (project_id uuid, goods text)
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_company boolean := app.has_perm('projects.read:entity');
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select g.project_id, g.goods
      from app.goods_of_projects(array(
             select p.id from public.projects p
              where p.id = any (p_projects)
                and p.entity_id = any (v_entities)
                and (v_company or app.project_is_mine(p.id)))) g;
end
$$;
--> statement-breakpoint

-- The papers a customer gives (PAPER_GIVERS) and the stages of a rooftop in their order
-- (SUBSIDY_STAGES), as the contracts have them; a test keeps each pair equal. They stand here and
-- are not handed in, so that no caller can ask about one paper at a time.
create function app.papers_from_customer() returns text[]
  language sql immutable set search_path = '' as $$
  select array['electricity_bill', 'identity_proof', 'property_papers', 'agreement',
               'bank_proof']::text[]
$$;
--> statement-breakpoint
revoke execute on function app.papers_from_customer()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create function app.rooftop_stages() returns text[]
  language sql immutable set search_path = '' as $$
  select array['survey', 'load_enhancement', 'portal_registration', 'feasibility', 'agreement',
               'material', 'installation', 'qc', 'net_metering', 'dbt_tracking']::text[]
$$;
--> statement-breakpoint
revoke execute on function app.rooftop_stages()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 3. app.sold_projects(company, customer, order): the projects of the
--    orders the caller sold, the newest first, at most 20. Where each stands, the day of its next
--    confirmed visit, who runs it by name, and the plain yes and no the one rule of what a project
--    waits for reads (packages/domain/src/projects/waiting.ts). Never a reason, a paper or its
--    number, a person's name but the manager's, the project's number, a value or a customer. A
--    cancelled project is left out where another of the order goes on. The project's id is given
--    only to a caller who reads the project.
create function app.sold_projects(p_entity smallint, p_account uuid, p_order uuid)
  returns table (
    order_id uuid, so_no text, project_id uuid, flow text, state text,
    step_key text, step_title text, steps_closed integer, steps_total integer,
    manager text, next_visit_on date,
    gate_state text, load_missing boolean, check_state text, check_owed boolean,
    papers_came boolean, customer_papers_missing boolean, our_papers_missing boolean,
    customer_asked boolean, visit_kept boolean, visit_booked boolean, visit_made boolean,
    goods text)
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
declare
  v_orders uuid[];
begin
  if app.user_id() is null or not app.request_is_person()
     or not app.has_perm('projects.sold.read:own') then
    raise exception 'a person with projects.sold.read is required' using errcode = '42501';
  end if;
  if (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) is not true then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  v_orders := array(
    select s from app.sold_order_ids('projects.sold.read', p_entity, p_account, p_order) s);
  return query
    with p as materialized (
      select pr.id, pr.entity_id, pr.segment, pr.flow, pr.state, pr.owner_id, pr.created_at,
             pr.sales_order_id, so.so_no
        from public.projects pr
        join public.sales_orders so on so.id = pr.sales_order_id
       where pr.sales_order_id = any (v_orders)
         and pr.entity_id = p_entity
         and not (pr.state = 'cancelled'
                  and exists (select 1 from public.projects other
                               where other.sales_order_id = pr.sales_order_id
                                 and other.state <> 'cancelled'))
       order by pr.created_at desc, pr.id desc
       limit 20
    ),
    missing as materialized (
      select m.project_id, m.missing
        from app.papers_missing_of(array(select p.id from p where p.state = 'active')) m
    ),
    sent as materialized (
      select g.project_id, g.goods
        from app.goods_of_projects(array(
               select p.id from p where p.state in ('active', 'on_hold'))) g
    )
    select p.sales_order_id, p.so_no,
           case when app.has_perm('projects.read:entity')
                  or (app.has_perm('projects.read:own') and app.project_is_mine(p.id))
                then p.id end,
           p.flow, p.state,
           coalesce(a.state, here.key), here.title, steps.closed, steps.total,
           (select w.display_name from public.principals w where w.id = p.owner_id),
           visits.next_on,
           g.state,
           coalesce(a.state = 'feasibility' and a.sanctioned_load_kw is null, false),
           checked.state,
           coalesce(asks.yes, false) and not exists (
             select 1 from public.qc_inspections q
              where q.milestone_id = here.id and q.state = 'signed_off'),
           exists (select 1 from public.document_intakes i
                    where i.project_id = p.id and i.state = 'masked'
                      and i.classified_at is not null),
           coalesce(m.missing && app.papers_from_customer(), false),
           coalesce(not (m.missing <@ app.papers_from_customer()), false),
           exists (select 1 from public.document_requests r
                    where r.project_id = p.id
                      and r.step_key = coalesce(a.state, here.key)
                      and r.requested_on = (pg_catalog.now() at time zone 'Asia/Kolkata')::date
                      and (r.send_outcome is null or r.send_outcome = 'queued')),
           coalesce(visits.kept, false), coalesce(visits.booked, false),
           coalesce(visits.made, false),
           sent.goods
      from p
      left join public.subsidy_applications a
        on a.project_id = p.id and p.flow = 'surya_ghar'
      left join public.subsidy_gates g on g.application_id = a.id and g.gate = a.state
      left join lateral (
        select x.id, x.key, x.title
          from public.project_milestones x
         where x.project_id = p.id and x.state = 'open' and p.flow = 'standard'
         order by x.position
         limit 1) here on true
      left join lateral (
        select pg_catalog.count(*)::int as total,
               (pg_catalog.count(*) filter (where x.state <> 'open'))::int as closed
          from public.project_milestones x
         where x.project_id = p.id and p.flow = 'standard') steps on true
      -- The newest check of each open step; one sent back comes before one waiting for its sign-off.
      left join lateral (
        select c.state
          from (select distinct on (i.milestone_id) i.state, x.position
                  from public.qc_inspections i
                  join public.project_milestones x on x.id = i.milestone_id and x.state = 'open'
                 where i.project_id = p.id and p.flow = 'standard'
                 order by i.milestone_id, i.submitted_at desc, i.id desc) c
         where c.state in ('submitted', 'rejected')
         order by c.state, c.position
         limit 1) checked on true
      left join lateral (
        select pg_catalog.jsonb_array_length(c.items_json) > 0 as yes
          from public.checklists c
         where c.entity_id = p.entity_id and c.segment = p.segment and c.step_key = here.key
         order by c.version desc
         limit 1) asks on true
      left join lateral (
        select (pg_catalog.min(v.starts_at) filter (
                  where v.state = 'confirmed' and v.ends_at > pg_catalog.now())
                at time zone 'Asia/Kolkata')::date as next_on,
               pg_catalog.bool_or(v.state = 'proposed' and v.ends_at > pg_catalog.now()
                                  and not v.over) as kept,
               pg_catalog.bool_or(v.here and v.state in ('proposed', 'confirmed')
                                  and v.ends_at > pg_catalog.now()) as booked,
               pg_catalog.bool_or(v.here and (v.state = 'done'
                                  or (v.state = 'confirmed' and v.ends_at <= pg_catalog.now()))) as made
          from (select s.state, s.starts_at, s.ends_at,
                       case when s.milestone_id is null then s.subsidy_stage = a.state
                            else s.milestone_id = here.id end is true as here,
                       case when s.milestone_id is null
                              then pg_catalog.array_position(app.rooftop_stages(), s.subsidy_stage)
                                   < pg_catalog.array_position(app.rooftop_stages(), a.state)
                            else (select x.state <> 'open' from public.project_milestones x
                                   where x.id = s.milestone_id) end is true as over
                  from public.schedule_slots s
                 where s.project_id = p.id and s.state <> 'cancelled') v) visits on true
      left join missing m on m.project_id = p.id
      left join sent on sent.project_id = p.id
     order by p.created_at desc, p.id desc;
end
$$;
--> statement-breakpoint
revoke execute on function app.sold_projects(smallint, uuid, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.sold_projects(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. The goods delivered on the orders named that have not all come back, with the day in India of
--    the last delivery: what a claim can name. It checks nothing: called only inside definers.
create function app.goods_with_customer(p_orders uuid[])
  returns table (order_id uuid, item_id uuid, delivered_on date)
  language sql stable security definer
  set search_path = ''
  rows 20
as $$
  select d.sales_order_id, l.item_id,
         (pg_catalog.max(d.delivered_at) at time zone 'Asia/Kolkata')::date
    from public.dispatches d
    join public.dispatch_lines l on l.dispatch_id = d.id
    left join lateral (
      select pg_catalog.sum(rl.qty) as qty
        from public.stock_return_lines rl
        join public.stock_returns r on r.id = rl.return_id
       where rl.dispatch_line_id = l.id and r.kind = 'customer'
         and r.state in ('received', 'closed')) back on true
   where d.sales_order_id = any (p_orders)
     and d.kind in ('delivery', 'collect')
     and d.state = 'delivered'
     and l.qty_picked > coalesce(back.qty, 0)
   group by d.sales_order_id, l.item_id
$$;
--> statement-breakpoint
revoke execute on function app.goods_with_customer(uuid[])
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 5. app.sold_warranty_goods(company, customer, order): what the caller may raise a claim for, by
--    name, the newest delivery first, at most 200. No serial, quantity, dispatch, hub or value.
create function app.sold_warranty_goods(p_entity smallint, p_account uuid, p_order uuid)
  returns table (order_id uuid, so_no text, item_id uuid, name text, delivered_on date,
                 claim_waits boolean)
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
begin
  if app.user_id() is null or not app.request_is_person()
     or not app.has_perm('inventory.warranty.raise:own') then
    raise exception 'a person with inventory.warranty.raise is required' using errcode = '42501';
  end if;
  if (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) is not true then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select g.order_id, so.so_no, g.item_id, i.name, g.delivered_on,
           exists (select 1 from public.warranty_claims c
                    where c.sales_order_id = g.order_id and c.item_id = g.item_id
                      and c.state = 'raised')
      from app.goods_with_customer(array(
             select s from app.sold_order_ids(
               'inventory.warranty.raise', p_entity, p_account, p_order) s)) g
      join public.sales_orders so on so.id = g.order_id
      join public.items i on i.id = g.item_id
     order by g.delivered_on desc, so.so_no desc, i.name, g.item_id
     limit 200;
end
$$;
--> statement-breakpoint
revoke execute on function app.sold_warranty_goods(smallint, uuid, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.sold_warranty_goods(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 6. app.sold_warranty_claims(company, customer, order): the claims that name an order the caller
--    sold, whoever raised them, the newest first, at most 50: the number, the product, the fault as
--    it was written down, the day and where it stands in four words. Never why it was rejected, a
--    serial, a supplier, their reference, the settlement or a cost.
create function app.sold_warranty_claims(p_entity smallint, p_account uuid, p_order uuid)
  returns table (claim_no text, order_id uuid, so_no text, product text, fault text,
                 raised_on date, standing text)
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
begin
  if app.user_id() is null or not app.request_is_person()
     or not app.has_perm('inventory.warranty.raise:own') then
    raise exception 'a person with inventory.warranty.raise is required' using errcode = '42501';
  end if;
  if (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) is not true then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select c.claim_no, c.sales_order_id, so.so_no, i.name, c.reported_fault,
           (c.created_at at time zone 'Asia/Kolkata')::date,
           case c.state when 'raised' then 'with_stores'
                        when 'serial_identified' then 'looked_at'
                        when 'rejected' then 'rejected'
                        else 'replaced' end
      from public.warranty_claims c
      join public.sales_orders so on so.id = c.sales_order_id
      join public.items i on i.id = c.item_id
     where c.sales_order_id = any (array(
             select s from app.sold_order_ids(
               'inventory.warranty.raise', p_entity, p_account, p_order) s))
     order by c.created_at desc, c.id desc
     limit 50;
end
$$;
--> statement-breakpoint
revoke execute on function app.sold_warranty_claims(smallint, uuid, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.sold_warranty_claims(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 7. A claim raised by whoever sold the goods: a policy of its own beside the stores', for a claim
--    that names the order, its customer and a product delivered on it, with nothing of the stores'
--    steps. The definer answers yes or no about the caller's own orders, and no to anybody else.
create function app.may_claim_sold_goods(
    p_entity smallint, p_order uuid, p_account uuid, p_item uuid)
  returns boolean
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
begin
  return exists (
    select 1
      from app.sold_order_ids('inventory.warranty.raise', p_entity, p_account, p_order) s
      join app.goods_with_customer(array[p_order]) g on g.order_id = s and g.item_id = p_item
     where p_order is not null and p_account is not null);
end
$$;
--> statement-breakpoint
revoke execute on function app.may_claim_sold_goods(smallint, uuid, uuid, uuid)
  from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.may_claim_sold_goods(smallint, uuid, uuid, uuid) to app_user;
--> statement-breakpoint
create policy warranty_claims_insert_sold on warranty_claims for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('inventory.warranty.raise:own'))
  and state = 'raised'
  and created_by = (select app.user_id())
  and sales_order_id is not null
  and serial_id is null
  and replacement_serial_id is null
  and supplier_serial_id is null
  and vendor_id is null
  and supplier_rma_ref is null
  and app.may_claim_sold_goods(entity_id, sales_order_id, account_id, item_id));
--> statement-breakpoint

-- 8. The next number of a series, as it stands, now drawn for a warranty claim by whoever may raise
--    one for goods they sold as well. Every other line is as it was.
create or replace function app.next_document_no(
  p_entity smallint, p_doc_type text, p_fy text, p_prefix text
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_no int;
  v_perm text;
begin
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'entity % outside the request scope', p_entity
      using errcode = 'insufficient_privilege';
  end if;
  v_perm := case p_doc_type
    when 'quote' then 'sales.quote.create:own'
    when 'sales_order' then 'sales.order.create:own'
    when 'proforma' then 'finance.proforma.write:own'
    when 'challan' then 'inventory.dispatch.write:own'
    when 'purchase_order' then 'procurement.po.write:own'
    when 'project' then 'projects.write:entity'
    when 'goods_receipt' then 'procurement.grn.write:own'
    when 'warranty_claim' then 'inventory.warranty.write:own'
    else null end;
  if v_perm is null
     or not (app.has_perm(v_perm)
             or (p_doc_type = 'sales_order' and app.has_perm('sales.quote.accept.remote:entity'))
             or (p_doc_type = 'project' and app.has_perm('projects.draft:entity'))
             or (p_doc_type = 'purchase_order' and app.has_perm('procurement.reorder.draft:entity'))
             or (p_doc_type = 'warranty_claim' and app.has_perm('inventory.warranty.raise:own')
                 and app.request_is_person())) then
    raise exception 'permission % required to number a %', v_perm, p_doc_type
      using errcode = 'insufficient_privilege';
  end if;
  insert into public.document_sequences (id, entity_id, doc_type, fy, prefix)
  values (pg_catalog.gen_random_uuid(), p_entity, p_doc_type, p_fy, p_prefix)
  on conflict (entity_id, doc_type, fy) do nothing;
  update public.document_sequences
     set next_no = next_no + 1
   where entity_id = p_entity and doc_type = p_doc_type and fy = p_fy
  returning next_no - 1 into v_no;
  return v_no;
end
$$;
--> statement-breakpoint

-- 9. When a join of two customers is undone, a claim raised on an order since the join goes back with
--    its order. app.merge_customers() and app.unmerge_customers() move the claims they know of: one
--    whose product is known by its serial, one the join moved, one at a site that goes back. A claim
--    on an order that went back would stay with the other customer, so the order brings it.
create function app.warranty_claims_follow_order() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  update public.warranty_claims c
     set account_id = new.account_id,
         updated_by = coalesce(app.user_id(), c.updated_by)
   where c.sales_order_id = new.id
     and c.serial_id is null
     and c.account_id = old.account_id
     and exists (select 1 from public.customer_merges cm
                  where cm.merged_account_id = new.account_id
                    and cm.kept_account_id = old.account_id
                    and cm.undone_at is null);
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.warranty_claims_follow_order()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger warranty_claims_follow_order after update of account_id on sales_orders
  for each row when (old.account_id is distinct from new.account_id)
  execute function app.warranty_claims_follow_order();
--> statement-breakpoint

-- 10. Who is told of a claim raised by whoever sold the goods, while it waits to be looked at: the
--     people who handle claims in that company, else whoever handles them for the group; never the
--     person who raised it.
create function app.notice_warranty_people(p_entity smallint, p_claim uuid)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    with people as (
      select distinct uer.user_id, rp.scope
        from public.warranty_claims c
        join public.user_entity_roles uer on uer.entity_id = c.entity_id
        join public.role_permissions rp on rp.role_id = uer.role_id
       where c.id = p_claim
         and c.entity_id = p_entity
         and c.sales_order_id is not null
         and c.state = 'raised'
         and uer.user_id <> c.created_by
         and rp.permission_key = 'inventory.warranty.write'
         and rp.scope in ('entity', 'all')
         and app.notice_recipient_ok(uer.user_id, p_entity)
    )
    select p.user_id from people p
     where p.scope = 'entity' or not exists (select 1 from people x where x.scope = 'entity')
     order by p.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_warranty_people(smallint, uuid)
  from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_warranty_people(smallint, uuid) to app_user;
