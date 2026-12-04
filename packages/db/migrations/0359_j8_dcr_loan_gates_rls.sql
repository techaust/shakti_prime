-- J8 DCR/ALMM and loan gates on dispatch (docs/03-roadmap-appendix/phase4.md §8.1, PRD PRJ-02 and
-- CRM-08). A solar module serial carries its DCR certificate number, written by two definers only;
-- a dispatch to a project under a DCR scheme leaves only when every picked solar module is a DCR
-- item with its ALMM reference, tracked by serial, every serial with its certificate number; a
-- delivery or a collection waits for the order's loan (app.order_loan_gate()); the project's
-- `material.delivered` checks the serials that went out the same way. The rule is the one
-- dcrSerialCheck() applies (packages/domain/src/sizing/dcr-serials.ts), and a test runs both
-- over the same cases.

-- 1. The certificate number is never cleared, only replaced, and only a DCR item's serial carries
--    one, on every path, the table owner's included.
create or replace function app.dcr_refuse(p_reason text, p_detail jsonb default '{}'::jsonb)
  returns void
  language plpgsql set search_path = '' as $$
begin
  raise exception 'DCR check refused: %', p_reason
    using errcode = 'check_violation', constraint = p_reason, detail = p_detail::text;
end
$$;
--> statement-breakpoint
revoke execute on function app.dcr_refuse(text, jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create or replace function app.serials_dcr_certificate_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.dcr_certificate_no is not distinct from old.dcr_certificate_no then
      return new;
    end if;
    if old.dcr_certificate_no is not null and new.dcr_certificate_no is null then
      perform app.dcr_refuse('dcr_certificate_kept');
    end if;
  end if;
  if new.dcr_certificate_no is not null
     and not exists (select 1 from public.items i where i.id = new.item_id and i.is_dcr) then
    perform app.dcr_refuse('dcr_certificate_not_dcr_item',
                           pg_catalog.jsonb_build_object('serialNo', new.serial_no));
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.serials_dcr_certificate_guard() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger serials_dcr_certificate_guard before insert or update of dcr_certificate_no on serials
  for each row execute function app.serials_dcr_certificate_guard();
--> statement-breakpoint

-- 2. The schemes whose subsidy requires DCR modules: WORKSHOP_DEFAULTS.sizing.dcrSchemes. A test
--    holds the two equal, so a change of the list changes both in one slice.
create or replace function app.dcr_schemes() returns text[]
  language sql immutable parallel safe set search_path = '' as $$
  select array['pm_surya_ghar', 'pm_kusum']::text[]
$$;
--> statement-breakpoint
revoke execute on function app.dcr_schemes() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dcr_schemes() to app_user, app_reader;
--> statement-breakpoint

-- 3. app.dcr_serial_check(scheme, lines): dcrSerialCheck() in SQL. `p_lines` is a list of
--    { itemId, category, isDcr, almmRef, serialTracked, serials: [{ serialId, serialNo,
--    certificateNo }] }. Under a DCR scheme each solar module line must be a DCR item
--    (dcr_module_not_dcr) with an ALMM reference (dcr_almm_missing), tracked by serial
--    (dcr_module_untracked), and each serial of a DCR item must carry its certificate number
--    (dcr_certificate_missing); lines of other categories are not checked. Answers { required,
--    problems: [{ reason, itemId, serialId, serialNo }] } in the lines' order, then the reasons',
--    then the serials'. Reads no table; for the definers below only.
create or replace function app.dcr_serial_check(p_scheme text, p_lines jsonb) returns jsonb
  language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'required', coalesce(p_scheme = any (app.dcr_schemes()), false),
    'problems',
    case when not coalesce(p_scheme = any (app.dcr_schemes()), false) then '[]'::jsonb
    else coalesce((
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object('reason', x.reason, 'itemId', x.item_id,
                                             'serialId', x.serial_id, 'serialNo', x.serial_no)
               order by x.line_no, x.rank, x.serial_ord)
        from (select l.ord as line_no, r.rank, 0::bigint as serial_ord, r.reason,
                     l.v ->> 'itemId' as item_id, null::text as serial_id, null::text as serial_no
                from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]'::jsonb))
                       with ordinality as l(v, ord)
                cross join lateral (values
                  (1, 'dcr_module_not_dcr', not coalesce((l.v ->> 'isDcr')::boolean, false)),
                  (2, 'dcr_almm_missing', coalesce(l.v ->> 'almmRef', '') !~ '[^[:space:]]'),
                  (3, 'dcr_module_untracked',
                   not coalesce((l.v ->> 'serialTracked')::boolean, false))) as r(rank, reason, failed)
               where l.v ->> 'category' = 'solar_module' and r.failed
              union all
              select l.ord, 4, s.ord, 'dcr_certificate_missing', l.v ->> 'itemId',
                     s.v ->> 'serialId', s.v ->> 'serialNo'
                from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]'::jsonb))
                       with ordinality as l(v, ord)
                cross join lateral pg_catalog.jsonb_array_elements(coalesce(l.v -> 'serials', '[]'::jsonb))
                       with ordinality as s(v, ord)
               where l.v ->> 'category' = 'solar_module'
                 and coalesce((l.v ->> 'isDcr')::boolean, false)
                 and coalesce(s.v ->> 'certificateNo', '') !~ '[^[:space:]]') as x), '[]'::jsonb)
    end)
