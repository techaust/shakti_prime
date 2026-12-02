-- HR3 the incentive engine (docs/03-roadmap-appendix/phase5.md §8.3, question 8 (a), PRD HR-03,
-- DATABASE §6.8, SECURITY §3.2 and §3.3): the row security of incentive_rules, their slabs,
-- incentive_closes and the incentive ledger incentive_accruals, and the definers through which the
-- platform (system:workers, the platform-only hr.incentives.process) closes a month from R1's own
-- figures and moves each accrual on its confirming event, and HR (hr.incentive.manage, in person)
-- publishes rules, confirms a closed month and cancels a partner's accrual a credit note settled.
--
-- No request role writes any of the four tables. A person reads their own ledger rows
-- (hr.incentive.read at own scope); HR and the Executive read the company's (hr.incentive.read or
-- hr.incentive.manage for every company), and the rules only with hr.incentive.manage. Nobody else
-- reads a row: not a team lead, Accounts, an agent or the reporting role. The ledger is append-only,
-- even to its owner; every undo is a new row.

-- 1. hr.incentives.process is platform-only, like the workers' grants: the thirty keys of the J9
--    migration (W2's nineteen, J1's projects.draft, H2's inventory.reservations.process, FN1's
--    finance.milestones.process, U2's procurement.reorder.draft and procurement.po.print, TC2's
--    tally.connector.sync, FN3's finance.reminders.process, D2's inventory.eway.watch, AU1's
--    agents.autonomy.demote, TC3's finance.recon.match and J9's projects.reminders.process) and
--    J7's documents.classify (j7_document_collection_rls, main's latest), kept, and this one.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- FN3 payment reminders
               'finance.reminders.process',
               -- D2 the e-way bill watch
               'inventory.eway.watch',
               -- AU1 the nightly demotion check
               'agents.autonomy.demote',
               -- TC3 reconciling Tally vouchers
               'finance.recon.match',
               -- J9 visit reminders
               'projects.reminders.process',
               -- J7 a customer's document from WhatsApp
               'documents.classify',
               -- HR3 the incentive close and ledger
               'hr.incentives.process']::text[]
$$;
--> statement-breakpoint

-- 2. Append-only: a rule's version and its slabs, and the ledger, never change. A month's close
--    changes once, by its confirmation (app.incentive_closes_guard()).
create trigger incentive_rules_append_only before update or delete on incentive_rules
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create trigger incentive_rule_slabs_append_only before update or delete on incentive_rule_slabs
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create trigger incentive_accruals_append_only before update or delete on incentive_accruals
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create or replace function app.incentive_closes_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.confirmed_at is not null
     or (pg_catalog.to_jsonb(new) - array['confirmed_at', 'confirmed_by'])
        is distinct from (pg_catalog.to_jsonb(old) - array['confirmed_at', 'confirmed_by']) then
    raise exception 'a closed month changes only by its confirmation, once' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_closes_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger incentive_closes_guard before update or delete on incentive_closes
  for each row execute function app.incentive_closes_guard();
--> statement-breakpoint

-- 3. The ledger's order (the incentive-accrual machine): a movement names an earned accrual of its
--    company, follows its newest row by one, carries its payee, rule, order and amount and nothing
--    of the month's figures, and moves it only as the machine allows: release from accrued or
--    withdrawn, withdraw from released, cancel from accrued or withdrawn. Two movements of one
--    accrual at once are taken one after the other (the accrual's row is locked).
create or replace function app.incentive_accruals_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  a public.incentive_accruals;
  v_last public.incentive_accruals;
begin
  if new.kind = 'accrue' then
    return new;
  end if;
  select * into a from public.incentive_accruals x
   where x.id = new.accrual_id and x.kind = 'accrue' for update;
  if not found or a.entity_id <> new.entity_id then
    raise exception 'a movement names an accrual of its company' using errcode = '23503';
  end if;
  if a.outcome <> 'earned' then
    raise exception 'only an earned accrual moves' using errcode = '42501';
  end if;
  select * into v_last from public.incentive_accruals x
   where x.id = a.id or x.accrual_id = a.id
   order by x.seq desc limit 1;
  if new.seq <> v_last.seq + 1
     or not ((new.kind = 'release' and v_last.state in ('accrued', 'withdrawn'))
             or (new.kind = 'withdraw' and v_last.state = 'released')
             or (new.kind = 'cancel' and v_last.state in ('accrued', 'withdrawn'))) then
    raise exception 'an accrual moves only as the incentive-accrual machine allows'
      using errcode = '40001', constraint = 'incentive_accrual_moved';
  end if;
  if (new.user_id, new.partner_id, new.commission_accrual_id, new.rule_id, new.sales_order_id,
      new.amount)
       is distinct from (a.user_id, a.partner_id, a.commission_accrual_id, a.rule_id,
                         a.sales_order_id, a.amount)
     or new.month is not null or new.metric is not null or new.target is not null
     or new.actual is not null or new.slab_pct is not null or new.rate is not null
     or new.measure is not null then
    raise exception 'a movement carries its accrual''s payee, order and amount alone'
      using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_accruals_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger incentive_accruals_guard before insert on incentive_accruals
  for each row execute function app.incentive_accruals_guard();
--> statement-breakpoint

-- 4. Row security, forced and failing closed on both pools. Nobody but the definers below writes.
alter table incentive_rules enable row level security;
--> statement-breakpoint
alter table incentive_rules force row level security;
--> statement-breakpoint
create policy incentive_rules_read on incentive_rules for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.incentive.manage:all')));
--> statement-breakpoint
alter table incentive_rule_slabs enable row level security;
--> statement-breakpoint
alter table incentive_rule_slabs force row level security;
--> statement-breakpoint
create policy incentive_rule_slabs_read on incentive_rule_slabs for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.incentive.manage:all')));
--> statement-breakpoint
-- A closed month names no figure: every reader of a statement may see which months are closed.
alter table incentive_closes enable row level security;
--> statement-breakpoint
alter table incentive_closes force row level security;
--> statement-breakpoint
create policy incentive_closes_read on incentive_closes for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('hr.incentive.read:own'))
       or (select app.has_perm('hr.incentive.manage:all'))));
