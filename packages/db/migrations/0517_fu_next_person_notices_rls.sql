-- A bell ends by the act (docs/runs/phase7/fu-next-person.md, cut 1). A notice asks a person for
-- something, and it is over once that is done, by whoever did it: shown as done in the centre, no
-- longer counted, and a push not sent yet is not sent.
--
-- Whether a notice is over is worked out from the record it is about, never taken from the caller, in
-- one function (app.notice_over()). So whoever acts may ask for it without a permission of their
-- own: the worst they can do is end what has ended. Three callers ask it: the act, in its own
-- transaction (app.end_notices()); the worker, as it writes a notice (app.write_notices()); and the
-- scan, for what no act of a person ends, such as a day gone by (app.end_notices_over()).
--
-- The order of the locks, the same for everybody:
--   1. the act holds its own record's row first, as every command does;
--   2. then the notice locks of the records concerned (app.notice_locks()), in the order of their
--      number, held to the end of the transaction. The worker takes them before it looks whether
--      the thing is still open. So either the worker comes second and finds it done, or the act
--      comes second and finds the notice;
--   3. then the rows of notifications, in the order of their ids. A person marking their own read
--      and the record of what became of a push take them in the same order.
-- The worker holds no row of a business table, so nobody who waits here is waited for.

-- 1. The rows of old notices this change takes off the bell, in one statement: the four kinds that
--    were told one a thing and are not any more. They stay in the centre, as done. Every other
--    notice stands as it is, and the first scan ends what is over.
update notifications
   set ended_at = now(),
       channel_sent_json = case when channel_sent_json ->> 'push' = 'pending'
                                then channel_sent_json || '{"push": "over"}'::jsonb
                                else channel_sent_json end
 where type in ('first_call_late', 'reorder_drafted', 'chief_briefing', 'agent_acted');
--> statement-breakpoint

-- 2. Helpers of app.notice_over(), run as the definer that asks: nobody else may.
--    A person's role in a company, by a grant (for the company where asked) or by its key.
create function app.notice_role(p_user uuid, p_entity smallint, p_permission text, p_company boolean,
                                p_role text)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (
    select 1
      from public.user_entity_roles uer
      join public.roles r on r.id = uer.role_id
     where uer.user_id = p_user and uer.entity_id = p_entity
       and (p_role is null or r.key = p_role)
       and (p_permission is null
            or exists (select 1 from public.role_permissions rp
                        where rp.role_id = uer.role_id and rp.permission_key = p_permission
                          and (not p_company or rp.scope in ('entity', 'all')))))