$$;
--> statement-breakpoint
revoke execute on function app.dcr_serial_check(text, jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 4. The solar module lines of the dispatches given, from their picks not put back, each with its
--    item's facts and its serials' certificate numbers, as app.dcr_serial_check() reads them.
create or replace function app.dcr_pick_lines(p_dispatches uuid[]) returns jsonb
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('itemId', i.id, 'category', i.category, 'isDcr', i.is_dcr,
                                         'almmRef', i.almm_ref, 'serialTracked', i.is_serial_tracked,
                                         'serials', x.serials)
           order by i.id), '[]'::jsonb)
    from (select p.item_id,
                 coalesce(pg_catalog.jsonb_agg(
                            pg_catalog.jsonb_build_object('serialId', s.id, 'serialNo', s.serial_no,
                                                          'certificateNo', s.dcr_certificate_no)
                            order by s.serial_no, s.id) filter (where s.id is not null),
                          '[]'::jsonb) as serials
            from public.dispatch_picks p
            join public.items m on m.id = p.item_id and m.category = 'solar_module'
            left join public.serials s on s.id = p.serial_id
           where p.dispatch_id = any (p_dispatches) and p.put_back_movement_id is null
           group by p.item_id) as x
    join public.items i on i.id = x.item_id
$$;
--> statement-breakpoint
revoke execute on function app.dcr_pick_lines(uuid[]) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 5. The scheme a dispatch answers to: its order's live project's (projects_sales_order_live_unique),
--    else its order's quote's, so a PM-KUSUM order with no site still needs DCR serials; `none` for
--    a transfer, which never needs them.
create or replace function app.dcr_dispatch_scheme(p_d public.dispatches) returns text
  language sql stable set search_path = '' as $$
  select case
    when p_d.kind = 'transfer' or p_d.sales_order_id is null then 'none'
    else coalesce(
      (select p.scheme from public.projects p
        where p.sales_order_id = p_d.sales_order_id and p.state <> 'cancelled'),
      (select q.scheme from public.sales_orders so join public.quotes q on q.id = so.quote_id
        where so.id = p_d.sales_order_id),
      'none')
  end
$$;
--> statement-breakpoint
revoke execute on function app.dcr_dispatch_scheme(public.dispatches) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 6. The dispatch's DCR check: { required, problems } over its picked solar modules.
create or replace function app.dcr_dispatch_check(p_d public.dispatches) returns jsonb
  language plpgsql stable set search_path = '' as $$
declare
  v_scheme text := app.dcr_dispatch_scheme(p_d);
begin
  if not (v_scheme = any (app.dcr_schemes())) then
    return pg_catalog.jsonb_build_object('required', false, 'problems', '[]'::jsonb);
  end if;
  return app.dcr_serial_check(v_scheme, app.dcr_pick_lines(array[p_d.id]));
end
$$;
--> statement-breakpoint
revoke execute on function app.dcr_dispatch_check(public.dispatches) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 7. The project's DCR check for `material.delivered`: under a DCR scheme, the solar modules of its
--    order that went out on its departed and delivered deliveries or collections (picks not put
--    back); none gone out answers dcr_serials_none.
create or replace function app.dcr_project_check(p_project uuid) returns jsonb
  language plpgsql stable set search_path = '' as $$
declare
  v_scheme text;
  v_order uuid;
  v_entity smallint;
  v_lines jsonb;