--> statement-breakpoint
alter table incentive_accruals enable row level security;
--> statement-breakpoint
alter table incentive_accruals force row level security;
--> statement-breakpoint
create policy incentive_accruals_read on incentive_accruals for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((user_id = (select app.user_id()) and (select app.has_perm('hr.incentive.read:own')))
       or (select app.has_perm('hr.incentive.read:all'))
       or (select app.has_perm('hr.incentive.manage:all'))));
--> statement-breakpoint
revoke all on incentive_rules, incentive_rule_slabs, incentive_closes, incentive_accruals
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on incentive_rules, incentive_rule_slabs, incentive_closes, incentive_accruals
  to app_user, app_reader;
--> statement-breakpoint

-- 5. R1's figures, counted in one place for its progress (app.target_actuals()) and for the month's
--    close (app.incentive_actuals()). Neither helper is a definer and no request role may execute
--    either (the schema's default privileges give app_user every app function, so it is revoked
--    too): only the two definers call them.
--    The orders a person confirmed in the period and that are not cancelled, each with the kW it
--    counts: the lead's for the first such order of each lead (in order of confirmation), the kW
--    of the lead's newest in-bounds sizing made before that confirmation (the recommended kWp of a
--    rooftop sizing, the standard motor kW of a pump sizing, 0 when there is none); 0 for every
--    other order. Their count is R1's orders and their kW's sum R1's kW.
create or replace function app.target_counted_orders(p_entity smallint, p_from timestamptz,
                                                     p_to timestamptz, p_users uuid[])
  returns table (subject_id uuid, sales_order_id uuid, confirmed_at timestamptz, kw numeric)
  language sql stable set search_path = '' as $$
  with counted as (
    select so.id, so.entity_id, so.confirmed_by, so.confirmed_at, so.opportunity_id,
           so.opportunity_id is not null
             and pg_catalog.row_number() over (partition by so.confirmed_by, so.opportunity_id
                                               order by so.confirmed_at, so.id) = 1 as first_of_lead
      from public.sales_orders so
     where so.confirmed_by = any (p_users) and so.entity_id = p_entity
       and so.confirmed_at >= p_from and so.confirmed_at < p_to
       and so.state <> 'cancelled')
  select c.confirmed_by, c.id, c.confirmed_at, coalesce(z.kw, 0)
    from counted c
    left join lateral (
      select case sz.kind
               when 'rooftop' then (sz.result_json -> 'rooftop' ->> 'recommendedKwp')::numeric
               else (sz.result_json -> 'power' ->> 'standardKw')::numeric
             end as kw
        from public.sizings sz
       where c.first_of_lead
         and sz.opportunity_id = c.opportunity_id
         and sz.entity_id = c.entity_id
         and sz.in_bounds
         and sz.created_at <= c.confirmed_at
       order by sz.created_at desc, sz.id desc
       limit 1) z on true
$$;
--> statement-breakpoint
-- What the people in `p_users` did in a company between two instants (R1's definition, unchanged):
--    - calls: the calls the person logged (started in the period);
--    - qualified: the leads the person moved to the stage keyed qualified (each lead once);
--    - orders and kw: app.target_counted_orders(), counted and summed (the kW to two decimals).
create or replace function app.target_actuals_figures(p_entity smallint, p_from timestamptz,
                                                      p_to timestamptz, p_users uuid[])
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric)
  language sql stable set search_path = '' as $$
  select s.id,
         coalesce(c.n, 0), coalesce(q.n, 0), coalesce(o.n, 0),
         round(coalesce(o.kw, 0), 2)
    from (select distinct x as id from unnest(p_users) as x) s
    left join (select ca.caller_id as id, count(*)::integer as n
                 from public.calls ca
                where ca.caller_id = any (p_users) and ca.entity_id = p_entity
                  and ca.started_at >= p_from and ca.started_at < p_to
                group by ca.caller_id) c on c.id = s.id
    left join (select a.actor_principal_id as id,
                      count(distinct a.opportunity_id)::integer as n
                 from public.activities a
                where a.actor_principal_id = any (p_users) and a.entity_id = p_entity
                  and a.type = 'stage_moved'
                  and a.payload_json ->> 'toStageKey' = 'qualified'
                  and a.created_at >= p_from and a.created_at < p_to
                group by a.actor_principal_id) q on q.id = s.id
    left join (select co.subject_id as id, count(*)::integer as n, sum(co.kw) as kw
                 from app.target_counted_orders(p_entity, p_from, p_to, p_users) co
                group by co.subject_id) o on o.id = s.id
