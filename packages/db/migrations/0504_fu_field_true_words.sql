-- The office takes what the field app truly says of a check-in (docs/03-roadmap-appendix/phase4.md
-- §8.5, SECURITY §8):
--
-- - A check-in at a job whose site is not entered yet names the job alone. The database looks the
--   site up itself: a row without one is taken only while the project has none, whatever the phone
--   says. Nothing is measured from it, so it is for review (`attendance_events_review_check`), and
--   whoever runs the project is told, once a project.
-- - A person's check-out of a visit they are checked in at is taken whatever became of the project
--   or their place on it. It is theirs alone, once for each check-in, and only where they are in.
ALTER TABLE "attendance_events" DROP CONSTRAINT "attendance_events_place_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_place_check" CHECK (case when "attendance_events"."type" in ('site_in', 'site_out')
               then "attendance_events"."project_id" is not null and "attendance_events"."attendance_site_id" is null
                    and ("attendance_events"."customer_site_id" is not null or "attendance_events"."distance_m" is null)
               else "attendance_events"."project_id" is null and "attendance_events"."customer_site_id" is null end) NOT VALID;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_type_check" CHECK ("notification_preferences"."type" is null or "notification_preferences"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing', 'visit_cancel_not_told', 'erasure_ready', 'left_can_sign_in', 'visit_time_not_told', 'visit_person_away', 'project_site_missing')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing', 'visit_cancel_not_told', 'erasure_ready', 'left_can_sign_in', 'visit_time_not_told', 'visit_person_away', 'project_site_missing')) NOT VALID;--> statement-breakpoint

-- 1. The caller's own check-in at project `p_project` of company `p_entity` that a check-out at
--    `p_at` ends, while they are still in. A check-out ends the last check-in there at or before its
--    time; where another check-out ended that one already, or there is none, it ends the next one
--    after it that is open, since a phone's clock may have been put back or run behind the other
--    phone's. The check-outs recorded so far are read by the same rule, in the order they were
--    recorded, each ending one check-in (one with a later time only when it was recorded by then),
--    so none ends two and none can be sent again. No row when nothing is left open. With the
--    check-in, the site it names and that site's map point, which the person had when they came and
--    the office measures the check-out from; the command answers the distance alone. No row without
--    hr.attendance.record, for a company outside the request, or for a person no longer on its staff.
create or replace function app.attendance_open_visit(
  p_entity smallint, p_project uuid, p_at timestamptz)
  returns table (check_in_id uuid, made_at timestamptz, site_id uuid, lat numeric, lng numeric)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_times timestamptz[];
  v_recorded timestamptz[];
  v_open boolean[];
  v_out record;
  v_ends integer;
begin
  if app.user_id() is null or p_entity is null or p_project is null or p_at is null
     or not app.has_perm('hr.attendance.record:own')
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    return;
  end if;
  select pg_catalog.array_agg(ev.id order by ev.occurred_at, ev.id),
         pg_catalog.array_agg(ev.occurred_at order by ev.occurred_at, ev.id),
         pg_catalog.array_agg(ev.created_at order by ev.occurred_at, ev.id),
         pg_catalog.array_agg(true)
    into v_ids, v_times, v_recorded, v_open
    from public.employees e
    join public.attendance_events ev on ev.employee_id = e.id and ev.entity_id = e.entity_id
   where e.user_id = app.user_id() and e.entity_id = p_entity and app.on_staff(e.left_on)
     and ev.project_id = p_project and ev.type = 'site_in';
  if v_ids is null then
    return;
  end if;
  -- The check-outs recorded, then the one asked about.
  for v_out in
    select o.at, o.recorded
      from (select ev.occurred_at as at, ev.created_at as recorded, ev.id
              from public.employees e
              join public.attendance_events ev on ev.employee_id = e.id and ev.entity_id = e.entity_id
             where e.user_id = app.user_id() and e.entity_id = p_entity and app.on_staff(e.left_on)
               and ev.project_id = p_project and ev.type = 'site_out'
            union all
            select p_at, 'infinity'::timestamptz, null::uuid) o
     order by o.recorded, o.id
  loop
    v_ends := null;
    for i in 1 .. pg_catalog.cardinality(v_ids) loop
      if v_times[i] <= v_out.at then
        -- The last one at or before it, if still open.
        v_ends := case when v_open[i] then i end;
      elsif v_ends is null and v_open[i] and v_recorded[i] <= v_out.recorded then
        v_ends := i;
      end if;
      exit when v_times[i] > v_out.at and v_ends is not null;
    end loop;
    if v_ends is not null then
      v_open[v_ends] := false;
    end if;
  end loop;
  if v_ends is null then
    return;
  end if;
  return query
    select ev.id, ev.occurred_at, ev.customer_site_id, s.lat, s.lng
      from public.attendance_events ev
      left join public.customer_sites s on s.id = ev.customer_site_id
     where ev.id = v_ids[v_ends];
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_open_visit(smallint, uuid, timestamptz)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_open_visit(smallint, uuid, timestamptz) to app_user;
--> statement-breakpoint