begin
  select p.scheme, p.sales_order_id, p.entity_id into v_scheme, v_order, v_entity
    from public.projects p where p.id = p_project;
  if not found or not (v_scheme = any (app.dcr_schemes())) then
    return pg_catalog.jsonb_build_object('required', false, 'problems', '[]'::jsonb);
  end if;
  v_lines := app.dcr_pick_lines(array(
    select d.id from public.dispatches d
     where d.sales_order_id = v_order and d.entity_id = v_entity and d.kind <> 'transfer'
       and d.state in ('in_transit', 'delivered')));
  if pg_catalog.jsonb_array_length(v_lines) = 0 then
    return pg_catalog.jsonb_build_object(
      'required', true,
      'problems', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'reason', 'dcr_serials_none', 'itemId', null, 'serialId', null, 'serialNo', null)));
  end if;
  return app.dcr_serial_check(v_scheme, v_lines);
end
$$;
--> statement-breakpoint
revoke execute on function app.dcr_project_check(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 8. A check's problems with each item's SKU and name, for the screens.
create or replace function app.dcr_named(p_check jsonb) returns jsonb
  language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'required', p_check -> 'required',
    'problems', coalesce((
      select pg_catalog.jsonb_agg(
               x.v || pg_catalog.jsonb_build_object('sku', i.sku, 'itemName', i.name) order by x.ord)
        from pg_catalog.jsonb_array_elements(p_check -> 'problems') with ordinality as x(v, ord)
        left join public.items i on i.id = (x.v ->> 'itemId')::uuid), '[]'::jsonb))