$$;
--> statement-breakpoint
revoke execute on function app.target_counted_orders(smallint, timestamptz, timestamptz, uuid[]),
  app.target_actuals_figures(smallint, timestamptz, timestamptz, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 6. app.target_actuals() (R1, 0127): its checks word for word; its counting moved into
--    app.target_actuals_figures() above, with the same meaning.
create or replace function app.target_actuals(p_entity smallint, p_from timestamptz,
                                              p_to timestamptz, p_users uuid[])
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or coalesce(current_setting('app.role', true), '') like 'agent:%'
     or coalesce(current_setting('app.role', true), '') like 'system:%'
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not (app.has_perm('sales.targets.write:entity') or app.has_perm('sales.targets.write:all'))
     and exists (
       select 1 from unnest(p_users) as u(id)
        where u.id <> app.user_id()
          and not (app.has_perm('sales.targets.write:team')
                   and app.team_id() is not null
                   and exists (select 1 from public.user_entity_roles r
                                where r.user_id = u.id and r.entity_id = p_entity
                                  and r.team_id = app.team_id()))) then
    raise exception 'progress is answered for yourself, or for your team to a team lead'
      using errcode = '42501';
  end if;
  return query
    select f.subject_id, f.calls_n, f.qualified_n, f.orders_n, f.kw_n
      from app.target_actuals_figures(p_entity, p_from, p_to, p_users) f;
end
$$;
--> statement-breakpoint
revoke execute on function app.target_actuals(smallint, timestamptz, timestamptz, uuid[])
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.target_actuals(smallint, timestamptz, timestamptz, uuid[])
  to app_user, app_reader;
--> statement-breakpoint

-- 7. Who works the ledger in a company of the request: the platform (hr.incentives.process, held
--    only by system:workers) or a person with hr.incentive.manage for every company. Anyone else is
--    refused. Called only by the HR3 definers.
create or replace function app.incentive_caller(p_entity smallint) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if app.has_perm('hr.incentives.process:all') then
    return 'platform';
  end if;
  if app.request_is_person() and app.has_perm('hr.incentive.manage:all') then
    return 'person';
  end if;
  raise exception 'hr.incentives.process or hr.incentive.manage is required' using errcode = '42501';
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_caller(smallint)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 8. What last left an order owing nothing, as TC3 decides it (the owner's decision of 01-12-2026 on
--    TC3's finding 8): 'receipt' when a Tally receipt's link did, the moment app.recon_link()
--    releases a partner's commission and TC3 emits finance.order.paid; 'credit_note' when a credit
--    note's link did; null while the order owes, when it is cancelled, or when a waiver or a
--    cancelled payment did rather than a link. The order is open, owes nothing
--    (app.recon_order_balance()), has a milestone paid and no cancelled one left owing; the newest
--    payment still standing names the voucher whose link left nothing owed, provided no milestone
--    was waived after it (a waiver after the last payment is what left nothing owed). For the
--    definers only.
create or replace function app.incentive_order_settlement(p_order uuid) returns text
  language sql stable set search_path = '' as $$
  select case
           when so.state = 'cancelled'
                or not exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = so.id and m.state = 'paid')
                or exists (select 1 from public.payment_milestones m
                            where m.sales_order_id = so.id and m.state = 'cancelled'
                              and m.paid_amount < m.amount)
                or app.recon_order_balance(so.id) <> 0 then null
           else (select case
                          when exists (select 1 from public.payment_milestones m
                                        where m.sales_order_id = so.id and m.state = 'waived'
                                          and m.waived_at > p.created_at) then null
                          when p.source = 'tally_receipt' then 'receipt'
                          when p.source = 'tally_credit_note' then 'credit_note'
                        end
                   from public.payments p
                  where p.sales_order_id = so.id and p.reverses_id is null and p.amount > 0
                    and not exists (select 1 from public.payments r where r.reverses_id = p.id)
                  order by p.created_at desc, p.id desc
                  limit 1)
         end
    from public.sales_orders so
   where so.id = p_order
$$;
--> statement-breakpoint
revoke execute on function app.incentive_order_settlement(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 8a. Whether an order is paid by its Tally receipts now: a receipt's link left it owing nothing
--     (app.incentive_order_settlement()). For the definers only.
create or replace function app.incentive_order_paid(p_order uuid) returns boolean
  language sql stable set search_path = '' as $$
  select app.incentive_order_settlement(p_order) is not distinct from 'receipt'
$$;
--> statement-breakpoint
revoke execute on function app.incentive_order_paid(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 8b. The orders named locked against TC3's links and undoing until the transaction ends, in the
--     order of their ids: app.recon_link() and app.recon_undo() lock the voucher and then the order
--     (for update), so a payment's link or undo waits for an HR3 move that read the order, and an
--     HR3 move waits for a link or undo under way and then reads what it committed. HR3 locks no
--     voucher, so it never holds what TC3 waits on before the order. For the definers only, called
--     in a statement of its own before the order's payment is read.
create or replace function app.incentive_lock_orders(p_orders uuid[]) returns void
  language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from public.sales_orders so
    where so.id = any (coalesce(p_orders, '{}'::uuid[]))
    order by so.id
    for share;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_lock_orders(uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 9. R1's figures for the platform's close (hr.incentives.process alone; a person reads them
--    through app.target_actuals()): the same figures, and for orders and kW the orders counted,
--    each with its kW, in order of confirmation.
create or replace function app.incentive_actuals(p_entity smallint, p_from timestamptz,
                                                 p_to timestamptz, p_users uuid[])
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric, orders jsonb)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone reads the close''s figures' using errcode = '42501';
  end if;
  return query
    select f.subject_id, f.calls_n, f.qualified_n, f.orders_n, f.kw_n,
           coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                              'orderId', co.sales_order_id, 'kw', co.kw::text)
                              order by co.confirmed_at, co.sales_order_id)
                       from app.target_counted_orders(p_entity, p_from, p_to,
                                                      array[f.subject_id]) co), '[]'::jsonb)
      from app.target_actuals_figures(p_entity, p_from, p_to, p_users) f;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_actuals(smallint, timestamptz, timestamptz, uuid[])
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_actuals(smallint, timestamptz, timestamptz, uuid[])
  to app_user;
--> statement-breakpoint

-- 10. What a month's close of a company works from: whether it is closed, the rules in force for
--     the month (per role and metric the newest version whose month is on or before it, archived
--     ones left out) with their slabs, and every person holding one of their roles in the company
--     now, with their monthly caller target per metric in force for the month as it stood at the
--     month's end in India (the newest row whose month is on or before it, set before the month
--     ended; 0 is no target), so a target set after the month ended never changes its pay. Team,
--     week and day targets are not read. Platform only.
create or replace function app.incentive_close_facts(p_entity smallint, p_month date)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone closes a month' using errcode = '42501';
  end if;
  return (
    with in_force as (
      select distinct on (r.role_key, r.metric) r.*
        from public.incentive_rules r
       where r.entity_id = p_entity and r.effective_from <= p_month
       order by r.role_key, r.metric, r.version desc),
    live as (select * from in_force where not in_force.archived)
    select pg_catalog.jsonb_build_object(
             'closed', exists (select 1 from public.incentive_closes c
                                where c.entity_id = p_entity and c.month = p_month),
             'rules', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'id', l.id, 'roleKey', l.role_key, 'metric', l.metric, 'mode', l.mode,
                        'releaseOn', l.release_on,
                        'slabs', coalesce((
                          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                   'fromPct', s.from_pct::text, 'perUnit', s.per_unit::text)
                                   order by s.from_pct)
                            from public.incentive_rule_slabs s
                           where s.rule_id = l.id), '[]'::jsonb))
                        order by l.role_key, l.metric)
                 from live l), '[]'::jsonb),
             'people', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'userId', u.user_id, 'roleKey', ro.key,
                        'targets', coalesce((
                          select pg_catalog.jsonb_object_agg(t.metric, t.value::text)
                            from (select distinct on (t.metric) t.metric, t.value
                                    from public.targets t
                                   where t.entity_id = p_entity and t.scope = 'caller'
                                     and t.subject_id = u.user_id and t.period = 'month'
                                     and t.starts_on <= p_month
                                     and t.set_at < (p_month + interval '1 month')::timestamp
                                                      at time zone 'Asia/Kolkata'
                                   order by t.metric, t.starts_on desc, t.set_at desc, t.id desc) t),
                          '{}'::jsonb))
                        order by u.user_id)
                 from public.user_entity_roles u
                 join public.roles ro on ro.id = u.role_id
                where u.entity_id = p_entity
                  and ro.key in (select l.role_key from live l)), '[]'::jsonb)));
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_close_facts(smallint, date)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_close_facts(smallint, date) to app_user;
--> statement-breakpoint