$$;
--> statement-breakpoint
revoke execute on function app.notice_role(uuid, smallint, text, boolean, text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

--    The record a notice's reason names beside its subject (`<kind>:<id>` or `<kind>:<id>:…`): the
--    e-way bill, the dispatch, the quality check, the maintenance contract. Null where it is no id.
create function app.notice_reason_id(p_key text) returns uuid
  language sql immutable set search_path = '' as $$
  select case when pg_catalog.split_part(p_key, ':', 2)
                     ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then pg_catalog.split_part(p_key, ':', 2)::uuid end
$$;
--> statement-breakpoint
revoke execute on function app.notice_reason_id(text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 3. app.notice_over(notice): whether what a notice asks for is done, or is not its person's any
--    more. One branch a kind, and the only place that says it; `NOTICE_ENDS` in
--    packages/domain/src/notifications/notice-ends.ts says the same in words, with the acts, and a
--    test holds the two together. A kind without a branch is never over: it ends by a click.
--    Runs as the definer that asks; answers a yes or a no, and only to those definers.
create function app.notice_over(n public.notifications) returns boolean
  language plpgsql stable set search_path = '' as $$
declare
  v_since timestamptz := coalesce(n.happened_at, n.created_at, pg_catalog.now());
  v_reason uuid;
  v_day text;
begin
  case n.type
  -- Leads.
  when 'lead_assigned' then
    if n.subject_type = 'user' then
      -- One for many leads given on at once: over with the last of them.
      return not exists (select 1 from public.notifications p
                          where p.part_of = n.id and p.ended_at is null and not app.notice_over(p));
    end if;
    -- The person's own first call, or the lead is not theirs to call any more.
    return not exists (
      select 1 from public.opportunities o
       where o.id = n.subject_id and o.entity_id = n.entity_id and o.owner_id = n.user_id
         and o.state in ('open', 'nurture') and o.archived_at is null
         and not exists (select 1 from public.calls c
                          where c.opportunity_id = o.id and c.caller_id = n.user_id
                            and c.created_at >= v_since));
  when 'missed_call', 'enquiry_attached' then
    -- Anybody's call back.
    return not exists (
      select 1 from public.opportunities o
       where o.id = n.subject_id and o.entity_id = n.entity_id and o.owner_id = n.user_id
         and o.state in ('open', 'nurture') and o.archived_at is null
         and not exists (select 1 from public.calls c
                          where c.opportunity_id = o.id and c.created_at >= v_since));
  when 'enquiry_routed' then
    -- An enquiry of a colleague's customer: until they say it is done. A new lead nobody could take:
    -- until it is called or given to somebody, whoever pressed Done on it.
    return not exists (
      select 1 from public.inbox_items i
       where i.id = n.subject_id and i.entity_id = n.entity_id
         and case when i.subject_type = 'opportunity' then
               exists (select 1 from public.opportunities o
                        where o.id = i.subject_id and o.entity_id = i.entity_id
                          and o.owner_id = n.user_id and o.state = 'open' and o.archived_at is null
                          and not exists (select 1 from public.calls c where c.opportunity_id = o.id))
             else i.state = 'open' and i.assignee_id = n.user_id end);
  when 'duplicate_found' then
    return not exists (
      select 1 from public.duplicate_candidates c
        join public.opportunities l
          on l.entity_id = c.entity_id and l.archived_at is null and l.owner_id = n.user_id
         and ((c.kind = 'lead' and l.id in (c.opportunity_id, c.other_opportunity_id))
           or (c.kind = 'customer' and l.account_id in (c.account_id, c.other_account_id)
               and l.state in ('open', 'nurture')))
       where c.id = n.subject_id and c.entity_id = n.entity_id and c.state = 'open');
  when 'call_due' then
    return not exists (
      select 1 from public.tasks t
       where t.id = n.subject_id and t.entity_id = n.entity_id and t.state = 'open'
         and t.assignee_id = n.user_id and t.due_at <= pg_catalog.now());
  when 'whatsapp_reply_waiting' then
    return not exists (
      select 1 from public.whatsapp_threads t
       where t.id = n.subject_id and t.entity_id = n.entity_id and t.needs_reply
         and t.assignee_id = n.user_id);

  -- Quotes and orders.
  when 'quote_expiring' then
    return not exists (
      select 1 from public.quotes q
        join public.opportunities o on o.id = q.opportunity_id and o.entity_id = q.entity_id
       where q.id = n.subject_id and q.entity_id = n.entity_id and o.owner_id = n.user_id
         and q.state in ('draft', 'sent') and q.valid_until > pg_catalog.now());
  when 'quote_accepted' then
    -- The press that is still missing: its order is confirmed, or cancelled.
    return not exists (
      select 1 from public.quotes q
        join public.opportunities o on o.id = q.opportunity_id and o.entity_id = q.entity_id
        join public.sales_orders so on so.quote_id = q.id and so.entity_id = q.entity_id
       where q.id = n.subject_id and q.entity_id = n.entity_id and o.owner_id = n.user_id
         and so.state = 'draft');
  when 'whatsapp_quote_expired' then
    -- Quoted again, or the lead is closed or somebody else's.
    return not exists (
      select 1 from public.quotes q
        join public.opportunities o on o.id = q.opportunity_id and o.entity_id = q.entity_id
       where q.id = n.subject_id and q.entity_id = n.entity_id and o.owner_id = n.user_id
         and o.state in ('open', 'nurture') and o.archived_at is null
         and not exists (select 1 from public.quotes later
                          where later.opportunity_id = q.opportunity_id
                            and later.created_at > q.created_at
                            and later.state in ('draft', 'sent', 'accepted')));
  when 'whatsapp_quote_not_sent' then
    -- Answered, withdrawn, quoted again or run out. Sent another way is a click: nothing records it.
    return not exists (
      select 1 from public.quotes q
       where q.id = n.subject_id and q.entity_id = n.entity_id and q.state = 'sent');
  when 'order_credit_held' then
    return not exists (
      select 1 from public.sales_orders so
       where so.id = n.subject_id and so.entity_id = n.entity_id
         and so.state = 'draft' and so.credit_held_at is not null
         and (so.created_by = n.user_id
              or app.notice_role(n.user_id, n.entity_id, 'sales.credit.release', false, null)));
  when 'payments_not_planned' then
    return not exists (
      select 1 from public.sales_orders so
       where so.id = n.subject_id and so.entity_id = n.entity_id
         and so.state <> 'cancelled' and so.payment_plan_failure is not null
         and app.notice_role(n.user_id, n.entity_id, 'finance.payment.write', true, null));
  when 'reservation_expiring' then
    -- Held longer, picked, let go: nothing of the order is still about to lapse.
    return not exists (
      select 1 from public.sales_orders so
        left join public.opportunities o on o.id = so.opportunity_id
       where so.id = n.subject_id and so.entity_id = n.entity_id
         and so.state in ('confirmed', 'partially_dispatched')
         and exists (select 1 from public.reservations r
                      where r.sales_order_id = so.id and r.state = 'active'
                        and r.reminded_at is not null and r.expires_at > pg_catalog.now())
         and (coalesce(o.owner_id, so.created_by) = n.user_id
              or app.notice_role(n.user_id, n.entity_id, null, false, 'inventory_manager')));
  when 'loan_rejected' then
    -- Another loan, a waiver, or the order is over.
    return not exists (
      select 1 from public.customer_loans l
        join public.sales_orders so on so.id = l.sales_order_id and so.entity_id = l.entity_id
       where l.id = app.notice_reason_id(n.dedupe_key) and l.entity_id = n.entity_id
         and l.state = 'rejected' and l.gates_waived_at is null
         and so.state not in ('closed', 'cancelled')
         and not exists (select 1 from public.customer_loans later
                          where later.sales_order_id = l.sales_order_id and later.state <> 'rejected'));

  -- Buying and dispatch.
  when 'po_mail_not_sent' then
    -- The goods came, or the order was closed or cancelled. Sent by hand is a click.
    return not exists (
      select 1 from public.purchase_orders po
       where po.id = n.subject_id and po.entity_id = n.entity_id and po.state = 'sent');
  when 'eway_bill_lapsing', 'eway_bill_lapsed' then
    -- It arrived, or a later bill is recorded; a bill about to lapse is over when it has.
    v_reason := app.notice_reason_id(n.dedupe_key);
    return not exists (
      select 1 from public.dispatches d
        join public.eway_bills b on b.id = v_reason and b.dispatch_id = d.id
       where d.id = n.subject_id and d.entity_id = n.entity_id and d.state = 'in_transit'
         and not exists (select 1 from public.eway_bills later
                          where later.dispatch_id = d.id
                            and (later.recorded_at, later.id) > (b.recorded_at, b.id))
         and (n.type = 'eway_bill_lapsed' or b.valid_until > pg_catalog.now())
         and (d.created_by = n.user_id
              or app.notice_role(n.user_id, n.entity_id, null, false, 'inventory_manager')));

  -- Projects.
  when 'material_dispatched' then
    v_reason := app.notice_reason_id(n.dedupe_key);
    return not exists (
      select 1 from public.dispatches d
       where d.id = v_reason and d.entity_id = n.entity_id and d.state = 'in_transit');
  when 'visit_assigned' then
    -- The visit is over, was moved or cancelled, or is somebody else's now. A notice of before this
    -- change names no visit and ends by a click.
    if n.payload_json ->> 'slotId' is null then
      return false;
    end if;
    return not exists (
      select 1 from public.schedule_slots s
       where s.id = (n.payload_json ->> 'slotId')::uuid and s.entity_id = n.entity_id
         and s.state = 'confirmed' and s.ends_at > pg_catalog.now()
         and s.starts_at = (n.payload_json ->> 'startsAt')::timestamptz
         and (s.engineer_id = n.user_id
              or exists (select 1 from public.crew_members cm
                          where cm.crew_id = s.crew_id and cm.person_id = n.user_id)));
  when 'qc_rejected' then
    -- Filled in again, or no longer the person's project.
    v_reason := app.notice_reason_id(n.dedupe_key);
    return not exists (
      select 1 from public.qc_inspections q
        join public.projects p on p.id = q.project_id and p.state in ('active', 'on_hold')
        join public.project_assignments pa on pa.project_id = p.id and pa.person_id = n.user_id
       where q.id = v_reason and q.entity_id = n.entity_id and q.state = 'rejected'
         and not exists (select 1 from public.qc_inspections later
                          where later.project_id = q.project_id and later.milestone_id = q.milestone_id
                            and later.submitted_at > q.submitted_at));
  when 'visit_person_away' then
    -- Of the visit and the time away it names: that person still goes, and is still away then.
    return not exists (
      select 1 from public.schedule_slots s
        join public.unavailability u on u.id::text = pg_catalog.split_part(n.dedupe_key, ':', 3)
         and u.entity_id = s.entity_id and s.starts_at < u.ends_at and s.ends_at > u.starts_at
        join public.projects p on p.id = s.project_id
       where s.id = app.notice_reason_id(n.dedupe_key) and s.entity_id = n.entity_id
         and s.state in ('proposed', 'confirmed') and s.starts_at > pg_catalog.now()
         and (s.engineer_id = u.person_id
              or exists (select 1 from public.crew_members cm
                          where cm.crew_id = s.crew_id and cm.person_id = u.person_id))
         and (p.owner_id = n.user_id
              or app.notice_role(n.user_id, n.entity_id, 'projects.write', true, null)));
  when 'project_site_missing', 'project_order_cancelled' then
    return not exists (
      select 1 from public.projects p
       where p.id = n.subject_id and p.entity_id = n.entity_id and p.state in ('active', 'on_hold')
         and (n.type = 'project_order_cancelled' or p.site_id is null)
         and (p.owner_id = n.user_id
              or app.notice_role(n.user_id, n.entity_id, 'projects.write', true, null)));
  when 'project_step_late' then
    return not exists (
      select 1 from public.project_sla_alerts a
        join public.projects p on p.id = a.project_id and p.state in ('active', 'on_hold')
        join public.project_milestones m on m.id = a.milestone_id and m.state = 'open'
       where a.id = n.subject_id and a.entity_id = n.entity_id and a.dismissed_at is null
         and (a.recipient_id = n.user_id
              or app.notice_role(n.user_id, n.entity_id, null, false, 'general_manager')));
  when 'cmc_year_due', 'cmc_ending' then
    -- Renewed or let end; for a year that starts, its visit is booked too.
    v_reason := app.notice_reason_id(n.dedupe_key);
    return not exists (
      select 1 from public.cmc_register c
       where c.id = v_reason and c.entity_id = n.entity_id and c.state in ('active', 'due')
         and (n.type = 'cmc_ending'
              or not exists (select 1 from public.schedule_slots s
                              where s.project_id = c.project_id and s.state in ('confirmed', 'done')
                                and s.created_at >= v_since))
         and (app.notice_role(n.user_id, n.entity_id, null, false, 'general_manager')
              or app.notice_role(n.user_id, n.entity_id, null, false, 'executive')));

  -- The company.
  when 'erasure_ready' then
    -- Finished, or it waits for an order again; ready once more is a new notice.
    return not exists (
      select 1 from public.privacy_requests r
       where r.id = n.subject_id and r.entity_id = n.entity_id and r.state = 'in_progress'
         and r.ready_at is not null
         and pg_catalog.floor(extract(epoch from r.ready_at))::bigint::text
             = pg_catalog.split_part(n.dedupe_key, ':', 3)
         and app.notice_role(n.user_id, n.entity_id, 'privacy.write', false, null));
  when 'left_can_sign_in' then
    -- Of the last day it names: another day written down since is told by itself.
    v_day := pg_catalog.split_part(n.dedupe_key, ':', 3);
    return v_day !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or not exists (
             select 1 from app.left_staff(v_day::date, array['active', 'invited'], n.subject_id) l
              where l.entity_id = n.entity_id and l.last_day = v_day::date)
        or not app.notice_role(n.user_id, n.entity_id, null, false, 'executive');
  else
    return false;
  end case;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_over(public.notifications) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 4. The notice locks of some records, held to the end of the transaction, always in one order. A
--    few hundred numbers stand for all records, so an act on many of them takes no more locks than
--    that; two records that share a number only wait for each other a moment longer.
create function app.notice_locks(p_subjects uuid[]) returns void
  language plpgsql volatile set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(7311, b.no)
     from (select distinct pg_catalog.hashtext(s.id::text) & 255 as no
             from pg_catalog.unnest(p_subjects) s(id)
            order by 1) b;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_locks(uuid[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 5. The records a notice can be about that a change of these records may have settled: the changed
--    ones by the names the audit trail gives them (`NOTICE_TOUCHES`), and what hangs on them, since
--    a call ends the notice of its lead and a dispatch those of its order and its project. In
--    plpgsql, so that its plan is made once a connection and not for every act.
create function app.notice_subjects(p_changed jsonb) returns uuid[]
  language plpgsql stable set search_path = '' as $$
begin
  return (with changed as materialized (
    select e.key as kind, x.id::uuid as id
      from pg_catalog.jsonb_each(coalesce(p_changed, '{}'::jsonb)) e
     cross join lateral pg_catalog.jsonb_array_elements_text(e.value) x(id)
  ), leads as materialized (
    select c.id from changed c where c.kind = 'opportunity'
    union select k.opportunity_id from changed c join public.calls k on k.id = c.id where c.kind = 'call'
    union select q.opportunity_id from changed c join public.quotes q on q.id = c.id where c.kind = 'quote'
  ), orders as materialized (
    select c.id from changed c where c.kind = 'sales_order'
    union select r.sales_order_id from changed c join public.reservations r on r.id = c.id
           where c.kind = 'reservation'
    union select l.sales_order_id from changed c join public.customer_loans l on l.id = c.id
           where c.kind = 'customer_loan'
    union select m.sales_order_id from changed c join public.payment_milestones m on m.id = c.id
           where c.kind = 'payment_milestone'
    union select d.sales_order_id from changed c join public.dispatches d on d.id = c.id
           where c.kind = 'dispatch' and d.sales_order_id is not null
  ), jobs as materialized (
    select c.id from changed c where c.kind = 'project'
    union select s.project_id from changed c join public.schedule_slots s on s.id = c.id
           where c.kind = 'schedule_slot'
    union select s.project_id from changed c join public.schedule_slots s on s.crew_id = c.id
           where c.kind = 'crew' and s.state in ('proposed', 'confirmed')
    union select q.project_id from changed c join public.qc_inspections q on q.id = c.id
           where c.kind = 'qc_inspection'
    union select m.project_id from changed c join public.project_milestones m on m.id = c.id
           where c.kind = 'project_milestone'
    union select r.project_id from changed c join public.cmc_register r on r.id = c.id
           where c.kind = 'cmc'
    union select p.id from orders o join public.projects p on p.sales_order_id = o.id
  )
  select coalesce(array_agg(distinct s.id), '{}'::uuid[])
    from (select c.id from changed c
          union select l.id from leads l
          union select o.id from orders o
          union select j.id from jobs j
          union select t.id from leads l join public.tasks t on t.opportunity_id = l.id
          union select i.id from leads l join public.inbox_items i on i.subject_id = l.id
          union select d.id from leads l join public.duplicate_candidates d on d.opportunity_id = l.id
          union select d.id from leads l join public.duplicate_candidates d
                                           on d.other_opportunity_id = l.id
          union select q.id from leads l join public.quotes q on q.opportunity_id = l.id
          union select so.quote_id from orders o join public.sales_orders so on so.id = o.id
          union select a.id from jobs j join public.project_sla_alerts a on a.project_id = j.id
          union select b.dispatch_id from changed c join public.eway_bills b on b.id = c.id
                 where c.kind = 'eway_bill'
          union select m.thread_id from changed c join public.whatsapp_messages m on m.id = c.id
                 where c.kind = 'whatsapp_message'
          union select e.user_id from changed c join public.employees e on e.id = c.id
                 where c.kind = 'employee'
          union select e.former_user_id from changed c join public.employees e on e.id = c.id
                 where c.kind = 'employee') s(id)
   where s.id is not null);
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_subjects(jsonb) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 6. Ends the notices among these that are over, and with a lead's notice the one that stands for
--    many. Rows are taken in the order of their ids, the notice for many looked at last: whoever
--    ends the last but one of its leads at the same moment is waited for.
create function app.end_notice_rows(p_ids uuid[]) returns integer
  language plpgsql volatile set search_path = '' as $$
declare
  v_all uuid[];
  v_ended integer;
begin
  if coalesce(pg_catalog.cardinality(p_ids), 0) = 0 then
    return 0;
  end if;
  v_all := array(select x.id from (
                   select n.id from public.notifications n where n.id = any (p_ids)
                   union select n.part_of from public.notifications n
                          where n.id = any (p_ids) and n.part_of is not null) x
                  order by x.id);
  perform 1 from public.notifications n where n.id = any (v_all) order by n.id for update;
  update public.notifications n
     set ended_at = pg_catalog.now(),
         channel_sent_json = case when n.channel_sent_json ->> 'push' = 'pending'
                                  then n.channel_sent_json || '{"push": "over"}'::jsonb
                                  else n.channel_sent_json end
   where n.id = any (v_all) and n.ended_at is null and app.notice_over(n);
  get diagnostics v_ended = row_count;
  return v_ended;
end
$$;
--> statement-breakpoint
revoke execute on function app.end_notice_rows(uuid[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 7. app.end_notices(changed records): the act ends the notices it has done, as the last thing in
--    its own transaction, so an act rolled back ends nothing. Whoever acts may call it for what
--    they changed: no permission of a notice is asked, because it takes nobody's word that a thing
--    is done, reaches only the companies of the request, and answers nothing, neither what it
--    ended nor whose it was. A request with no company ends nothing.
create function app.end_notices(p_changed jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_companies int[] := app.entity_ids();
  v_subjects uuid[];
begin
  if app.user_id() is null then
    raise exception 'a signed-in caller is required' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(v_companies), 0) = 0 then
    return;
  end if;
  v_subjects := app.notice_subjects(p_changed);
  perform app.notice_locks(v_subjects);
  perform app.end_notice_rows(array(
    select n.id from public.notifications n
     where n.subject_id = any (v_subjects)
       and n.ended_at is null
       and n.entity_id = any (v_companies)
       and app.notice_over(n)));
end
$$;
--> statement-breakpoint
revoke execute on function app.end_notices(jsonb) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.end_notices(jsonb) to app_user;
--> statement-breakpoint

-- 8. app.end_notices_over(company, limit): the scan ends what waits on the company's bells and is
--    over although nobody acted on it in the BOS: a quote's last day, a visit that took place, a
--    role taken away, or a change a job made. For the notify worker; answers how many.
create function app.end_notices_over(p_entity smallint, p_limit integer) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return app.end_notice_rows(array(
    select n.id from public.notifications n
     where n.entity_id = p_entity and n.read_at is null and n.ended_at is null
       and app.notice_over(n)
     order by n.id
     limit least(greatest(coalesce(p_limit, 0), 0), 1000)));
end
$$;
--> statement-breakpoint
revoke execute on function app.end_notices_over(smallint, integer) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.end_notices_over(smallint, integer) to app_user;
--> statement-breakpoint

-- 9. app.write_notices(), every line of 0119 kept, with the notice locks taken first and nothing
--    written that is over already: an event that comes after the act tells nobody. A row may say
--    when the thing happened (happened_at) and which notice stands for it (part_of); the parts are
--    written first, since the notice for them is over without one.
create or replace function app.write_notices(p_entity smallint, p_rows jsonb)
  returns table (id uuid, user_id uuid, dedupe_key text)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_parts boolean;
begin
  perform app.require_notice_sender(p_entity);
  perform app.notice_locks(array(
    select r.subject_id
      from pg_catalog.jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(subject_id uuid)
     where r.subject_id is not null));
  foreach v_parts in array array[true, false] loop
    return query
      insert into public.notifications as n
        (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key,
         read_at, channel_sent_json, happened_at, part_of)
      select r.id, r.user_id, p_entity, r.type, r.subject_type, r.subject_id,
             coalesce(r.payload, '{}'::jsonb), r.dedupe_key,
             case when r.in_app then null else now() end,
             pg_catalog.jsonb_build_object('inApp', r.in_app, 'push', r.push),
             r.happened_at, r.part_of
        from pg_catalog.jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(
               id uuid, user_id uuid, type text, subject_type text, subject_id uuid,
               payload jsonb, dedupe_key text, in_app boolean, push text,
               happened_at timestamptz, part_of uuid)
       where (r.part_of is not null) = v_parts
         and app.notice_recipient_ok(r.user_id, p_entity)
         and not app.notice_over(pg_catalog.jsonb_populate_record(
               null::public.notifications,
               pg_catalog.jsonb_build_object(
                 'id', r.id, 'user_id', r.user_id, 'entity_id', p_entity, 'type', r.type,
                 'subject_type', r.subject_type, 'subject_id', r.subject_id,
                 'payload_json', coalesce(r.payload, '{}'::jsonb), 'dedupe_key', r.dedupe_key,
                 'happened_at', r.happened_at)))
      on conflict on constraint notifications_user_dedupe_unique do nothing
      returning n.id, n.user_id, n.dedupe_key;
  end loop;
end
$$;
--> statement-breakpoint
revoke execute on function app.write_notices(smallint, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.write_notices(smallint, jsonb) to app_user;
--> statement-breakpoint

-- 10. app.record_notice_push(), every line of 0119 kept, taking the rows in the order of their ids
--     and knowing a push that was over before it was sent.
create or replace function app.record_notice_push(
  p_entity smallint, p_outcomes jsonb, p_gone text[], p_delivered text[]
)
  returns table (recorded integer, removed integer)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_recorded integer;
  v_removed integer;
begin
  perform app.require_notice_sender(p_entity);
  perform 1
     from public.notifications n
    where n.entity_id = p_entity
      and n.id in (select o."noticeId"
                     from pg_catalog.jsonb_to_recordset(coalesce(p_outcomes, '[]'::jsonb))
                            as o("noticeId" uuid))
    order by n.id
      for update;
  update public.notifications n
     set channel_sent_json = n.channel_sent_json || pg_catalog.jsonb_build_object('push', o.push)
    from pg_catalog.jsonb_to_recordset(coalesce(p_outcomes, '[]'::jsonb)) as o("noticeId" uuid, push text)
   where n.id = o."noticeId" and n.entity_id = p_entity
     and (o.push in ('sent', 'held', 'off', 'none', 'failed')
          or (o.push = 'over' and n.channel_sent_json ->> 'push' = 'pending'));
  get diagnostics v_recorded = row_count;
  delete from public.push_subscriptions s where s.endpoint = any (coalesce(p_gone, '{}'::text[]));
  get diagnostics v_removed = row_count;
  update public.push_subscriptions s
     set last_ok_at = now()
   where s.endpoint = any (coalesce(p_delivered, '{}'::text[]));
  return query select v_recorded, v_removed;
end
$$;
--> statement-breakpoint
revoke execute on function app.record_notice_push(smallint, jsonb, text[], text[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_notice_push(smallint, jsonb, text[], text[]) to app_user;
--> statement-breakpoint

-- 11. app.notice_push_due(company, notice): asked right before a push leaves, since the notice was
--     committed a moment ago and may have been ended since (which takes its push from pending), or
--     read; and its person may have left.
--     For the notify worker; a yes or a no about a notice it has just written.
create function app.notice_push_due(p_entity smallint, p_notice uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return exists (
    select 1 from public.notifications n
     where n.id = p_notice and n.entity_id = p_entity
       and n.channel_sent_json ->> 'push' = 'pending'
       and n.read_at is null
       and app.notice_recipient_ok(n.user_id, p_entity));
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_push_due(smallint, uuid) from public, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_push_due(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 12. app.notice_leads_given_on(company, person, lead, window): what a lead given on to a person
--     tells them. A lead a person takes from one colleague and gives to another comes seldom alone:
--     moving everything of somebody who leaves gives hundreds in one act, and a long list takes
--     several. Answers null for any other lead (given by a job, or one nobody had): that one is told
--     by itself. Otherwise `leads`: those of the act not told yet and still theirs to call, each with
--     the row of the timeline it was given in; `together`: whether the act gave them more than one;
--     and `head`: the notice for many already on their bell, last added to within the window, which
--     these join. The person's lock keeps two events of one act apart. Ids only.
create function app.notice_leads_given_on(p_entity smallint, p_user uuid, p_lead uuid,
                                          p_window interval)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_given record;
  v_leads jsonb;
  v_together boolean;
  v_head uuid;
begin
  perform app.require_notice_sender(p_entity);
  select a.id, a.actor_principal_id, a.created_at into v_given
    from public.activities a
    join public.principals p on p.id = a.actor_principal_id and p.kind = 'user'
   where a.opportunity_id = p_lead and a.entity_id = p_entity and a.type = 'assigned'
     and a.payload_json ->> 'ownerId' = p_user::text
     and a.payload_json ->> 'fromOwnerId' is not null
     and a.payload_json ->> 'fromOwnerId' <> p_user::text
     and a.actor_principal_id <> p_user
     and not exists (select 1 from public.activities later
                      where later.opportunity_id = a.opportunity_id and later.type = 'assigned'
                        and later.created_at > a.created_at)
   order by a.created_at desc, a.id desc
   limit 1;
  if not found then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(7312, pg_catalog.hashtext(p_user::text || ':' || p_entity::text));
  if exists (select 1 from public.notifications n
              where n.user_id = p_user and n.dedupe_key = 'lead_given_on:' || v_given.id::text) then
    return '{"leads": [], "together": false, "head": null}'::jsonb;
  end if;
  with act as (
    select o.id, o.account_id, a.id as given_id, a.created_at as given_at
      from public.opportunities o
      join public.activities a
        on a.opportunity_id = o.id and a.type = 'assigned' and a.created_at = v_given.created_at
       and a.actor_principal_id = v_given.actor_principal_id
       and a.payload_json ->> 'ownerId' = p_user::text
       and a.payload_json ->> 'fromOwnerId' is not null
     where o.entity_id = p_entity and o.owner_id = p_user and o.archived_at is null
       and o.state in ('open', 'nurture')
       and o.updated_at >= v_given.created_at - interval '1 minute')
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'leadId', x.id, 'accountId', x.account_id, 'givenId', x.given_id, 'givenAt', x.given_at)
                    order by x.id) filter (where x.untold), '[]'::jsonb),
         count(*) > 1
    into v_leads, v_together
    from (select act.*,
                 not exists (select 1 from public.notifications n
                              where n.user_id = p_user
                                and n.dedupe_key = 'lead_given_on:' || act.given_id::text)
                 and not exists (select 1 from public.calls c
                                  where c.opportunity_id = act.id and c.caller_id = p_user
                                    and c.created_at >= act.given_at) as untold
            from act) x;
  select n.id into v_head
    from public.notifications n
   where n.user_id = p_user and n.entity_id = p_entity and n.type = 'lead_assigned'
     and n.subject_type = 'user' and n.ended_at is null
     and n.created_at > pg_catalog.now() - p_window
   order by n.created_at desc, n.id desc
   limit 1;
  return pg_catalog.jsonb_build_object('leads', v_leads, 'together', v_together, 'head', v_head);
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_leads_given_on(smallint, uuid, uuid, interval) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_leads_given_on(smallint, uuid, uuid, interval) to app_user;
--> statement-breakpoint

--     More leads joined the notice that stands for many: it says how many it stands for now, comes
--     to the top and counts again, since there is something new in it. No second push.
create function app.notice_leads_joined(p_entity smallint, p_head uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_count integer;
begin
  perform app.require_notice_sender(p_entity);
  perform 1 from public.notifications n where n.id = p_head and n.entity_id = p_entity for update;
  select count(*) into v_count from public.notifications p where p.part_of = p_head;
  update public.notifications n
     set payload_json = n.payload_json || pg_catalog.jsonb_build_object('count', v_count),
         created_at = pg_catalog.now(),
         read_at = case when n.channel_sent_json ->> 'inApp' = 'false' then n.read_at end
   where n.id = p_head and n.entity_id = p_entity and n.type = 'lead_assigned'
     and n.subject_type = 'user' and n.ended_at is null
     and coalesce((n.payload_json ->> 'count')::integer, 0) < v_count;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_leads_joined(smallint, uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_leads_joined(smallint, uuid) to app_user;
--> statement-breakpoint

-- 13. app.notice_first_calls(company): the General Managers' one notice of the leads past their first
--     call, brought up to date by the scan. The number is the one of the line and the list on Home
--     (`first_calls_late`). With none left the notices end. A standing one is changed where it is:
--     it counts again only when more are late than it ever said (`told`), and is never pushed
--     again. Answers the General Managers who have none yet, with the number, for the worker to
--     write one each. Company by company; the scan's lock keeps two runs from writing two.
create function app.notice_first_calls(p_entity smallint)
  returns table (user_id uuid, late integer)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_late integer;
  v_people uuid[];
begin
  perform app.require_notice_sender(p_entity);
  perform pg_catalog.pg_advisory_xact_lock(7313, p_entity);
  select count(*) into v_late
    from public.opportunities o
    join public.pipelines pl on pl.id = o.pipeline_id
   where o.entity_id = p_entity and o.state = 'open' and o.archived_at is null
     and o.created_at + pg_catalog.make_interval(mins => pl.first_contact_sla_minutes) <= pg_catalog.now()
     and not exists (select 1 from public.calls c where c.opportunity_id = o.id);
  v_people := case when v_late = 0 then '{}'::uuid[] else array(
    select distinct uer.user_id
      from public.user_entity_roles uer
      join public.roles r on r.id = uer.role_id and r.key = 'general_manager'
     where uer.entity_id = p_entity and app.notice_recipient_ok(uer.user_id, p_entity)) end;
  perform 1 from public.notifications n
    where n.entity_id = p_entity and n.type = 'first_call_late' and n.subject_type = 'user'
      and n.ended_at is null
    order by n.id for update;
  update public.notifications n
     set ended_at = pg_catalog.now(),
         channel_sent_json = case when n.channel_sent_json ->> 'push' = 'pending'
                                  then n.channel_sent_json || '{"push": "over"}'::jsonb
                                  else n.channel_sent_json end
   where n.entity_id = p_entity and n.type = 'first_call_late' and n.subject_type = 'user'
     and n.ended_at is null and not (n.user_id = any (v_people));
  update public.notifications n
     set payload_json = n.payload_json || pg_catalog.jsonb_build_object('count', v_late),
         channel_sent_json = n.channel_sent_json
                             || pg_catalog.jsonb_build_object('told', greatest(v_late, w.told)),
         created_at = case when v_late > w.told then pg_catalog.now() else n.created_at end,
         read_at = case when v_late > w.told and n.channel_sent_json ->> 'inApp' <> 'false'
                        then null else n.read_at end
    from (select x.id, coalesce((x.channel_sent_json ->> 'told')::integer,
                                (x.payload_json ->> 'count')::integer, 0) as told
            from public.notifications x
           where x.entity_id = p_entity and x.type = 'first_call_late' and x.subject_type = 'user'
             and x.ended_at is null) w
   where n.id = w.id and (n.payload_json ->> 'count')::integer is distinct from v_late;
  return query
    select u.id, v_late from pg_catalog.unnest(v_people) u(id)
     where not exists (select 1 from public.notifications n
                        where n.user_id = u.id and n.entity_id = p_entity
                          and n.type = 'first_call_late' and n.subject_type = 'user'
                          and n.ended_at is null)
     order by u.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_first_calls(smallint) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_first_calls(smallint) to app_user;
--> statement-breakpoint

-- 14. app.notice_routed_enquiry(company, item): what enquiry was passed on, for the notice's words and
--     its link: the lead it made, when it made one, and its customer. For the notify worker; ids only.
create function app.notice_routed_enquiry(p_entity smallint, p_item uuid)
  returns table (opportunity_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select i.subject_id from public.inbox_items i
     where i.id = p_item and i.entity_id = p_entity and i.subject_type = 'opportunity';
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_routed_enquiry(smallint, uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_routed_enquiry(smallint, uuid) to app_user;