$$;
--> statement-breakpoint
revoke execute on function app.dcr_named(jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 9. app.dispatch_dcr_problems(dispatch): the dispatch sheet's panels, for a caller who reads the
--    dispatch by its stock or dispatches it (inventory.stock.read or inventory.dispatch.write for
--    its company): whether DCR is required and each problem with its item, serial and reason; null
--    for a dispatch the caller does not see.
create or replace function app.dispatch_dcr_problems(p_dispatch uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_d public.dispatches;
begin
  if app.user_id() is null
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')) then
    raise exception 'inventory.stock.read or inventory.dispatch.write is required' using errcode = '42501';
  end if;
  select * into v_d from public.dispatches d
   where d.id = p_dispatch and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    return null;
  end if;
  return app.dcr_named(app.dcr_dispatch_check(v_d));
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_dcr_problems(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_dcr_problems(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 10. app.project_dcr_problems(project): the same for a project's `material.delivered`, for a
--     reader of the project as app.subsidy_module_lines() has it (projects.read for the company,
--     or `own` through app.project_is_mine()).
create or replace function app.project_dcr_problems(p_project uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects p
                  where p.id = p_project
                    and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id))) then
    raise exception 'project not found' using errcode = '42501';
  end if;
  return app.dcr_named(app.dcr_project_check(p_project));
end
$$;
--> statement-breakpoint
revoke execute on function app.project_dcr_problems(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_dcr_problems(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 11. app.serial_dcr_receipt(receipt, certificates): at receipt (procurement.grn.post, after
--     app.goods_receipt_post() in the same transaction), the number typed or scanned for a line
--     goes on every serial of that line still without one. `p_certificates` maps receipt line ids
--     to numbers. Only a posted receipt the caller received in a company of the request
--     (procurement.grn.write), only a DCR item's line. Answers the serials written.
create or replace function app.serial_dcr_receipt(p_receipt uuid, p_certificates jsonb)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_receipt record;
  v_line record;
  v_set uuid[];
  v_ids uuid[] := '{}'::uuid[];
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('procurement.grn.write:entity') then
    raise exception 'procurement.grn.write is required' using errcode = '42501';
  end if;
  select r.id, r.entity_id, r.state, r.received_by into v_receipt
    from public.goods_receipts r
   where r.id = p_receipt and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_receipt.state <> 'posted' or v_receipt.received_by is distinct from v_actor then
    raise exception 'the receipt is not one the caller posted' using errcode = '42501';
  end if;
  if pg_catalog.jsonb_typeof(p_certificates) is distinct from 'object' then
    perform app.dcr_refuse('dcr_certificate_invalid');
  end if;
  for v_line in
    select e.key, e.value as number, l.id, i.is_dcr
      from pg_catalog.jsonb_each_text(p_certificates) as e
      left join public.goods_receipt_lines l
        on l.id::text = e.key and l.receipt_id = p_receipt and l.entity_id = v_receipt.entity_id
      left join public.items i on i.id = l.item_id
     order by e.key
  loop
    if v_line.id is null then
      perform app.dcr_refuse('goods_receipt_line_unknown');
    end if;
    if not v_line.is_dcr then
      perform app.dcr_refuse('dcr_certificate_not_dcr_item');
    end if;
    if v_line.number is null or v_line.number <> pg_catalog.btrim(v_line.number)
       or pg_catalog.char_length(v_line.number) not between 1 and 80
       or v_line.number ~ '[[:cntrl:]]' then
      perform app.dcr_refuse('dcr_certificate_invalid');
    end if;
    with written as (
      update public.serials s
         set dcr_certificate_no = v_line.number, updated_by = v_actor
       where s.receipt_line_id = v_line.id and s.entity_id = v_receipt.entity_id
         and s.dcr_certificate_no is null
      returning s.id)
    select pg_catalog.array_agg(w.id order by w.id) into v_set from written w;
    v_ids := v_ids || coalesce(v_set, '{}'::uuid[]);
  end loop;
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.serial_dcr_receipt(uuid, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.serial_dcr_receipt(uuid, jsonb) to app_user;
--> statement-breakpoint

-- 12. app.serial_dcr_set(company, serials, number, reason): the correction
--     (inventory.serial.dcr_certificate.set, inventory.stock.adjust for the company): one number
--     for up to 200 of the company's DCR items' serials, in any state, with a reason. A serial
--     already carrying the number is left as it is. Answers each serial changed with its number
--     before, for the command's audit.
create or replace function app.serial_dcr_set(p_entity smallint, p_serials uuid[], p_number text,
                                              p_reason text)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_found integer;
  v_not_dcr text;
  v_changes jsonb;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('inventory.stock.adjust:entity') then
    raise exception 'inventory.stock.adjust is required' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'company % is outside the request', p_entity using errcode = '42501';
  end if;
  if p_number is null or p_number <> pg_catalog.btrim(p_number)
     or pg_catalog.char_length(p_number) not between 1 and 80 or p_number ~ '[[:cntrl:]]' then
    perform app.dcr_refuse('dcr_certificate_invalid');
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) not between 3 and 300 then
    perform app.dcr_refuse('dcr_certificate_reason');
  end if;
  if p_serials is null or pg_catalog.cardinality(p_serials) not between 1 and 200
     or (select count(distinct x) from pg_catalog.unnest(p_serials) as x) <> pg_catalog.cardinality(p_serials) then
    perform app.dcr_refuse('dcr_serials_count');
  end if;
  perform 1 from public.serials s
   where s.id = any (p_serials) and s.entity_id = p_entity
   order by s.id
     for update;
  select count(*) into v_found from public.serials s
   where s.id = any (p_serials) and s.entity_id = p_entity;
  if v_found <> pg_catalog.cardinality(p_serials) then
    perform app.dcr_refuse('dcr_serial_missing');
  end if;
  select s.serial_no into v_not_dcr
    from public.serials s join public.items i on i.id = s.item_id
   where s.id = any (p_serials) and not i.is_dcr
   order by s.serial_no
   limit 1;
  if found then
    perform app.dcr_refuse('dcr_certificate_not_dcr_item',
                           pg_catalog.jsonb_build_object('serialNo', v_not_dcr));
  end if;
  with before as (
    select s.id, s.serial_no, s.dcr_certificate_no
      from public.serials s
     where s.id = any (p_serials) and s.dcr_certificate_no is distinct from p_number),
  written as (
    update public.serials s
       set dcr_certificate_no = p_number, updated_by = v_actor
      from before b
     where s.id = b.id
    returning s.id)
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('serialId', b.id, 'serialNo', b.serial_no,
                                         'before', b.dcr_certificate_no)
           order by b.serial_no, b.id), '[]'::jsonb)
    into v_changes
    from before b join written w on w.id = b.id;
  return v_changes;
end
$$;
--> statement-breakpoint
revoke execute on function app.serial_dcr_set(smallint, uuid[], text, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.serial_dcr_set(smallint, uuid[], text, text) to app_user;
--> statement-breakpoint

-- 13. The stamp on departure: each solar module serial a DCR-required dispatch takes out records
--     when the gate passed it (serials.dcr_validated_at). Called by app.dispatch_depart() only.
create or replace function app.dcr_dispatch_stamp(p_d public.dispatches) returns void
  language plpgsql volatile set search_path = '' as $$
begin
  if not (app.dcr_dispatch_scheme(p_d) = any (app.dcr_schemes())) then
    return;
  end if;
  update public.serials s
     set dcr_validated_at = pg_catalog.now(), updated_by = app.user_id()
    from public.dispatch_picks p
    join public.items i on i.id = p.item_id and i.category = 'solar_module'
   where p.dispatch_id = p_d.id and p.put_back_movement_id is null and s.id = p.serial_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.dcr_dispatch_stamp(public.dispatches) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 14. app.dispatch_gate(), as 0316 has it, with J8's loan and DCR checks after the e-way bill and
--     payment checks, in the dispatch machine's order (allOf(ewayGate, paymentGate, loanGate,
--     dcrSerials)). Called by app.dispatch_depart() only.
create or replace function app.dispatch_gate(p_d public.dispatches) returns void
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bill record;
  v_value numeric(14, 2) := p_d.consignment_value;
  -- J8: the order's loan gate and the dispatch's DCR check.
  v_loan jsonb;
  v_dcr jsonb;
begin
  -- A transfer's value is read from dispatch_costs (a cost); none recorded counts as above the
  -- threshold, so the gate fails closed.
  if p_d.kind = 'transfer' then
    select c.consignment_value into v_value from public.dispatch_costs c where c.dispatch_id = p_d.id;
  end if;
  if v_value is null or v_value > app.dispatch_eway_threshold() then
    select b.ewb_no, b.valid_from, b.valid_until, b.vehicle_no into v_bill
      from public.eway_bills b
     where b.dispatch_id = p_d.id
     order by b.recorded_at desc, b.id desc
     limit 1;
    if not found then
      perform app.stock_refuse('eway_bill_required');
    end if;
    if v_bill.vehicle_no is null or p_d.vehicle_no is distinct from v_bill.vehicle_no then
      perform app.stock_refuse('vehicle_required');
    end if;
    if v_bill.valid_from > pg_catalog.now() then
      perform app.stock_refuse('eway_bill_not_yet_valid');
    end if;
    if v_bill.valid_until <= pg_catalog.now() then
      perform app.stock_refuse('eway_bill_expired');
    end if;
  end if;
  if p_d.sales_order_id is not null
     and app.order_dispatch_payment_gate(p_d.sales_order_id) = 'open' then
    perform app.stock_refuse('payment_milestone_open');
  end if;
  -- J8: a delivery or a collection waits for the order's loan (CRM-08): `pending` refuses,
  -- loan_rejected while a turned-down loan is neither replaced nor waived; `none` and `met` pass,
  -- and no answer (an order the caller cannot see) refuses, so the gate fails closed. Then the
  -- DCR serials (PRJ-02) where the order's project, else its quote, is under a DCR scheme: every
  -- picked solar module passes app.dcr_serial_check(), the refusal naming each problem's reason,
  -- item and serial number, never a value.
  if p_d.kind in ('delivery', 'collect') then
    v_loan := case when p_d.sales_order_id is null then null
                   else app.order_loan_gate(p_d.sales_order_id) end;
    if coalesce(v_loan ->> 'dispatch', '') not in ('none', 'met') then
      perform app.stock_refuse(
        case when v_loan ->> 'reason' = 'loan_rejected' then 'loan_rejected'
             else 'loan_gate_pending' end);
    end if;
    v_dcr := app.dcr_dispatch_check(p_d);
    if pg_catalog.jsonb_array_length(v_dcr -> 'problems') > 0 then
      perform app.stock_refuse('dcr_serials_unvalidated',
                               pg_catalog.jsonb_build_object('problems', v_dcr -> 'problems'));
    end if;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_gate(public.dispatches) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 15. app.dispatch_depart(), as 0306 has it, with J8's stamp once the gate passed.
create or replace function app.dispatch_depart(p_id uuid, p_vehicle text, p_driver text, p_phone text)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_transit uuid;
  v_moves jsonb;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'ready' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  update public.dispatches
     set vehicle_no = coalesce(p_vehicle, vehicle_no), driver_name = coalesce(p_driver, driver_name),
         driver_phone = coalesce(p_phone, driver_phone)
   where id = p_id
  returning * into v_d;
  perform app.dispatch_gate(v_d);
  -- J8: each solar module serial a DCR-required dispatch takes out records when the gate passed it.
  perform app.dcr_dispatch_stamp(v_d);
  if v_d.kind = 'transfer' then
    v_transit := app.dispatch_transit_bin(v_d.from_warehouse_id, v_d.to_warehouse_id);
  end if;
  update public.dispatches
     set state = 'in_transit', state_changed_at = pg_catalog.now(), departed_at = pg_catalog.now(),
         updated_by = v_actor
   where id = p_id;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'reason', 'issue', 'entity_id', v_d.entity_id, 'item_id', x.item_id,
           'serial_id', x.serial_id, 'from_bin_id', x.bin_id, 'to_bin_id', v_transit,
           'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_id)
           order by x.item_id, x.serial_id)
    into v_moves
    from (select p.item_id, p.serial_id, m.to_bin_id as bin_id, sum(p.qty) as qty
            from public.dispatch_picks p
            join public.stock_movements m on m.id = p.movement_id
           where p.dispatch_id = p_id and p.put_back_movement_id is null
           group by p.item_id, p.serial_id, m.to_bin_id) x;
  return app.dispatch_post(p_id, v_moves);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_depart(uuid, text, text, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_depart(uuid, text, text, text) to app_user;
--> statement-breakpoint

-- 16. app.subsidy_applications_guard(), as 0340 has it, with J8's serial check in its
--     `material>installation` branch beside J4's order-line check, so a direct update of the stage
--     is refused too (dcr_serials_unvalidated).
create or replace function app.subsidy_applications_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_writes boolean;
  v_edge text;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
begin
  if not app.request_is_person() then
    raise exception 'only a person moves a subsidy application' using errcode = '42501';
  end if;
  v_edge := old.state || '>' || new.state;
  if old.state in ('completed', 'cancelled') then
    raise exception 'the subsidy flow has ended'
      using errcode = 'check_violation', constraint = 'subsidy_flow_closed';
  end if;
  v_writes := app.has_perm('projects.write:entity')
              or (app.has_perm('projects.write:own') and app.project_is_mine(old.project_id));
  -- The portal's and the bill's facts are written by whoever writes the project, as
  -- projects.subsidy.application.update asks; an approver or a QC signer alone changes none.
  if (new.portal_application_no, new.consumer_no, new.discom, new.sanctioned_load_kw,
      new.load_enhancement_required, new.registered_on, new.feasibility_approved_on,
      new.net_meter_installed_on, new.inspected_on)
     is distinct from
     (old.portal_application_no, old.consumer_no, old.discom, old.sanctioned_load_kw,
      old.load_enhancement_required, old.registered_on, old.feasibility_approved_on,
      old.net_meter_installed_on, old.inspected_on)
     and not v_writes then
    raise exception 'projects.write changes the subsidy details' using errcode = '42501';
  end if;
  -- The lock: set only by the move out of feasibility; the load never changes once it is set.
  if old.sanctioned_load_locked_at is not null
     and new.sanctioned_load_kw is distinct from old.sanctioned_load_kw then
    raise exception 'the sanctioned load is locked'
      using errcode = 'check_violation', constraint = 'sanctioned_load_locked';
  end if;
  new.sanctioned_load_locked_at := old.sanctioned_load_locked_at;
  -- Frozen while the feasibility approval is waiting for its decision, so the approver locks the
  -- load the gate was sent with; a return opens it again.
  if new.sanctioned_load_kw is distinct from old.sanctioned_load_kw
     and exists (select 1 from public.subsidy_gates g
                  where g.application_id = old.id and g.gate = 'feasibility'
                    and g.state in ('submitted', 'approved')) then
    raise exception 'the sanctioned load is under review'
      using errcode = 'check_violation', constraint = 'sanctioned_load_under_review';
  end if;
  if new.load_enhancement_required is distinct from old.load_enhancement_required
     and old.state <> 'survey' then
    raise exception 'the load increase is decided at the survey'
      using errcode = 'check_violation', constraint = 'subsidy_load_decided';
  end if;
  if (new.registered_on is distinct from old.registered_on and new.registered_on > v_today)
     or (new.feasibility_approved_on is distinct from old.feasibility_approved_on
         and new.feasibility_approved_on > v_today)
     or (new.net_meter_installed_on is distinct from old.net_meter_installed_on
         and new.net_meter_installed_on > v_today)
     or (new.inspected_on is distinct from old.inspected_on and new.inspected_on > v_today)
     or (new.subsidy_credited_on is distinct from old.subsidy_credited_on
         and new.subsidy_credited_on > v_today) then
    raise exception 'a date of the subsidy is after today'
      using errcode = 'check_violation', constraint = 'subsidy_date_in_future';
  end if;
  if new.state is not distinct from old.state then
    return new;
  end if;

  if new.state = 'cancelled' then
    if not app.has_perm('projects.write:entity') then
      raise exception 'projects.write for the company cancels the flow' using errcode = '42501';
    end if;
    return new;
  end if;
  if v_edge = 'dbt_tracking>completed' then
    if not app.has_perm('projects.write:entity') then
      raise exception 'projects.write for the company records the subsidy' using errcode = '42501';
    end if;
  elsif v_edge in ('survey>load_enhancement', 'survey>portal_registration',
                   'load_enhancement>portal_registration', 'agreement>material',
                   'material>installation', 'installation>qc') then
    if not v_writes then
      raise exception 'projects.write moves the flow' using errcode = '42501';
    end if;
  elsif v_edge = 'qc>net_metering' then
    if not app.has_perm('projects.qc.signoff:entity') then
      raise exception 'projects.qc.signoff signs off the QC' using errcode = '42501';
    end if;
  elsif v_edge in ('portal_registration>feasibility', 'feasibility>agreement',
                   'net_metering>dbt_tracking') then
    if not app.has_perm('projects.gate.approve:entity') then
      raise exception 'projects.gate.approve leaves a gated stage' using errcode = '42501';
    end if;
    if not exists (select 1 from public.subsidy_gates g
                    where g.application_id = old.id and g.gate = old.state and g.state = 'approved') then
      raise exception 'the stage''s gate is not approved'
        using errcode = 'check_violation', constraint = 'subsidy_gate_open';
    end if;
  else
    raise exception 'the subsidy flow has no move %', v_edge
      using errcode = 'check_violation', constraint = 'subsidy_stage_move';
  end if;
  if (v_edge = 'survey>load_enhancement' and not new.load_enhancement_required)
     or (v_edge = 'survey>portal_registration' and new.load_enhancement_required) then
    raise exception 'the survey decides whether the load is increased first'
      using errcode = 'check_violation', constraint = 'subsidy_load_decided';
  end if;
  -- Every move guarded by the stage's documents, the gated ones included, asks them again.
  if v_edge in ('survey>load_enhancement', 'survey>portal_registration',
                'load_enhancement>portal_registration', 'portal_registration>feasibility',
                'feasibility>agreement', 'agreement>material', 'installation>qc',
                'qc>net_metering', 'net_metering>dbt_tracking')
     and exists (select 1 from app.project_missing_documents(old.project_id, old.state)) then
    raise exception 'the stage''s mandatory documents are not filed'
      using errcode = 'check_violation', constraint = 'subsidy_documents_missing';
  end if;
  -- The order's solar modules: at least one, every one DCR (dcrRule(), question 5 (a)); then each
  -- serial that went out (J8).
  if v_edge = 'material>installation' then
    if not exists (select 1 from app.subsidy_module_lines(old.project_id) m where m.qty > 0) then
      raise exception 'the order has no solar modules'
        using errcode = 'check_violation', constraint = 'subsidy_modules_missing';
    end if;
    if exists (select 1 from app.subsidy_module_lines(old.project_id) m
                where m.qty > 0 and not m.is_dcr) then
      raise exception 'a solar module of the order is not DCR'
        using errcode = 'check_violation', constraint = 'subsidy_modules_not_dcr';
    end if;
    -- J8: every solar module serial that went out on the order's departed and delivered
    -- dispatches is DCR-valid, and at least one went out (app.dcr_project_check()).
    if pg_catalog.jsonb_array_length(app.dcr_project_check(old.project_id) -> 'problems') > 0 then
      raise exception 'a solar module serial of the project is not DCR-valid'
        using errcode = 'check_violation', constraint = 'dcr_serials_unvalidated';
    end if;
  end if;
  if v_edge = 'feasibility>agreement' then
    if new.sanctioned_load_kw is null then
      raise exception 'the sanctioned load is not recorded'
        using errcode = 'check_violation', constraint = 'sanctioned_load_missing';
    end if;
    new.sanctioned_load_locked_at := pg_catalog.now();
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.subsidy_applications_guard() from public, readonly_reporter;