-- 11. Which of the orders are paid by their receipts now (app.incentive_order_paid()), read once
--     they are locked against TC3 (app.incentive_lock_orders()), so none is paid or unpaid before
--     the close commits. Platform only.
create or replace function app.incentive_orders_paid(p_entity smallint, p_orders uuid[])
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone reads an order''s payment here' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(p_orders);
  return coalesce((select pg_catalog.array_agg(so.id order by so.id)
                     from public.sales_orders so
                    where so.id = any (p_orders) and so.entity_id = p_entity
                      and app.incentive_order_paid(so.id)), '{}'::uuid[]);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_orders_paid(smallint, uuid[])
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_orders_paid(smallint, uuid[]) to app_user;
--> statement-breakpoint

-- 12. The months a company's daily close still owes, oldest first and at most p_limit: each month
--     ended in India, from the earlier of the month of the company's earliest rule and that of its
--     earliest referral partner's commission copied into the ledger, not closed yet. A company with
--     neither owes none. Platform only.
create or replace function app.incentive_months_due(p_entity smallint, p_limit integer)
  returns date[]
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone closes a month' using errcode = '42501';
  end if;
  return coalesce((
    select pg_catalog.array_agg(d.m order by d.m)
      from (select g::date as m
              from pg_catalog.generate_series(
                     least(
                       (select min(r.effective_from) from public.incentive_rules r
                         where r.entity_id = p_entity),
                       (select min(a.month) from public.incentive_accruals a
                         where a.entity_id = p_entity and a.partner_id is not null
                           and a.kind = 'accrue'))::timestamp,
                     (pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Asia/Kolkata')
                       - interval '1 month'),
                     interval '1 month') g
             where not exists (select 1 from public.incentive_closes c
                                where c.entity_id = p_entity and c.month = g::date)
             order by g
             limit p_limit) d), '{}'::date[]);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_months_due(smallint, integer)
  from public, readonly_reporter;
--> statement-breakpoint
-- The daily job reads it on the read-only pool, as the platform (checked inside).
grant execute on function app.incentive_months_due(smallint, integer) to app_user, app_reader;
--> statement-breakpoint

-- 13. A movement of an accrual (p_row: id, accrualId, kind, eventId, reason) from the state the
--     caller saw (p_from), its fields taken from the accrual; app.incentive_accruals_guard() checks
--     the order of rows again. For the definers only.
create or replace function app.incentive_insert_movement(p_row jsonb, p_from text) returns void
  language plpgsql volatile set search_path = '' as $$
declare
  a public.incentive_accruals;
  v_last public.incentive_accruals;
  v_kind text := p_row ->> 'kind';