-- 2. Recorded by the person for themselves, as before; a site check-in at the site of a project
--    they are assigned to, or at the project alone while it has none; and their check-out of a
--    visit they are in at, naming the site their check-in named.
drop policy attendance_events_insert on attendance_events;
--> statement-breakpoint
create policy attendance_events_insert on attendance_events for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.attendance.record:own'))
  and created_by = (select app.user_id())
  and exists (select 1 from employees e
               where e.id = attendance_events.employee_id
                 and e.entity_id = attendance_events.entity_id
                 and e.user_id = (select app.user_id())
                 and app.on_staff(e.left_on))
  and exists (select 1 from files f
               where f.id = attendance_events.selfie_file_id
                 and f.entity_id = attendance_events.entity_id
                 and f.purpose = 'attendance_selfie'
                 and f.created_by = (select app.user_id())
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null)
  and (project_id is null
       or exists (select 1 from project_assignments a
                    join projects p on p.id = a.project_id and p.entity_id = a.entity_id
                   where a.project_id = attendance_events.project_id
                     and a.entity_id = attendance_events.entity_id
                     and a.person_id = (select app.user_id())
                     and p.site_id is not distinct from attendance_events.customer_site_id)
       or (type = 'site_out'
           and exists (select 1
                         from app.attendance_open_visit(attendance_events.entity_id,
                                                        attendance_events.project_id,
                                                        attendance_events.occurred_at) v
                        where v.site_id is not distinct from attendance_events.customer_site_id))));
--> statement-breakpoint

