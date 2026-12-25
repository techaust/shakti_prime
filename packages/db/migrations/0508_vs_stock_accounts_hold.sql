-- Whether something Accounts sees to keeps a dispatch from leaving (vs-stock): a yes or a no, for
-- the store, which may read neither the payment nor the loan.

-- 1. app.order_payment_gate_now(order): the answer of app.order_dispatch_payment_gate(), without its
--    question of who asks. No request role may call it: the two definers that do have asked.
create function app.order_payment_gate_now(p_order uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order record;
  v_steps jsonb;
begin
  select so.id, so.entity_id, so.state, so.payment_plan_failure,
         coalesce(p.segment, 'dealer_wholesale') as segment
    into v_order
    from public.sales_orders so
    left join public.opportunities o on o.id = so.opportunity_id
    left join public.pipelines p on p.id = o.pipeline_id
   where so.id = p_order;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.payment_milestones m
              where m.sales_order_id = p_order
                and m.due_rule = 'before_dispatch'
                and m.state in ('pending', 'due', 'part_paid')) then
    return 'open';
  end if;
  if v_order.state not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
     or exists (select 1 from public.payment_milestones m where m.sales_order_id = p_order) then
    return 'clear';
  end if;
  if v_order.payment_plan_failure is not null then
    return 'open';
  end if;
  select t.steps_json into v_steps
    from public.payment_milestone_templates t
   where t.entity_id = v_order.entity_id and t.segment = v_order.segment
   order by t.version desc
   limit 1;
  if v_steps is null
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_steps) s(v)
                 where s.v ->> 'dueRule' = 'before_dispatch') then
    return 'open';
  end if;
  return 'clear';
end
$$;
--> statement-breakpoint
revoke execute on function app.order_payment_gate_now(uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

create or replace function app.order_dispatch_payment_gate(p_order uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.has_perm('inventory.dispatch.write:entity') or app.has_perm('finance.read:own')) then
    raise exception 'inventory.dispatch.write or finance.read is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sales_orders so
                  where so.id = p_order
                    and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not (app.has_perm('inventory.dispatch.write:entity') or app.order_finance_readable(p_order)) then
    return null;
  end if;
  return app.order_payment_gate_now(p_order);
end
$$;
--> statement-breakpoint

-- 2. app.order_loan_gate_now(order): the answer of app.order_loan_gate(), in the same way.
create function app.order_loan_gate_now(p_order uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_loan uuid;
  v_state text;
  v_need text;
  v_waived boolean;
begin
  -- The order's loan: its one active loan (customer_loans_active_unique), else its newest
  -- turned-down loan.
  select cl.id, cl.state, cl.gates_json ->> 'dispatch', cl.gates_waived_at is not null
    into v_loan, v_state, v_need, v_waived
    from public.customer_loans cl
   where cl.sales_order_id = p_order
   order by cl.state in ('applied', 'sanctioned', 'disbursed') desc, cl.created_at desc, cl.id desc
   limit 1;
  if not found then
    return pg_catalog.jsonb_build_object(
      'loanId', null, 'loanState', null, 'dispatch', 'none', 'waived', false, 'reason', null);
  end if;
  return pg_catalog.jsonb_build_object(
    'loanId', v_loan,
    'loanState', v_state,
    'dispatch',
    case
      when v_need = 'none' then 'none'
      when v_state = 'rejected' and v_waived then 'none'
      when v_need = 'sanctioned' and v_state in ('sanctioned', 'disbursed') then 'met'
      when v_need = 'disbursed' and v_state = 'disbursed' then 'met'
      else 'pending'
    end,
    'waived', v_waived,
    'reason',
    case
      when v_state = 'rejected' and not v_waived and v_need is distinct from 'none'
        then 'loan_rejected'
    end);
end
$$;
--> statement-breakpoint
revoke execute on function app.order_loan_gate_now(uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

create or replace function app.order_loan_gate(p_order uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_team uuid := app.team_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_operations boolean := app.has_perm('inventory.dispatch.write:entity')
                          or app.has_perm('finance.payment.write:entity')
                          or app.has_perm('finance.milestones.process:all');
  v_account_entity boolean := app.has_perm('crm.account.read:entity');
  v_account_team boolean := app.has_perm('crm.account.read:team');
  v_account_own boolean := app.has_perm('crm.account.read:own');
  v_lead_entity boolean := app.has_perm('crm.lead.read:entity');
  v_lead_team boolean := app.has_perm('crm.lead.read:team');
  v_lead_own boolean := app.has_perm('crm.lead.read:own');
  v_agent boolean := app.is_agent_request();
  v_person boolean := coalesce(current_setting('app.role', true), '') not like 'agent:%'
    and coalesce(current_setting('app.role', true), '') not like 'system:%'
    and not exists (select 1 from public.principals p
                     where p.id = app.user_id() and p.kind in ('agent', 'system'));
  v_entity smallint;
  v_account uuid;
begin
  if not (v_operations or v_account_own or v_lead_own) then
    raise exception 'a loan gate is read with inventory.dispatch.write, finance.payment.write or crm.account.read'
      using errcode = '42501';
  end if;
  select so.entity_id, so.account_id into v_entity, v_account
    from public.sales_orders so
   where so.id = p_order and so.entity_id = any (v_entities);
  if not found then
    return null;
  end if;
  if not v_operations
     and not exists (
       select 1 from public.account_entities ae
        where ae.account_id = v_account and ae.entity_id = v_entity
          and (v_account_entity
               or (v_account_team and v_team is not null and ae.team_id = v_team)
               or (v_account_own
                   and ((not v_agent and ae.owner_id = v_user)
                        or (ae.account_id = (select b.account_id from app.agent_thread_binding() b)
                            and ae.entity_id = (select b.entity_id from app.agent_thread_binding() b))))
               or (v_person
                   and exists (
                     select 1 from public.opportunities o
                      where o.account_id = ae.account_id
                        and o.entity_id = ae.entity_id
                        and o.archived_at is null
                        and (v_lead_entity
                             or (v_lead_team and v_team is not null and o.team_id = v_team)
                             or (v_lead_own
                                 and ((not v_agent and o.owner_id = v_user)
                                      or o.id = (select b.opportunity_id
                                                   from app.agent_thread_binding() b)))))))) then
    return null;
  end if;
  return app.order_loan_gate_now(p_order);
end
$$;
--> statement-breakpoint

-- 3. app.dispatch_waits_on_accounts(dispatch): whether a payment due before dispatch or the
--    customer's loan keeps a dispatch of the request's companies that has not left from leaving,
--    as app.dispatch_gate() would refuse it. For a reader of the company's stock, who is told that
--    Accounts sees to something and never what: no amount, no order, no lender. True or false,
--    never null.
create function app.dispatch_waits_on_accounts(p_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order uuid;
begin
  if app.user_id() is null or not app.has_perm('inventory.stock.read:entity') then
    return false;
  end if;
  select d.sales_order_id into v_order
    from public.dispatches d
   where d.id = p_id and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and d.kind <> 'transfer' and d.state in ('draft', 'ready');
  if v_order is null then
    return false;
  end if;
  return coalesce(app.order_payment_gate_now(v_order) = 'open', false)
      or coalesce(app.order_loan_gate_now(v_order) ->> 'dispatch' = 'pending', false);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_waits_on_accounts(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_waits_on_accounts(uuid) to app_user, app_reader;