begin
  select * into a from public.incentive_accruals x
   where x.id = (p_row ->> 'accrualId')::uuid and x.kind = 'accrue' for update;
  if not found then
    raise exception 'no such accrual' using errcode = '23503';
  end if;
  select * into v_last from public.incentive_accruals x
   where x.id = a.id or x.accrual_id = a.id order by x.seq desc limit 1;
  if v_last.state is distinct from p_from then
    raise exception 'the accrual moved meanwhile'
      using errcode = '40001', constraint = 'incentive_accrual_moved';
  end if;
  insert into public.incentive_accruals
    (id, entity_id, accrual_id, seq, kind, state, user_id, partner_id, commission_accrual_id,
     rule_id, sales_order_id, amount, released_on_event, reason, created_by)
  values ((p_row ->> 'id')::uuid, a.entity_id, a.id, v_last.seq + 1, v_kind,
          case v_kind when 'release' then 'released' when 'withdraw' then 'withdrawn'
                      else 'cancelled' end,
          a.user_id, a.partner_id, a.commission_accrual_id, a.rule_id, a.sales_order_id, a.amount,
          (p_row ->> 'eventId')::uuid, p_row ->> 'reason', app.user_id());
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_insert_movement(jsonb, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 14. A month's close recorded (p: id, entityId, month, accruals [...], releases [{id,
--     accrualId}]), by the platform, once per company and month: a second close of the month, even
--     one running at the same moment, records nothing and answers false. The month has ended in
--     India. Each accrual names a live rule in force for the month, a person holding its role in
--     the company, and for an order part an order the person confirmed in the month, not cancelled.
--     Every order part of a rule released on payment whose order its receipts have paid already is
--     released at once (`releases`), and no other: the orders are locked against TC3 first
--     (app.incentive_lock_orders(), as the close's read of their payment locked them), so a link or
--     undo waits for the close and its event's worker then finds the accruals. Answers true.
create or replace function app.incentive_close_record(p jsonb) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  v_month date := (p ->> 'month')::date;
  v_from timestamptz := v_month::timestamp at time zone 'Asia/Kolkata';
  v_to timestamptz := (v_month + interval '1 month')::timestamp at time zone 'Asia/Kolkata';
  v_rows jsonb := coalesce(p -> 'accruals', '[]'::jsonb);
  v_releases jsonb := coalesce(p -> 'releases', '[]'::jsonb);
  r jsonb;
  v_n integer;
begin
  if app.incentive_caller(v_entity) <> 'platform' then
    raise exception 'the platform alone closes a month' using errcode = '42501';
  end if;
  if extract(day from v_month) <> 1 or v_to > pg_catalog.now() then
    raise exception 'the month has not ended in India'
      using errcode = 'check_violation', constraint = 'incentive_month_open';
  end if;
  insert into public.incentive_closes (id, entity_id, month, closed_by)
  values ((p ->> 'id')::uuid, v_entity, v_month, app.user_id())
  on conflict (entity_id, month) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return false;
  end if;
  perform app.incentive_lock_orders(
    (select pg_catalog.array_agg((x ->> 'orderId')::uuid)
       from pg_catalog.jsonb_array_elements(v_rows) x
      where (x ->> 'orderId') is not null));
  insert into public.incentive_accruals
    (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month, metric, target, actual,
     slab_pct, rate, measure, sales_order_id, amount, created_by)
  select (x ->> 'id')::uuid, v_entity, 0, 'accrue', 'accrued', x ->> 'outcome',
         (x ->> 'userId')::uuid, ru.id, v_month, ru.metric, (x ->> 'target')::numeric,
         (x ->> 'actual')::numeric, (x ->> 'slabPct')::numeric, (x ->> 'rate')::numeric,
         (x ->> 'measure')::numeric, (x ->> 'orderId')::uuid, (x ->> 'amount')::numeric,
         app.user_id()
    from pg_catalog.jsonb_array_elements(v_rows) x
    join public.incentive_rules ru
      on ru.id = (x ->> 'ruleId')::uuid and ru.entity_id = v_entity and not ru.archived
         and ru.id = (select r2.id from public.incentive_rules r2
                       where r2.entity_id = v_entity and r2.role_key = ru.role_key
                         and r2.metric = ru.metric and r2.effective_from <= v_month
                       order by r2.version desc limit 1)
   where exists (select 1 from public.user_entity_roles u
                   join public.roles ro on ro.id = u.role_id
                  where u.user_id = (x ->> 'userId')::uuid and u.entity_id = v_entity
                    and ro.key = ru.role_key)
     and ((x ->> 'orderId') is null
          or exists (select 1 from public.sales_orders so
                      where so.id = (x ->> 'orderId')::uuid and so.entity_id = v_entity
                        and so.confirmed_by = (x ->> 'userId')::uuid
                        and so.confirmed_at >= v_from and so.confirmed_at < v_to
                        and so.state <> 'cancelled'));
  get diagnostics v_n = row_count;
  if v_n <> pg_catalog.jsonb_array_length(v_rows) then
    raise exception 'an accrual names a rule, person or order outside the month''s close'
      using errcode = 'check_violation';
  end if;
  if (select coalesce(pg_catalog.array_agg(a.id order by a.id), '{}'::uuid[])
        from public.incentive_accruals a
        join public.incentive_rules ru on ru.id = a.rule_id
       where a.entity_id = v_entity and a.month = v_month and a.kind = 'accrue'
         and a.user_id is not null and a.outcome = 'earned' and ru.release_on = 'order_paid'
         and app.incentive_order_paid(a.sales_order_id))
     is distinct from
     (select coalesce(pg_catalog.array_agg(distinct (x ->> 'accrualId')::uuid
                                           order by (x ->> 'accrualId')::uuid), '{}'::uuid[])
        from pg_catalog.jsonb_array_elements(v_releases) x)
     or (select count(*) from pg_catalog.jsonb_array_elements(v_releases))
        <> (select count(distinct x ->> 'accrualId')
              from pg_catalog.jsonb_array_elements(v_releases) x) then
    raise exception 'the parts released at the close are those of orders their receipts paid'
      using errcode = '40001', constraint = 'incentive_accrual_moved';
  end if;
  for r in select * from pg_catalog.jsonb_array_elements(v_releases) loop
    perform app.incentive_insert_movement(
      pg_catalog.jsonb_build_object('id', r ->> 'id', 'accrualId', r ->> 'accrualId',
                                    'kind', 'release'), 'accrued');
  end loop;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_close_record(jsonb)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_close_record(jsonb) to app_user;
--> statement-breakpoint

-- 15. An order's accruals as the order stands now, for the platform's moves on its events: its
--     state, whether its receipts have paid it (app.incentive_order_paid()), and each earned accrual
--     of it with its newest state, the events that have moved it already, its rule's release, and
--     for a partner's whether TC3 released the commission and whether S2 cancelled it. Read once
--     the order is locked against TC3 (app.incentive_lock_orders()), so a link or undo under way is
--     read as it committed and one to come waits for the move. Null for an order outside the
--     company. Platform only.
create or replace function app.incentive_order_facts(p_entity smallint, p_order uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone moves an order''s incentives' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(array[p_order]);
  return (
    select pg_catalog.jsonb_build_object(
             'orderId', so.id, 'state', so.state, 'paid', app.incentive_order_paid(so.id),
             'accruals', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'id', a.id,
                        'state', (select x.state from public.incentive_accruals x
                                   where x.id = a.id or x.accrual_id = a.id
                                   order by x.seq desc limit 1),
                        'events', coalesce((select pg_catalog.jsonb_agg(x.released_on_event
                                                                        order by x.seq)
                                              from public.incentive_accruals x
                                             where x.accrual_id = a.id
                                               and x.released_on_event is not null), '[]'::jsonb),
                        'partner', a.partner_id is not null,
                        'releaseOn', ru.release_on,
                        'commissionReleased', c.released_at is not null,
                        'commissionCancelled', coalesce(c.state = 'cancelled', false))
                        order by a.id)
                 from public.incentive_accruals a
                 left join public.incentive_rules ru on ru.id = a.rule_id
                 left join public.commission_accruals c on c.id = a.commission_accrual_id
                where a.sales_order_id = so.id and a.entity_id = so.entity_id
                  and a.kind = 'accrue' and a.outcome = 'earned'), '[]'::jsonb))
      from public.sales_orders so
     where so.id = p_order and so.entity_id = p_entity);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_order_facts(smallint, uuid)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_order_facts(smallint, uuid) to app_user;