-- 3. Whom the notice of a check-in at a project with no site is for (notifications.send): the
--    people `app.notice_project_people()` names, while the project is not over and its site is
--    still not entered.
create or replace function app.notice_site_missing_people(p_entity smallint, p_project uuid)
  returns table (user_id uuid, account_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select w.user_id, w.account_id
      from public.projects p
      cross join lateral app.notice_project_people(p_entity, p.id) w
     where p.id = p_project and p.entity_id = p_entity
       and p.site_id is null and p.state in ('active', 'on_hold');
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_site_missing_people(smallint, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_site_missing_people(smallint, uuid) to app_user;
--> statement-breakpoint

-- 4. The copy of a person's own records (DP1b) says of a check-in at a job with no site neither
--    that they were at the site nor that they were not. The rest of the function is as it was; its
--    grants stand.
create or replace function app.privacy_export_records(p_entity smallint, p_request uuid, p_file uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_accounts uuid[];
  v_people uuid[];
  -- The customers whose own record the copy lists: v_accounts with the joined ones that were theirs.
  v_records uuid[];
  v_contacts uuid[];
  v_phones uuid[];
  v_leads uuid[];
  v_orders uuid[];
  v_threads uuid[];
  v_sites uuid[];
  v_calls uuid[];
  v_customer_wide boolean;
  v_projects uuid[];
  v_user uuid;
  -- What is shown to be another person's.
  v_others uuid[] := '{}';
  -- On a customer others share: what is shown to be the person's own, and what is not shown to be.
  -- With the second, on any customer, a chat or a call of a number somebody else has too.
  v_own uuid[] := '{}';
  v_unshown uuid[] := '{}';
  v_own_orders uuid[] := '{}';
  v_own_names text[] := '{}';
  -- Something that may be the person's is not in the copy, which its note says.
  v_left_out boolean;
begin
  perform app.require_privacy_export_build(p_entity);
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state <> 'in_progress'
     or r.export_requested_file_id is distinct from p_file then
    return null;
  end if;
  if r.subject_kind = 'employee' then
    select e.user_id into v_user from public.employees e
     where e.id = r.employee_id and e.entity_id = p_entity;
    return jsonb_build_object(
      'employee', (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', e.name, 'phone', e.phone, 'office', e.office,
                     'joinedOn', e.joined_on, 'leftOn', e.left_on)), '[]'::jsonb)
                     from public.employees e
                    where e.id = r.employee_id and e.entity_id = p_entity),
      'leave', (select coalesce(jsonb_agg(jsonb_build_object(
                  'type', lt.name, 'fromDate', l.from_date, 'toDate', l.to_date, 'days', l.days,
                  'state', l.state, 'note', l.note, 'decisionNote', l.decision_note,
                  'askedAt', l.created_at, 'approvedToDate', l.approved_to_date,
                  'cancelledAt', l.withdrawn_at, 'cancelReason', l.withdraw_reason) order by l.from_date, l.id), '[]'::jsonb)
                  from public.leave_requests l
                  join public.leave_types lt on lt.id = l.leave_type_id
                 where l.employee_id = r.employee_id and l.entity_id = p_entity),
      -- DP1b: their own check-ins (never the selfie), the corrections they asked for, the
      -- decisions on their check-ins (without the reviewer's note) and their time away.
      'attendance', (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'check_in', 'type', a.type, 'at', a.occurred_at, 'latitude', a.lat,
                       'longitude', a.lng, 'accuracyM', a.accuracy_m,
                       'withinSite', case when a.project_id is null or a.customer_site_id is not null
                                             then a.within_geofence end) order by a.occurred_at, a.id), '[]'::jsonb)
                       from public.attendance_events a
                      where a.employee_id = r.employee_id and a.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'correction', 'onDate', g.on_date, 'checkIn', g.check_in_at,
                       'checkOut', g.check_out_at, 'reason', g.reason, 'state', g.state,
                       'at', g.created_at) order by g.on_date, g.id), '[]'::jsonb)
                       from public.regularisations g
                      where g.employee_id = r.employee_id and g.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'review', 'state', v.decision, 'at', v.decided_at)
                       order by v.decided_at, v.id), '[]'::jsonb)
                       from public.attendance_event_reviews v
                       join public.attendance_events a on a.id = v.event_id and a.entity_id = v.entity_id
                      where a.employee_id = r.employee_id and v.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'time_away', 'type', u.kind, 'at', u.starts_at, 'until', u.ends_at)
                       order by u.starts_at, u.id), '[]'::jsonb)
                       from public.unavailability u
                      where v_user is not null and u.person_id = v_user and u.entity_id = p_entity),
      -- Their expense claims and each line, never the receipt or the policy's limit.
      'expenses', (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'claim', 'state', c.state, 'total', c.total,
                     'submittedAt', c.submitted_at, 'approvedAt', c.approved_at,
                     'reimbursedAt', c.reimbursed_at) order by c.created_at, c.id), '[]'::jsonb)
                     from public.expense_claims c
                    where c.employee_id = r.employee_id and c.entity_id = p_entity)
               || (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'line', 'category', l.category, 'spentOn', l.spent_on,
                     'amount', l.amount, 'description', l.description)
                     order by c.created_at, l.spent_on, l.id), '[]'::jsonb)
                     from public.expense_lines l
                     join public.expense_claims c on c.id = l.claim_id and c.entity_id = l.entity_id
                    where c.employee_id = r.employee_id and c.entity_id = p_entity),
      -- Their own incentive movements, never another person's.
      'incentives', (select coalesce(jsonb_agg(jsonb_build_object(
                       'month', x.month, 'kind', x.kind, 'state', x.state, 'amount', x.amount)
                       order by x.month, x.seq, x.id), '[]'::jsonb)
                       from public.incentive_accruals x
                      where v_user is not null and x.user_id = v_user and x.entity_id = p_entity),
      -- HP1: their own words about a help page, never another person's.
      'feedback', (select coalesce(jsonb_agg(jsonb_build_object(
                     'screen', f.screen, 'words', f.body, 'at', f.created_at)
                     order by f.created_at, f.id), '[]'::jsonb)
                     from public.help_feedback f
                    where v_user is not null and f.author_id = v_user and f.entity_id = p_entity));
  end if;
  if r.subject_kind = 'lead' then
    v_accounts := array(select o.account_id from public.opportunities o
                         where o.id = r.opportunity_id and o.entity_id = p_entity);
    v_leads := array[r.opportunity_id];
    -- The customer's person, when it has only one, by one record or several (app.same_person()).
    v_people := array(select ac.contact_id from public.account_contacts ac
                       where ac.account_id = any (v_accounts) order by 1);
    v_contacts := case when v_people <@ app.same_person(v_people[1], p_entity)
                       then v_people else '{}'::uuid[] end;
    v_records := v_accounts || app.joined_customers_of_person(v_accounts, v_contacts);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    v_sites := array(select o.site_id from public.opportunities o
                      where o.id = r.opportunity_id and o.site_id is not null);
    -- The lead's chats with its person, or with no one named; never another person's.
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity and th.opportunity_id = r.opportunity_id
                          and (th.contact_phone_id is null or th.contact_phone_id = any (v_phones)));
    v_customer_wide := false;
  else
    v_contacts := app.same_person(r.contact_id, p_entity);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    -- The customers of the company the person is the only person of.
    v_accounts := array(select distinct ac.account_id from public.account_contacts ac
                          join public.account_entities ae
                            on ae.account_id = ac.account_id and ae.entity_id = p_entity
                         where ac.contact_id = any (v_contacts)
                           and not exists (select 1 from public.account_contacts x
                                            where x.account_id = ac.account_id
                                              and not (x.contact_id = any (v_contacts))));
    -- With them the customers that were the person's own before they were joined, into one of these
    -- or into a customer with other people; never one that was someone else's, kept for tax with
    -- its name when that person was erased.
    v_people := array(select distinct ac.account_id from public.account_contacts ac
                       where ac.contact_id = any (v_contacts));
    v_records := v_accounts || app.joined_customers_of_person(v_people, v_contacts);
    v_leads := array(select o.id from public.opportunities o
                      where o.entity_id = p_entity and o.account_id = any (v_accounts));
    v_sites := array(select s.id from public.customer_sites s where s.account_id = any (v_accounts));
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity
                          and (th.contact_phone_id = any (v_phones) or th.account_id = any (v_accounts)));
    v_customer_wide := true;
  end if;
  -- Whose each record is, by the data (PRIVACY_SHARED, packages/contracts/src/privacy/shared.ts).
  -- Nothing shown to be somebody else's is in the copy, on a customer of theirs alone too: what was
  -- another's before it was joined into this one. On a customer others share, only what is shown to
  -- be the person's own is, never what may be. For a lead whose customer has several people no one
  -- is named, so nothing is shown either way.
  if v_customer_wide then
    select coalesce(pg_catalog.array_agg(s.record_id) filter (where s.whose = 'other'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id) filter (where s.shared and s.whose = 'asker'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where (s.shared and s.whose in ('unclear', 'held'))
                                or (s.kind in ('chat', 'call') and s.whose = 'unclear')), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.shared and s.whose = 'asker' and s.kind = 'order'), '{}'::uuid[])
      into v_others, v_own, v_unshown, v_own_orders
      from (select x.kind, x.record_id, x.whose, not (x.account_id = any (v_accounts)) as shared
              from app.privacy_shared_records(
                     array(select distinct a from pg_catalog.unnest(v_accounts || v_people) a), v_contacts) x) s;
    -- The names that tell the person from the customers' other people.
    v_own_names := (select n.asker_names from app.privacy_telling(v_people, v_contacts) n);
  else
    select coalesce(pg_catalog.array_agg(s.record_id) filter (where s.whose = 'other'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.kind in ('chat', 'call') and s.whose = 'unclear'), '{}'::uuid[])
      into v_others, v_unshown
      from app.privacy_shared_records(v_accounts, v_contacts) s;
  end if;
  -- A paper a chat brought is no more shown to be theirs than the chat.
  v_unshown := v_unshown || array(select i.document_id from public.document_intakes i
                                   where i.thread_id = any (v_unshown) and i.document_id is not null);
  v_leads := array(select l from pg_catalog.unnest(v_leads) l where not (l = any (v_others))
                   union
                   select o.id from public.opportunities o where o.id = any (v_own) and o.entity_id = p_entity);
  -- A site is of no company itself: of the customers that deal with this one.
  v_sites := array(select x from pg_catalog.unnest(v_sites) x where not (x = any (v_others))
                   union
                   select c.id from public.customer_sites c
                     join public.account_entities ae
                       on ae.account_id = c.account_id and ae.entity_id = p_entity
                    where c.id = any (v_own));
  -- A chat by the person's number, unless somebody else has the number too.
  v_threads := array(select h.id from public.whatsapp_threads h
                      where h.entity_id = p_entity
                        and ((h.id = any (v_threads) and not (h.id = any (v_others || v_unshown))
                              and (not v_customer_wide or h.account_id = any (v_accounts || v_people)
                                   or app.privacy_number_of(h.contact_phone_id, h.wa_id, v_contacts)))
                             or h.id = any (v_own)));
  -- A customer joined into another is listed only when it dealt with this company itself.
  v_records := array(
    select distinct a from pg_catalog.unnest(v_records) a
     where a = any (v_accounts)
        or exists (select 1 from public.account_entities ae
                    where ae.account_id = a and ae.entity_id = p_entity)
        or exists (select 1 from public.customer_merges cm
                     join public.account_entities ae
                       on ae.id = any (app.merge_moved_ids(cm.moved_json, 'relationships'))
                    where cm.merged_account_id = a and cm.undone_at is null and ae.entity_id = p_entity));
  v_orders := array(select so.id from public.sales_orders so
                     where so.entity_id = p_entity
                       and (so.opportunity_id = any (v_leads) or so.id = any (v_own))
                       and not (so.id = any (v_others || v_unshown)));
  v_projects := array(select pj.id from public.projects pj
                       where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders));
  -- The calls: those of the leads but to another person's number, and those to the person's.
  v_calls := array(select k.id from public.calls k
                    where k.entity_id = p_entity and k.opportunity_id = any (v_leads)
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.contact_phone_id is not null
                                         and not (pc.contact_phone_id = any (v_phones)))
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.id = any (v_others || v_unshown))
                   union
                   select pc.call_id from public.provider_calls pc
                     left join public.opportunities o on o.id = pc.opportunity_id
                    where pc.entity_id = p_entity and pc.call_id is not null
                      and pc.contact_phone_id = any (v_phones)
                      and not (pc.id = any (v_others || v_unshown))
                      and (o.account_id = any (v_accounts || v_people)
                           or app.privacy_number_of(pc.contact_phone_id, null, v_contacts)));
  -- For a lead, one whose customer has several people names no one. What is on somebody else's
  -- enquiry is not in the copy either.
  v_left_out := pg_catalog.cardinality(v_unshown) > 0 or pg_catalog.cardinality(v_contacts) = 0
    or (v_customer_wide
        and (exists (select 1 from public.activities t
                      where t.entity_id = p_entity and t.type = 'note' and t.opportunity_id = any (v_others)
                        and t.account_id = any (v_accounts) and not (t.id = any (v_others)))
             or exists (select 1 from public.tasks t
                         where t.entity_id = p_entity and t.title is not null and t.opportunity_id = any (v_others)
                           and t.account_id = any (v_accounts) and not (t.id = any (v_others)))
             or exists (select 1 from public.whatsapp_threads h
                      where h.entity_id = p_entity and h.contact_phone_id = any (v_phones)
                        and h.wa_id is not null and not (h.id = any (v_threads)))
             or exists (select 1 from public.provider_calls pc
                         where pc.entity_id = p_entity and pc.contact_phone_id = any (v_phones)
                           and pc.call_id is not null and not (pc.call_id = any (v_calls)))));
  return jsonb_build_object(
    'leftOut', v_left_out,
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'name', c.name, 'email', c.email, 'language', c.preferred_language,
                 'addedAt', c.created_at) order by c.created_at, c.id), '[]'::jsonb)
                 from public.contacts c where c.id = any (v_contacts)),
    'phones', (select coalesce(jsonb_agg(jsonb_build_object(
                 'person', c.name, 'phone', p.e164, 'primary', p.is_primary,
                 'whatsapp', p.is_whatsapp, 'dnd', p.is_dnd) order by p.created_at, p.id), '[]'::jsonb)
                 from public.contact_phones p join public.contacts c on c.id = p.contact_id
                where p.id = any (v_phones)),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', a.name, 'type', a.type, 'gstin', a.gstin, 'addedAt', a.created_at)
                    order by a.created_at, a.id), '[]'::jsonb)
                    from public.accounts a where a.id = any (v_records) and a.name <> ''),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object(
                'type', s.type, 'address', s.address, 'village', s.village, 'tehsil', s.tehsil,
                'district', s.district, 'stateCode', s.state_code, 'pin', s.pin,
                'latitude', s.lat, 'longitude', s.lng) order by s.created_at, s.id), '[]'::jsonb)
                from public.customer_sites s where s.id = any (v_sites)),
    'consents', (select coalesce(jsonb_agg(jsonb_build_object(
                   'person', c.name, 'channel', k.channel, 'purpose', k.purpose,
                   'source', k.source, 'textVersion', k.text_version, 'givenAt', k.given_at,
                   'withdrawnAt', k.withdrawn_at) order by k.created_at, k.id), '[]'::jsonb)
                   from public.consents k join public.contacts c on c.id = k.contact_id
                  where k.contact_id = any (v_contacts)),
    'leads', (select coalesce(jsonb_agg(jsonb_build_object(
                'stage', st.name, 'state', o.state, 'source', ls.name,
                'createdAt', o.created_at, 'qualifiedAt', o.qualified_at,
                'anonymisedAt', o.anonymised_at) order by o.created_at, o.id), '[]'::jsonb)
                from public.opportunities o
                join public.pipeline_stages st on st.id = o.stage_id
                left join public.lead_sources ls on ls.id = o.source_id
               where o.id = any (v_leads)),
    'qualifications', (select coalesce(jsonb_agg(jsonb_build_object(
                         'pumpDepthFt', q.pump_depth_ft, 'requiredHp', q.required_hp,
                         'monthlyBill', q.monthly_bill_rupees, 'roofAreaSqFt', q.roof_area_sq_ft,
                         'sanctionedLoadKw', q.sanctioned_load_kw,
                         'consumerNo', q.discom_consumer_no) order by q.created_at), '[]'::jsonb)
                         from public.lead_qualifications q
                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'sizings', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', z.kind, 'inputs', z.inputs_json::text, 'withinLimits', z.in_bounds,
                  'at', z.created_at) order by z.created_at, z.id), '[]'::jsonb)
                  from public.sizings z
                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                   'type', t.type, 'note', t.body, 'at', t.created_at)
                   order by t.created_at, t.id), '[]'::jsonb)
                   from public.activities t
                  where t.entity_id = p_entity and not (t.id = any (v_others || v_unshown))
                    and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                    and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
                         or (v_customer_wide and t.account_id = any (v_accounts))
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
                    -- An entry naming another person is theirs.
                    and (t.payload_json ->> 'contactId' is null
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object(
                'direction', k.direction, 'outcome', d.label, 'startedAt', k.started_at,
                'seconds', k.duration_s) order by k.started_at, k.id), '[]'::jsonb)
                from public.calls k
                left join public.call_dispositions d on d.id = k.disposition_id
               where k.id = any (v_calls)),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', t.kind, 'title', t.title, 'dueAt', t.due_at, 'state', t.state)
                order by t.created_at, t.id), '[]'::jsonb)
                from public.tasks t
               where t.entity_id = p_entity and not (t.id = any (v_others || v_unshown))
                 and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                 and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
                      or (v_customer_wide and t.account_id = any (v_accounts)))),
    'quotes', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', q.quote_no, 'state', q.state, 'total', q.grand_total,
                 'createdAt', q.created_at, 'validUntil', q.valid_until)
                 order by q.created_at, q.id), '[]'::jsonb)
                 from public.quotes q
                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', so.so_no, 'state', so.state, 'total', so.grand_total,
                 'createdAt', so.created_at) order by so.created_at, so.id), '[]'::jsonb)
                 from public.sales_orders so where so.id = any (v_orders)),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'order', so.so_no, 'label', pm.label, 'amount', pm.amount,
                   'paid', pm.paid_amount, 'state', pm.state, 'dueOn', pm.due_on)
                   order by so.created_at, pm.seq), '[]'::jsonb)
                   from public.payment_milestones pm
                   join public.sales_orders so on so.id = pm.sales_order_id
                  where pm.sales_order_id = any (v_orders))
                -- DP1b: each payment received, and each reminder sent.
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', p.amount, 'paidOn', p.paid_on, 'source', p.source)
                      order by p.paid_on, p.id), '[]'::jsonb)
                      from public.payments p join public.sales_orders so on so.id = p.sales_order_id
                     where p.entity_id = p_entity and p.sales_order_id = any (v_orders))
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', rm.amount_due, 'remindedOn', rm.reminded_on)
                      order by rm.reminded_on, rm.id), '[]'::jsonb)
                      from public.payment_reminders rm
                      join public.sales_orders so on so.id = rm.sales_order_id
                     where rm.entity_id = p_entity and rm.sales_order_id = any (v_orders)),
    'loans', (select coalesce(jsonb_agg(jsonb_build_object(
                'lender', cl.lender_name, 'amount', cl.amount, 'state', cl.state,
                'sanctioned', cl.sanctioned_amount, 'createdAt', cl.created_at)
                order by cl.created_at, cl.id), '[]'::jsonb)
                from public.customer_loans cl
               where cl.entity_id = p_entity and cl.sales_order_id = any (v_orders)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                   'direction', m.direction, 'kind', m.kind, 'text', m.body_masked,
                   'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                   from public.whatsapp_messages m
                  where m.thread_id = any (v_threads) and m.entity_id = p_entity),
    'media', (select coalesce(jsonb_agg(jsonb_build_object(
                'at', m.created_at, 'key', f.key, 'contentType', f.content_type)
                order by m.created_at, m.id), '[]'::jsonb)
                from public.whatsapp_messages m
                join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
               where m.thread_id = any (v_threads) and m.entity_id = p_entity
                 and m.direction = 'inbound' and f.status = 'ready' and f.deleted_at is null),
    'warranty_claims', (select coalesce(jsonb_agg(jsonb_build_object(
                          'number', w.claim_no, 'state', w.state, 'fault', w.reported_fault,
                          'createdAt', w.created_at) order by w.created_at, w.id), '[]'::jsonb)
                          from public.warranty_claims w
                         where v_customer_wide and w.entity_id = p_entity
                           and (w.account_id = any (v_accounts) or w.id = any (v_own))
                           and not (w.id = any (v_others))),
    'serials', (select coalesce(jsonb_agg(jsonb_build_object(
                  'product', i.name, 'serialNo', s.serial_no, 'deliveredAt', s.delivered_at,
                  'warrantyUntil', s.warranty_until) order by s.delivered_at, s.id), '[]'::jsonb)
                  from public.serials s join public.items i on i.id = s.item_id
                 where v_customer_wide and s.entity_id = p_entity
                   and (s.account_id = any (v_accounts) or s.id = any (v_own))
                   and not (s.id = any (v_others))),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'number', pj.project_no, 'state', pj.state, 'segment', pj.segment,
                   'createdAt', pj.created_at, 'handedOverAt', pj.handed_over_at)
                   order by pj.created_at, pj.id), '[]'::jsonb)
                   from public.projects pj
                  where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders)),
    -- DP1b: the records of the projects of the person's orders, and their dispatches.
    'surveys', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', s.kind, 'state', s.state, 'submittedAt', s.submitted_at,
                  'answers', s.answers_json::text) order by s.created_at, s.id), '[]'::jsonb)
                  from public.surveys s
                 where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- Each photo with the place it was taken, never the image.
    'site_photos', (select coalesce(jsonb_agg(jsonb_build_object(
                      'requirement', sp.requirement_code, 'addedAt', sp.added_at,
                      'takenAt', f.captured_at, 'latitude', f.captured_lat,
                      'longitude', f.captured_lng) order by sp.added_at, sp.id), '[]'::jsonb)
                      from public.survey_photos sp
                      join public.files f on f.id = sp.file_id and f.entity_id = sp.entity_id
                     where sp.entity_id = p_entity and sp.project_id = any (v_projects)),
    -- The signer's name and the day, never the image; for a lead, only when its customer has the
    -- one person (review 3: a signer may be another person of the customer), and on a customer
    -- others share, only one that bears the person's name and nobody else's there.
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'signer', g.signer_name, 'at', g.created_at) order by g.created_at, g.id),
                     '[]'::jsonb)
                     from public.project_signatures g
                    where g.entity_id = p_entity and g.project_id = any (v_projects)
                      and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                      and (app.person_name_key(g.signer_name) = any (v_own_names)
                           or not exists (select 1 from public.projects pj
                                           where pj.id = g.project_id
                                             and pj.sales_order_id = any (v_own_orders)))),
    -- Each paper asked for, each paper the person sent on their chats, each paper filed, and an
    -- identity paper by its kind and last four digits (for a lead, only when its customer has the
    -- one person). On a customer others share a project's identity paper may be anyone's, so only
    -- one filed for the customer itself and shown to be the person's is told. Never a file, and
    -- never a bank detail.
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'request', 'step', q.step_key, 'at', q.requested_at,
                    'sent', q.sent_at is not null) order by q.requested_at, q.id), '[]'::jsonb)
                    from public.document_requests q
                   where q.entity_id = p_entity and q.project_id = any (v_projects))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_sent', 'kind', i.suggested_kind, 'at', i.created_at,
                    'state', case i.state when 'ready' then 'filed'
                                          when 'rejected' then 'not_used' else 'received' end)
                    order by i.created_at, i.id), '[]'::jsonb)
                    from public.document_intakes i
                   where i.entity_id = p_entity and i.thread_id = any (v_threads))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_filed', 'kind', d.kind, 'step', d.requirement_key,
                    'at', d.filed_at) order by d.filed_at, d.id), '[]'::jsonb)
                    from public.documents d
                   where d.entity_id = p_entity and d.unfiled_at is null
                     and not (d.id = any (v_others || v_unshown))
                     and (d.project_id = any (v_projects) or d.id = any (v_own)
                          or (v_customer_wide and d.account_id = any (v_accounts))))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'identity_paper',
                    'kind', case x.kind when 'pan' then 'PAN' else x.kind end, 'lastFour', x.last4,
                    'at', x.created_at) order by x.created_at, x.id), '[]'::jsonb)
                    from public.identity_documents x
                    join public.documents d on d.id = x.document_id and d.entity_id = x.entity_id
                   where x.entity_id = p_entity and x.kind <> 'bank_proof' and d.unfiled_at is null
                     and not (d.id = any (v_unshown))
                     and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                     and not (d.id = any (v_others))
                     and ((d.project_id = any (v_projects)
                           and not exists (select 1 from public.projects pj
                                            where pj.id = d.project_id
                                              and pj.sales_order_id = any (v_own_orders)))
                          or d.id = any (v_own)
                          or (v_customer_wide and d.account_id = any (v_accounts)))),
    -- The visit times offered on the person's chats, and the project's visits.
    'visits', (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'offered', 'startsAt', v.starts_at, 'endsAt', v.ends_at,
                 'chosen', v.chosen_at is not null) order by v.starts_at, v.id), '[]'::jsonb)
                 from public.visit_offers v
                where v.entity_id = p_entity and v.thread_id = any (v_threads))
           || (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'visit', 'startsAt', s.starts_at, 'endsAt', s.ends_at, 'state', s.state)
                 order by s.starts_at, s.id), '[]'::jsonb)
                 from public.schedule_slots s
                where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- The subsidy application, each gate's state and days, and each DISCOM pack's day, without
    -- the staff's reasons; the numbers by their last four.
    'subsidy', (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'application', 'state', a.state, 'discom', a.discom,
                  'consumerNo', a.consumer_no, 'portalNo', a.portal_application_no,
                  'sanctionedLoadKw', a.sanctioned_load_kw, 'at', a.created_at)
                  order by a.created_at, a.id), '[]'::jsonb)
                  from public.subsidy_applications a
                 where a.entity_id = p_entity and a.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'gate', 'gate', g.gate, 'state', g.state, 'at', g.submitted_at,
                  'decidedAt', g.decided_at) order by g.position, g.id), '[]'::jsonb)
                  from public.subsidy_gates g
                 where g.entity_id = p_entity and g.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'pack', 'gate', k.gate, 'state', k.state, 'at', k.ready_at)
                  order by k.requested_at, k.id), '[]'::jsonb)
                  from public.discom_packs k
                 where k.entity_id = p_entity and k.project_id = any (v_projects)),
    -- The dispatches of the person's orders; no driver, vehicle or photo.
    'dispatches', (select coalesce(jsonb_agg(jsonb_build_object(
                     'number', d.dispatch_no, 'state', d.state, 'departedAt', d.departed_at,
                     'deliveredAt', d.delivered_at) order by d.created_at, d.id), '[]'::jsonb)
                     from public.dispatches d
                    where d.entity_id = p_entity and d.sales_order_id = any (v_orders)),
    -- J11: the project's handover (the kit by its day, never the PDF) and each maintenance
    -- contract term's dates and state.
    'handover', (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'handover', 'at', h.handed_over_at, 'warrantyBasis', h.warranty_basis,
                   'kitReadyAt', h.kit_ready_at) order by h.handed_over_at, h.id), '[]'::jsonb)
                   from public.project_handovers h
                  where h.entity_id = p_entity and h.project_id = any (v_projects))
             || (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'maintenance', 'startsOn', c.starts_on, 'endsOn', c.ends_on,
                   'termYears', c.term_years, 'state', c.state) order by c.starts_on, c.id),
                   '[]'::jsonb)
                   from public.cmc_register c
                  where c.entity_id = p_entity and c.project_id = any (v_projects)));
end
$$;
