-- FN3 Collections (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04, question 4 (a)): row
-- security, grants and definers of the payment reminders.
-- A reminder is queued only by app.payment_reminder_queue(), for the platform (the platform-only
-- finance.reminders.process, held by system:workers alone), through the company's WhatsApp
-- template mapped to `payment_due` and the rules of every milestone message: an approved
-- template, the customer's chat, no opt-out and a WhatsApp consent. Its unique keys make the
-- rule: each step of a milestone once, a milestone at most once a day, a customer at most once a
-- day, so a run again queues nothing twice. A reminder only invites payment; nothing here records
-- one (a payment exists only from a Tally receipt).
-- Reminders are read with finance.read over the order, as its milestones are, and never change.

-- 1. finance.reminders.process is platform-only, like the other workers' grants: the twenty-five
--    keys of TC2's definition (FN1's twenty-two, U2's procurement.reorder.draft and
--    procurement.po.print, and TC2's tally.connector.sync), kept, and this one.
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
               'finance.reminders.process']::text[]
$$;
--> statement-breakpoint

-- 2. Nobody changes or removes a reminder.
create or replace function app.payment_reminders_append_only() returns trigger
  language plpgsql set search_path = '' as $$
begin
  raise exception 'a payment reminder is never changed or removed' using errcode = '42501';
end
$$;
--> statement-breakpoint
create trigger payment_reminders_append_only before update or delete on payment_reminders
  for each row execute function app.payment_reminders_append_only();
--> statement-breakpoint

-- 3. Row security: read with finance.read over the order; no request role writes.
alter table payment_reminders enable row level security;
--> statement-breakpoint
alter table payment_reminders force row level security;
--> statement-breakpoint
create policy payment_reminders_read on payment_reminders for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and app.order_finance_readable(sales_order_id));
--> statement-breakpoint
revoke all on payment_reminders
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select on payment_reminders to app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 4. Whether the order's loan still holds back a milestone with this gate: no gate, no loan or a
--    waiver hold nothing; `sanctioned` is met once the loan is sanctioned or disbursed,
--    `disbursed` once it is disbursed (milestoneLoanAnswer() in packages/domain). The loan is read
--    through app.order_loan_gate(), which the platform reads with finance.milestones.process (held
--    by system:workers beside finance.reminders.process). Called only from the definers below.
create or replace function app.payment_milestone_loan_held(p_order uuid, p_gate text)
  returns boolean
  language plpgsql stable set search_path = '' as $$
declare
  v_loan jsonb;
  v_state text;
begin
  if p_gate = 'none' then
    return false;
  end if;
  v_loan := app.order_loan_gate(p_order);
  v_state := v_loan ->> 'loanState';
  if v_loan is null or v_state is null or coalesce((v_loan ->> 'waived')::boolean, false) then
    return false;
  end if;
  return not ((p_gate = 'sanctioned' and v_state in ('sanctioned', 'disbursed'))
              or (p_gate = 'disbursed' and v_state = 'disbursed'));
end
$$;
--> statement-breakpoint
revoke execute on function app.payment_milestone_loan_held(uuid, text) from public, readonly_reporter;
--> statement-breakpoint

-- 5. The step a milestone due on `p_due_on` has reached on `p_today`: the largest of the steps
--    (days after the due date) already passed, or null before its due date.
create or replace function app.payment_reminder_step(p_due_on date, p_today date, p_steps smallint[])
  returns smallint
  language sql immutable set search_path = '' as $$
  select max(s)::smallint from pg_catalog.unnest(p_steps) s where p_due_on + s::int <= p_today
$$;
--> statement-breakpoint
revoke execute on function app.payment_reminder_step(date, date, smallint[]) from public, readonly_reporter;
--> statement-breakpoint