--> statement-breakpoint

-- 16. A referral partner's commission as S2 recorded it, for its copy into the ledger: whether TC3
--     released it or S2 cancelled it, and its copy if it is copied already, read once its order is
--     locked against TC3 (app.incentive_lock_orders()), so TC3's release under way is read as it
--     committed and one to come waits for the copy. Null for a commission outside the company.
--     Platform only.
create or replace function app.incentive_commission_facts(p_entity smallint, p_commission uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone copies a commission' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(
    array(select c.sales_order_id from public.commission_accruals c
           where c.id = p_commission and c.entity_id = p_entity));
  return (
    select pg_catalog.jsonb_build_object(
             'id', c.id, 'orderId', c.sales_order_id,
             'released', c.released_at is not null, 'cancelled', c.state = 'cancelled',
             'copyId', (select a.id from public.incentive_accruals a
                         where a.commission_accrual_id = c.id and a.kind = 'accrue'))
      from public.commission_accruals c
     where c.id = p_commission and c.entity_id = p_entity);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_commission_facts(smallint, uuid)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_commission_facts(smallint, uuid) to app_user;
--> statement-breakpoint

-- 17. A partner's commission copied into the ledger (p: id, entityId, commissionAccrualId), its
--     partner, order, rate, measure and amount from commission_accruals and its month the one in
--     India it was recorded in, once (a second copy answers false). Its order is locked against
--     TC3 first. Platform only.
create or replace function app.incentive_copy_partner(p jsonb) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  v_n integer;
begin
  if app.incentive_caller(v_entity) <> 'platform' then
    raise exception 'the platform alone copies a commission' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(
    array(select c.sales_order_id from public.commission_accruals c
           where c.id = (p ->> 'commissionAccrualId')::uuid and c.entity_id = v_entity));
  insert into public.incentive_accruals
    (id, entity_id, seq, kind, state, outcome, partner_id, commission_accrual_id, month, measure,
     rate, sales_order_id, amount, created_by)
  select (p ->> 'id')::uuid, c.entity_id, 0, 'accrue', 'accrued', 'earned', c.partner_id, c.id,
         (pg_catalog.date_trunc('month', c.created_at at time zone 'Asia/Kolkata'))::date,
         c.measure, c.rate, c.sales_order_id, c.amount, app.user_id()
    from public.commission_accruals c
   where c.id = (p ->> 'commissionAccrualId')::uuid and c.entity_id = v_entity
  on conflict (commission_accrual_id) where kind = 'accrue' do nothing;
  get diagnostics v_n = row_count;
  return v_n = 1;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_copy_partner(jsonb)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_copy_partner(jsonb) to app_user;
--> statement-breakpoint

-- 18. The platform's moves of an order's accruals on its events (p: entityId, rows [{id,
--     accrualId, kind, from, eventId}]), each checked again against the order as it stands:
--     - release: a staff part of a rule released on payment once the order's receipts have paid
--       it; a partner's once TC3 has released the commission;
--     - withdraw: a staff part of a rule released on payment once the order owes again; a
--       partner's once TC3 has withdrawn the commission's release;
--     - cancel: any part of a cancelled order, or of a commission S2 cancelled.
--     The orders are locked against TC3 first (app.incentive_lock_orders()). Answers how many
--     moved.
create or replace function app.incentive_move(p jsonb) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  r jsonb;
  v_ok boolean;
  v_n integer := 0;
begin
  if app.incentive_caller(v_entity) <> 'platform' then
    raise exception 'the platform alone moves an accrual on its event' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(
    array(select a.sales_order_id
            from pg_catalog.jsonb_array_elements(coalesce(p -> 'rows', '[]'::jsonb)) x
            join public.incentive_accruals a
              on a.id = (x ->> 'accrualId')::uuid and a.entity_id = v_entity and a.kind = 'accrue'
           where a.sales_order_id is not null));
  for r in select * from pg_catalog.jsonb_array_elements(coalesce(p -> 'rows', '[]'::jsonb)) loop
    v_ok := null;
    select case r ->> 'kind'
             when 'release' then
               case when a.partner_id is not null then c.released_at is not null
                    else ru.release_on = 'order_paid'
                         and app.incentive_order_paid(a.sales_order_id) end
             when 'withdraw' then
               case when a.partner_id is not null then c.released_at is null
                    else ru.release_on = 'order_paid'
                         and not app.incentive_order_paid(a.sales_order_id) end
             when 'cancel' then
               so.state = 'cancelled' or c.state = 'cancelled'
             else false
           end
      into v_ok
      from public.incentive_accruals a
      left join public.incentive_rules ru on ru.id = a.rule_id
      left join public.commission_accruals c on c.id = a.commission_accrual_id
      left join public.sales_orders so on so.id = a.sales_order_id
     where a.id = (r ->> 'accrualId')::uuid and a.entity_id = v_entity and a.kind = 'accrue';
    if v_ok is not true or (r ->> 'reason') is not null then
      raise exception 'the order does not confirm this move' using errcode = 'check_violation';
    end if;
    perform app.incentive_insert_movement(r, r ->> 'from');
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_move(jsonb) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_move(jsonb) to app_user;
--> statement-breakpoint

-- 19. A closed month as HR confirms it: its close (null while open), whether it is confirmed, and its waiting
--     accruals of rules released when HR confirms the month. A person with hr.incentive.manage.
create or replace function app.incentive_month_facts(p_entity smallint, p_month date)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'person' then
    raise exception 'HR confirms a month' using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'closeId', (select c.id from public.incentive_closes c
                 where c.entity_id = p_entity and c.month = p_month),
    'confirmed', exists (select 1 from public.incentive_closes c
                          where c.entity_id = p_entity and c.month = p_month
                            and c.confirmed_at is not null),
    'accruals', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', a.id, 'state', s.state)
                                  order by a.id)
        from public.incentive_accruals a
        join public.incentive_rules ru on ru.id = a.rule_id and ru.release_on = 'month_confirmed'
        cross join lateral (select x.state from public.incentive_accruals x
                             where x.id = a.id or x.accrual_id = a.id
                             order by x.seq desc limit 1) s
       where a.entity_id = p_entity and a.month = p_month and a.kind = 'accrue'
         and a.outcome = 'earned' and s.state in ('accrued', 'withdrawn')), '[]'::jsonb));
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_month_facts(smallint, date)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_month_facts(smallint, date) to app_user;
--> statement-breakpoint

