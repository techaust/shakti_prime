-- One call for one hour over the customer's projects.
--    app.visit_called_about(project, visit): whether the office was asked to call the customer about
--    this cancelled visit already. It is asked once, for everybody who was told of the visit, or with
--    another of the same hour, which may be of another project of theirs.
create or replace function app.visit_called_about(p_project uuid, p_visit uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.notifications n
                  where n.type = 'visit_cancel_not_told'
                    and n.subject_id in (select app.visit_customer_projects(p_project))
                    and n.payload_json -> 'visitIds' ? p_visit::text)
$$;
--> statement-breakpoint
-- 7. Who calls a visit's customer whom WhatsApp did not tell, in place of
--    app.notice_visit_cancel_people(), whose rules for who may be told and for an erased customer stay.
--    A visit has one notice for one reason, whoever caused it and whoever is asked: a customer's are
--    asked one after another, and each notice keeps the visits it is about.
--    `start` null, cancelled visits: `visit_ids`, those nobody was asked to call about yet, and any
--    other cancelled one of the same hour that the same people wait for; no row when there are none. A start, a visit booked or moved to it: no row when the last notice about
--    the visit names that start and no word went since of another, or that nobody comes at this one.
--    `told_before`: how many notices about the visit there are, so a start it comes back to has one of
--    its own.
--> statement-breakpoint
create or replace function app.notice_visit_call_people(p_entity smallint, p_project uuid, p_who uuid,
                                                        p_visits uuid[], p_starts timestamptz)
  returns table (user_id uuid, visit_ids uuid[], told_before integer)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_visits uuid[];
  v_before integer := 0;
  v_last public.notifications;
begin
  perform app.require_notice_sender(p_entity);
  if not exists (
       select 1 from public.projects p
         join public.accounts a on a.id = p.account_id
        where p.id = p_project and p.entity_id = p_entity
          and not (a.anonymised_at is not null
                   or (a.erasure_reached_at is not null
                       and not exists (select 1 from public.account_contacts ac
                                         join public.contact_phones cp on cp.contact_id = ac.contact_id
                                        where ac.account_id = a.id)))) then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.notice_visit_call_people'),
                                           pg_catalog.hashtext(o.id::text))
     from (select c.id from app.visit_customer_projects(p_project) c(id) order by c.id) o;
  v_visits := array(select v.id from public.schedule_slots v
                     where v.id = any (p_visits) and v.project_id = p_project
                       and (p_starts is not null
                            or (v.state = 'cancelled' and not app.visit_called_about(p_project, v.id)))
                     order by v.id);
  if pg_catalog.cardinality(v_visits) = 0 then
    return;
  end if;
  if p_starts is null then
    -- One call for one hour: with them the customer's other cancelled visits that the same people wait
    -- for at the same time, for any of their projects in the company, but none that anybody else waits for, whom nothing would tell then;
    -- and those of the same start that nobody was told of, nor of their end.
    v_visits := array(
      with waits as materialized (
        select w.visit_id,
               exists (select 1 from app.visits_told(p_project, v_visits) t
                         join public.schedule_slots v on v.id = t.visit_id
                        where coalesce(t.told_at, v.starts_at) = w.told_at
                          and (t.thread_id is null
                               or app.whatsapp_chat_phone(t.thread_id)
                                  = app.whatsapp_chat_phone(w.thread_id))) as same
          from app.visits_waited_for(p_project, '{}'::uuid[], '-infinity') w)
      select n.id from pg_catalog.unnest(v_visits) n(id)
       union
      select w.visit_id from waits w group by w.visit_id having pg_catalog.bool_and(w.same)
       union
      select o.id from public.schedule_slots o
        join public.schedule_slots v on v.id = any (v_visits) and v.starts_at = o.starts_at
       where o.project_id in (select app.visit_customer_projects(p_project)) and o.state = 'cancelled'
         and not app.visit_called_about(p_project, o.id)
         and not app.visit_cancel_told(o.project_id, o.id, null, o.starts_at)
         and not exists (select 1 from app.visits_told(o.project_id, array[o.id]) t where t.told_at is not null)
       order by 1);
  end if;
  if p_starts is not null then
    select pg_catalog.count(*)::integer into v_before from public.notifications n
     where n.type = 'visit_time_not_told' and n.subject_id = p_project
       and n.payload_json -> 'visitIds' ? v_visits[1]::text;
    select * into v_last from public.notifications n
     where n.type = 'visit_time_not_told' and n.subject_id = p_project
       and n.payload_json -> 'visitIds' ? v_visits[1]::text
     order by n.created_at desc, n.id desc limit 1;
    if (v_last.payload_json ->> 'startsAt')::timestamptz = p_starts
       and not exists (
         select 1 from public.whatsapp_milestone_sends s
           join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
          where s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
            and s.subject_id = p_project and s.occasion like v_visits[1]::text || '@%'
            and s.visit_times[1] <> p_starts and m.send_attempted_at > v_last.created_at
            and (m.status in ('sent', 'delivered', 'read')
                 or app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                                m.provider_message_id)))
       and not exists (
         select 1 from app.visit_nobody_told(p_project, p_starts, 'infinity') c
          where c.sent_at > v_last.created_at) then
      return;
    end if;
  end if;
  if p_who is not null and app.notice_recipient_ok(p_who, p_entity) then
    return query select p_who, v_visits, v_before;
  else
    return query select n.user_id, v_visits, v_before from app.notice_project_people(p_entity, p_project) n;
  end if;
end
$$;