-- 6. The milestones of a company the platform reminds on `p_today`, by id after `p_after`, at most
--    `p_limit`: still waiting for money (due or part paid, with something left to pay: a step
--    planned at nothing, as a fixed amount can leave it, is never reminded) on an order not
--    cancelled, past a step
--    not yet reminded (`p_steps`, the days after the due date), not reminded today, with no
--    reminder to the customer today, and not held by a loan. The WhatsApp rules are checked when
--    each is queued (§8). For the platform alone (finance.reminders.process).
create or replace function app.payment_reminders_due(
  p_entity smallint,
  p_today date,
  p_steps smallint[],
  p_after uuid,
  p_limit integer
) returns table (
  milestone_id uuid,
  sales_order_id uuid,
  order_no text,
  label text,
  amount_due numeric,
  due_on date,
  days_after_due smallint
)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('finance.reminders.process:all') then
    raise exception 'finance.reminders.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_today is null or p_steps is null or pg_catalog.cardinality(p_steps) = 0 or p_limit is null
     or p_limit not between 1 and 500 then
    raise exception 'the day, the steps and a limit of 1 to 500 are required'
      using errcode = 'check_violation';
  end if;
  return query
    select m.id, m.sales_order_id, so.so_no, m.label, m.amount - m.paid_amount, m.due_on,
           app.payment_reminder_step(m.due_on, p_today, p_steps)
      from public.payment_milestones m
      join public.sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
     where m.entity_id = p_entity
       and m.state in ('due', 'part_paid')
       and m.amount - m.paid_amount > 0
       and m.due_on <= p_today
       and (p_after is null or m.id > p_after)
       and so.state <> 'cancelled'
       and app.payment_reminder_step(m.due_on, p_today, p_steps) is not null
       and not exists (
         select 1 from public.payment_reminders r
          where r.payment_milestone_id = m.id
            and (r.reminded_on = p_today
                 or r.days_after_due >= app.payment_reminder_step(m.due_on, p_today, p_steps)))
       and not exists (
         select 1 from public.payment_reminders r
          where r.account_id = so.account_id and r.reminded_on = p_today)
       and not app.payment_milestone_loan_held(m.sales_order_id, m.loan_gate)
     order by m.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.payment_reminders_due(smallint, date, smallint[], uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.payment_reminders_due(smallint, date, smallint[], uuid, integer) to app_user, app_reader;
--> statement-breakpoint

-- 7. What a reminder's UPI link is made of (docs/03-roadmap-appendix/phase5.md §7.2): the
--    company's UPI id (null when it has none) and the name customers see, what is still to pay,
--    and the note: the order's live proforma's number, else the order's own. For the platform
--    alone; nothing for a milestone outside the request. The milestone is locked `for update`,
--    the lock app.payment_reminder_queue() takes after it in the same transaction, so no payment
--    changes what is left to pay in between (the link's amount and the reminder's record agree),
--    and a second send of the same milestone waits here and then answers `already` (a share lock
--    upgraded later would deadlock two sends).
create or replace function app.payment_reminder_facts(p_milestone uuid)
  returns table (upi_id text, payee text, amount_due numeric, note text)
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('finance.reminders.process:all') then
    raise exception 'finance.reminders.process is required' using errcode = '42501';
  end if;
  return query
    select e.upi_id, e.brand_name, m.amount - m.paid_amount,
           coalesce((select p.proforma_no from public.proformas p
                      where p.sales_order_id = m.sales_order_id and p.entity_id = m.entity_id
                        and p.state = 'issued'
                      order by p.created_at desc, p.id desc
                      limit 1),
                    so.so_no)
      from public.payment_milestones m
      join public.sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
      join public.entities e on e.id = m.entity_id
     where m.id = p_milestone
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       for update of m;
end
$$;
--> statement-breakpoint
revoke execute on function app.payment_reminder_facts(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.payment_reminder_facts(uuid) to app_user;
--> statement-breakpoint

-- 8. Queues one milestone's reminder on `p_today`, for the platform alone, rechecking everything
--    under the milestone's lock: it still waits for money (something is left to pay), its order is
--    not cancelled, a step not
--    yet reminded is reached, no reminder of it or to its customer today, no loan holds it. Then
--    the WhatsApp rules, as app.whatsapp_queue_milestone() keeps them: the company's active map
--    of `payment_due` and its template (one not yet approved queues nothing, so the reminder goes
--    once it is approved), the customer's chat with a number, no opt-out, a WhatsApp consent. A
--    template with an image header carries the UPI link as its last value and its QR code, and
--    needs the company's UPI id (`no_upi` otherwise); `p_upi_link` is checked to pay that id.
--    The reminder's record is written before its message, so a run alongside, or again, queues
--    nothing twice (`already`, `customer_today`).
create or replace function app.payment_reminder_queue(
  p_milestone uuid,
  p_today date,
  p_steps smallint[],
  p_values jsonb,
  p_upi_link text
) returns table (outcome text, message_id uuid, thread_id uuid, days_after_due smallint)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_m public.payment_milestones;
  v_order public.sales_orders;
  v_step smallint;
  v_template_id uuid;
  v_active boolean;
  v_template public.whatsapp_templates;
  v_upi text;
  v_with_upi boolean;
  v_params jsonb;
  v_thread public.whatsapp_threads;
  v_message uuid := app.uuid_v7();
  v_recorded uuid;
begin
  if v_actor is null or not app.has_perm('finance.reminders.process:all') then
    raise exception 'finance.reminders.process is required' using errcode = '42501';
  end if;
  if p_steps is null or pg_catalog.cardinality(p_steps) = 0 or p_today is null then
    raise exception 'the day and the steps are required' using errcode = 'check_violation';
  end if;
  if p_values is null or pg_catalog.jsonb_typeof(p_values) <> 'array' then
    raise exception 'the reminder takes its values as a list' using errcode = 'check_violation';
  end if;
  select * into v_m from public.payment_milestones m
   where m.id = p_milestone and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_m.id is null then
    raise exception 'the milestone is outside the request' using errcode = '42501';
  end if;
  select * into v_order from public.sales_orders so
   where so.id = v_m.sales_order_id and so.entity_id = v_m.entity_id;
  v_step := app.payment_reminder_step(v_m.due_on, p_today, p_steps);
  if v_m.state not in ('due', 'part_paid') or v_m.due_on is null or v_order.state = 'cancelled'
     or v_m.amount - v_m.paid_amount <= 0 or v_step is null then
    return query select 'not_due'::text, null::uuid, null::uuid, null::smallint;
    return;
  end if;
  if exists (select 1 from public.payment_reminders r
              where r.payment_milestone_id = v_m.id
                and (r.reminded_on = p_today or r.days_after_due >= v_step)) then
    return query select 'already'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  if exists (select 1 from public.payment_reminders r
              where r.account_id = v_order.account_id and r.reminded_on = p_today) then
    return query select 'customer_today'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  if app.payment_milestone_loan_held(v_m.sales_order_id, v_m.loan_gate) then
    return query select 'loan_held'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  select wm.template_id, wm.is_active into v_template_id, v_active
    from public.whatsapp_milestones wm
   where wm.entity_id = v_m.entity_id and wm.milestone = 'payment_due';
  if v_template_id is null or not v_active then
    return query select 'not_mapped'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  select * into v_template from public.whatsapp_templates wt
   where wt.id = v_template_id and wt.entity_id = v_m.entity_id;
  if v_template.status <> 'approved' then
    return query select 'template_waiting'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  v_with_upi := v_template.header = 'image';
  if v_with_upi then
    select e.upi_id into v_upi from public.entities e where e.id = v_m.entity_id;
    if v_upi is null or p_upi_link is null then
      return query select 'no_upi'::text, null::uuid, null::uuid, v_step;
      return;
    end if;
    if not pg_catalog.starts_with(p_upi_link, 'upi://pay?pa=' || v_upi || '&') then
      raise exception 'the link pays another UPI id' using errcode = 'check_violation';
    end if;
    v_params := p_values || pg_catalog.jsonb_build_array(p_upi_link);
  else
    v_params := p_values;
  end if;
  if pg_catalog.jsonb_array_length(v_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the reminder takes as many values as its template' using errcode = 'check_violation';
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.entity_id = v_m.entity_id and t.account_id = v_order.account_id and t.wa_id is not null
   order by t.last_inbound_at desc nulls last, t.id desc
   limit 1
     for update;
  if v_thread.id is null then
    return query select 'no_chat'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  if app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    return query select 'opted_out'::text, null::uuid, v_thread.id, v_step;
    return;
  end if;
  if not exists (select 1 from public.contact_phones cp
                   join public.account_contacts ac on ac.contact_id = cp.contact_id
                   join public.consents g on g.contact_id = cp.contact_id
                  where cp.e164 = '+' || v_thread.wa_id and ac.account_id = v_order.account_id
                    and g.channel = 'whatsapp' and g.withdrawn_at is null) then
    return query select 'no_consent'::text, null::uuid, v_thread.id, v_step;
    return;
  end if;
  insert into public.payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
                                        account_id, days_after_due, reminded_on, amount_due,
                                        with_upi, thread_id, message_id, created_by)
  values (app.uuid_v7(), v_m.entity_id, v_m.id, v_m.sales_order_id, v_order.account_id, v_step,
          p_today, v_m.amount - v_m.paid_amount, v_with_upi, v_thread.id, v_message, v_actor)
  on conflict do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select 'customer_today'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, status, sent_by, created_at)
  values (v_message, v_m.entity_id, v_thread.id, 'outbound', 'template', v_template.name,
          v_params, 'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread.id, v_step;
end
$$;
--> statement-breakpoint
revoke execute on function app.payment_reminder_queue(uuid, date, smallint[], jsonb, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.payment_reminder_queue(uuid, date, smallint[], jsonb, text) to app_user;
--> statement-breakpoint

-- 9. A queued message's extras for the send worker (0227), with its template's header: a
--    reminder's template with an image header goes with the QR code of its UPI link.
drop function if exists app.whatsapp_send_extras(uuid);
--> statement-breakpoint
create or replace function app.whatsapp_send_extras(p_message uuid)
  returns table (
    milestone text,
    subject_kind text,
    subject_id uuid,
    template_purpose text,
    file_bucket text,
    file_key text,
    file_name text,
    file_status text,
    requested_by uuid,
    template_header text
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header
      from public.whatsapp_messages m
      left join public.whatsapp_milestone_sends s
        on s.message_id = m.id and s.entity_id = m.entity_id
      left join public.whatsapp_templates wt
        on wt.entity_id = m.entity_id and wt.name = m.template_name and wt.language = 'en'
      left join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_send_extras(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_extras(uuid) to app_user, app_reader;