-- 20. HR confirms a closed month (p: entityId, month, rows [{id, accrualId, from}]): once, and
--     every waiting accrual of a rule released when the month is confirmed is released with it,
--     none left out. A person with hr.incentive.manage. Answers how many it released.
create or replace function app.incentive_confirm_month(p jsonb) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  v_month date := (p ->> 'month')::date;
  v_rows jsonb := coalesce(p -> 'rows', '[]'::jsonb);
  v_named uuid[];
  v_waiting uuid[];
  r jsonb;
  v_n integer;
begin
  if app.incentive_caller(v_entity) <> 'person' then
    raise exception 'HR confirms a month' using errcode = '42501';
  end if;
  update public.incentive_closes c
     set confirmed_at = pg_catalog.now(), confirmed_by = app.user_id()
   where c.entity_id = v_entity and c.month = v_month and c.confirmed_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'the month is not closed, or confirmed already'
      using errcode = '40001', constraint = 'incentive_month_confirmed';
  end if;
  select coalesce(pg_catalog.array_agg((x ->> 'accrualId')::uuid order by (x ->> 'accrualId')::uuid),
                  '{}'::uuid[])
    into v_named from pg_catalog.jsonb_array_elements(v_rows) x;
  select coalesce(pg_catalog.array_agg(a.id order by a.id), '{}'::uuid[]) into v_waiting
    from public.incentive_accruals a
    join public.incentive_rules ru on ru.id = a.rule_id and ru.release_on = 'month_confirmed'
   where a.entity_id = v_entity and a.month = v_month and a.kind = 'accrue'
     and a.outcome = 'earned'
     and (select x.state from public.incentive_accruals x
           where x.id = a.id or x.accrual_id = a.id order by x.seq desc limit 1)
         in ('accrued', 'withdrawn');
  if v_named <> v_waiting then
    raise exception 'the month''s accruals moved meanwhile'
      using errcode = '40001', constraint = 'incentive_accrual_moved';
  end if;
  for r in select * from pg_catalog.jsonb_array_elements(v_rows) loop
    perform app.incentive_insert_movement(
      pg_catalog.jsonb_build_object('id', r ->> 'id', 'accrualId', r ->> 'accrualId',
                                    'kind', 'release'), r ->> 'from');
  end loop;
  return pg_catalog.jsonb_array_length(v_rows);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_confirm_month(jsonb)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_confirm_month(jsonb) to app_user;
--> statement-breakpoint

-- 21. One accrual as HR may cancel it by hand: its newest state, whether it is a partner's, and
--     whether a credit note's link is what left its order owing nothing
--     (app.incentive_order_settlement()), read once the order is locked against TC3. A person with
--     hr.incentive.manage; null for an accrual outside the company.
create or replace function app.incentive_accrual_facts(p_entity smallint, p_accrual uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'person' then
    raise exception 'HR cancels an accrual' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(
    array(select a.sales_order_id from public.incentive_accruals a
           where a.id = p_accrual and a.entity_id = p_entity and a.kind = 'accrue'));
  return (
    select pg_catalog.jsonb_build_object(
             'id', a.id,
             'state', (select x.state from public.incentive_accruals x
                        where x.id = a.id or x.accrual_id = a.id order by x.seq desc limit 1),
             'partner', a.partner_id is not null,
             'settledByCreditNote', app.incentive_order_settlement(a.sales_order_id)
                                    is not distinct from 'credit_note')
      from public.incentive_accruals a
     where a.id = p_accrual and a.entity_id = p_entity and a.kind = 'accrue'
       and a.outcome = 'earned');
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_accrual_facts(smallint, uuid)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_accrual_facts(smallint, uuid) to app_user;
--> statement-breakpoint

-- 22. HR cancels a referral partner's accrual a credit note settled (its link left the order owing
--     nothing, app.incentive_order_settlement()), with a reason (p: id, entityId, accrualId, from,
--     reason): the only cancel by hand (question 1 (a)); no accrual is released by hand. The order
--     is locked against TC3 first. A person with hr.incentive.manage.
create or replace function app.incentive_cancel(p jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  a public.incentive_accruals;
begin
  if app.incentive_caller(v_entity) <> 'person' then
    raise exception 'HR cancels an accrual' using errcode = '42501';
  end if;
  perform app.incentive_lock_orders(
    array(select x.sales_order_id from public.incentive_accruals x
           where x.id = (p ->> 'accrualId')::uuid and x.entity_id = v_entity
             and x.kind = 'accrue'));
  select * into a from public.incentive_accruals x
   where x.id = (p ->> 'accrualId')::uuid and x.entity_id = v_entity and x.kind = 'accrue';
  if not found or a.partner_id is null or a.outcome <> 'earned'
     or app.incentive_order_settlement(a.sales_order_id) is distinct from 'credit_note' then
    raise exception 'only a partner''s accrual a credit note settled is cancelled by hand'
      using errcode = 'check_violation', constraint = 'incentive_cancel_not_settled';
  end if;
  if coalesce(pg_catalog.btrim(p ->> 'reason'), '') = '' then
    raise exception 'a cancel by hand gives its reason' using errcode = 'check_violation';
  end if;
  perform app.incentive_insert_movement(
    pg_catalog.jsonb_build_object('id', p ->> 'id', 'accrualId', a.id, 'kind', 'cancel',
                                  'reason', p ->> 'reason'), p ->> 'from');
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_cancel(jsonb) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_cancel(jsonb) to app_user;
--> statement-breakpoint

-- 23. A rule's version published whole (p: id, entityId, roleKey, metric, archived, mode,
--     releaseOn, effectiveFrom, slabs [{id, fromPct, perUnit}]): the next version of its role and
--     metric in the company, from this month in India or a later one, with its slabs (one at least,
--     none when archived). A person with hr.incentive.manage. Answers the version.
create or replace function app.incentive_rule_publish(p jsonb) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  v_rule uuid := (p ->> 'id')::uuid;
  v_archived boolean := coalesce((p ->> 'archived')::boolean, false);
  v_from date := (p ->> 'effectiveFrom')::date;
  v_slabs jsonb := coalesce(p -> 'slabs', '[]'::jsonb);
  v_version integer;
begin
  if app.incentive_caller(v_entity) <> 'person' then
    raise exception 'HR publishes a rule' using errcode = '42501';
  end if;
  if v_from < (pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Asia/Kolkata'))::date then
    raise exception 'a rule starts this month or later'
      using errcode = 'check_violation', constraint = 'incentive_rule_month_past';
  end if;
  if (v_archived and pg_catalog.jsonb_array_length(v_slabs) <> 0)
     or (not v_archived and pg_catalog.jsonb_array_length(v_slabs) = 0) then
    raise exception 'a live rule has slabs, an archived one none' using errcode = 'check_violation';
  end if;
  select coalesce(max(r.version), 0) + 1 into v_version from public.incentive_rules r
   where r.entity_id = v_entity and r.role_key = p ->> 'roleKey' and r.metric = p ->> 'metric';
  insert into public.incentive_rules
    (id, entity_id, role_key, metric, version, effective_from, archived, mode, release_on,
     published_by)
  values (v_rule, v_entity, p ->> 'roleKey', p ->> 'metric', v_version, v_from, v_archived,
          p ->> 'mode', p ->> 'releaseOn', app.user_id());
  insert into public.incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
  select (s ->> 'id')::uuid, v_entity, v_rule, (s ->> 'fromPct')::numeric,
         (s ->> 'perUnit')::numeric
    from pg_catalog.jsonb_array_elements(v_slabs) s;
  return v_version;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_rule_publish(jsonb)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_rule_publish(jsonb) to app_user;
--> statement-breakpoint

-- 24. The payees a statement names, for the reader, each only if it is a payee of the company: a
--     person with an accrual in the company's ledger, by name, with the day they left the company
--     (HR1's `employees`), answered for the reader themselves (hr.incentive.read) and to holders of
--     hr.incentive.read or hr.incentive.manage for every company; a referral partner with an
--     accrual in the company's ledger and a customer of the company (`account_entities`), by name
--     and the primary phone of their first contact as the statement shows it, answered only to
--     holders of hr.incentive.manage: the whole number only to a reader of the partner's customer
--     record in the company, its last four digits to anyone else. Nobody else is answered a payee,
--     and no other field.
create or replace function app.incentive_payees(p_entity smallint, p_users uuid[],
                                                p_partners uuid[])
  returns table (kind text, id uuid, name text, left_on date, phone text, phone_last4 text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_manage boolean := app.has_perm('hr.incentive.manage:all');
  v_all boolean := app.has_perm('hr.incentive.manage:all') or app.has_perm('hr.incentive.read:all');
begin
  if app.user_id() is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select 'person'::text, u.id, u.name, e.left_on, null::text, null::text
      from public.users u
      left join public.employees e on e.user_id = u.id and e.entity_id = p_entity
     where u.id = any (coalesce(p_users, '{}'::uuid[]))
       and (v_all or (u.id = app.user_id() and app.has_perm('hr.incentive.read:own')))
       and exists (select 1 from public.incentive_accruals x
                    where x.user_id = u.id and x.entity_id = p_entity and x.kind = 'accrue')
    union all
    select 'partner'::text, a.id, a.name, null::date,
           case when ph.readable then ph.e164 end,
           pg_catalog.right(ph.e164, 4)
      from public.accounts a
     cross join lateral (
       select (select cp.e164 from public.account_contacts ac
                 join public.contact_phones cp on cp.contact_id = ac.contact_id and cp.is_primary
                where ac.account_id = a.id
                order by ac.created_at, ac.contact_id limit 1) as e164,
              exists (select 1 from public.account_entities ae
                       where ae.account_id = a.id and ae.entity_id = p_entity
                         and app.scope_ok('crm.account.read', ae.owner_id, ae.team_id)) as readable
     ) ph
     where v_manage and a.id = any (coalesce(p_partners, '{}'::uuid[]))
       and exists (select 1 from public.account_entities ae
                    where ae.account_id = a.id and ae.entity_id = p_entity)
       and exists (select 1 from public.incentive_accruals x
                    where x.partner_id = a.id and x.entity_id = p_entity and x.kind = 'accrue');
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_payees(smallint, uuid[], uuid[])
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_payees(smallint, uuid[], uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 25. What a statement shows of the accruals the reader reads (the ledger's own read rule): each
--     one's rule's release, its order's number, and whether a credit note's link is what left the
--     order owing nothing (app.incentive_order_settlement(); the statement's "Settled with a credit
--     note").
create or replace function app.incentive_accrual_details(p_entity smallint, p_accruals uuid[])
  returns table (accrual_id uuid, release_on text, so_no text, settled_by_credit_note boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select a.id, ru.release_on, so.so_no,
           app.incentive_order_settlement(a.sales_order_id) is not distinct from 'credit_note'
      from public.incentive_accruals a
      left join public.incentive_rules ru on ru.id = a.rule_id
      left join public.sales_orders so on so.id = a.sales_order_id
     where a.id = any (coalesce(p_accruals, '{}'::uuid[])) and a.entity_id = p_entity
       and a.kind = 'accrue'
       and ((a.user_id = app.user_id() and app.has_perm('hr.incentive.read:own'))
            or app.has_perm('hr.incentive.read:all')
            or app.has_perm('hr.incentive.manage:all'));
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_accrual_details(smallint, uuid[])
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.incentive_accrual_details(smallint, uuid[]) to app_user, app_reader;
