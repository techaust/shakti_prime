-- What the lives showed after the join, folded into the migration before it when the database is next made anew (docs/runs/phase7/fu-told-whatsapp.md).
--    app.visit_untold(project, visit, message): the start of a confirmed visit still to come, and who
--    last changed it, when somebody of the customer may expect otherwise: they were last told another
--    start of it, or that nobody comes at this one, as far as anybody knows: that word counts once
--    WhatsApp has it, a later booking only once it was sent. Nobody does to whom a message still goes
--    that says otherwise, since that one asks by itself should it not arrive; `message` is one that
--    did not. Nor does anybody know of a visit no message of which arrived or may still arrive. No row
--    otherwise, so while no earlier word is untrue.
create or replace function app.visit_untold(p_project uuid, p_visit uuid, p_message uuid default null)
  returns table (starts_at timestamptz, changed_by uuid)
  language sql stable set search_path = '' as $$
  select v.starts_at, coalesce(v.updated_by, v.confirmed_by)
    from public.schedule_slots v
   where v.id = p_visit and v.project_id = p_project and v.state = 'confirmed'
     and v.starts_at > pg_catalog.now()
     and (not exists (
       select 1 from public.whatsapp_milestone_sends b
         join public.whatsapp_messages m on m.id = b.message_id and m.entity_id = b.entity_id
         join public.whatsapp_threads c on c.id = b.thread_id and c.wa_id is not null
        where b.milestone in ('visit_booked', 'visit_reminder') and b.subject_kind = 'project'
          and b.subject_id = p_project and b.occasion like p_visit::text || '@%'
          and (m.status in ('sent', 'delivered', 'read')
               or (m.status = 'queued' and m.id is distinct from p_message
                   and b.visit_times[1] = v.starts_at)))
      or exists (
       select 1 from (
         select app.whatsapp_chat_phone(t.thread_id) as phone, true as of_visit
           from app.visits_told(p_project, array[p_visit]) t where t.told_at <> v.starts_at
          union all
         select n.phone, false from app.visit_nobody_told(p_project, v.starts_at, 'infinity') n) w
        where not exists (
          select 1 from public.schedule_slots o
            join public.whatsapp_milestone_sends b
              on b.milestone = 'visit_booked' and b.subject_kind = 'project'
             and b.subject_id = o.project_id and b.occasion like o.id::text || '@%'
             and b.visit_times[1] = o.starts_at
            join public.whatsapp_messages m on m.id = b.message_id and m.entity_id = b.entity_id
           where o.project_id in (select app.visit_customer_projects(p_project))
             and o.state = 'confirmed' and o.starts_at = v.starts_at
             and (o.id = p_visit or not w.of_visit)
             and m.status = 'queued' and m.id is distinct from p_message
             and app.whatsapp_chat_phone(b.thread_id) = w.phone)))
$$;
--> statement-breakpoint
--    app.visit_booked_occasion(): for the person of `p_thread` when one is named, since a move goes to
--    each chat told of the visit; a message refused because the visit had changed told nobody, so a
--    move back is told anew, and so did one whose chat lost its number since; not again while one that
--    says the same still waits; nor to a person the office was asked to give this time by phone. Every
--    other line stays.
--> statement-breakpoint
create or replace function app.visit_booked_occasion(p_project uuid, p_slot uuid,
                                                     p_starts timestamptz, p_who text,
                                                     p_thread uuid default null)
  returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_now text := p_slot::text || '@'
                || pg_catalog.to_char(p_starts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                || '@' || coalesce(p_who, '');
  v_last text;
  v_count integer;
begin
  if p_slot is null or p_starts is null then
    return '';
  end if;
  -- One that still waits for the visit as it is now goes. Else what they were last told, or could
  -- not be: one still waiting for the visit as it was is refused when its turn comes.
  select w.occasion into v_last from (
    select s.occasion, coalesce(m.send_attempted_at, s.created_at) as at, s.id,
           m.status = 'queued' and m.send_attempted_at is null as waits
      from public.whatsapp_milestone_sends s
      left join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
      left join public.whatsapp_threads c on c.id = s.thread_id
     where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
       and (s.thread_id is null or c.wa_id is not null)
       and s.occasion like p_slot::text || '@%'
       and (p_thread is null or s.thread_id is null
            or app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(p_thread))
       and m.refusal is distinct from 'visit_changed') w
   where w.waits is not true or pg_catalog.split_part(w.occasion, '#', 1) = v_now
   order by w.waits is true desc, w.at desc, w.id desc limit 1;
  if v_last is not null and pg_catalog.split_part(v_last, '#', 1) = v_now then
    return null;
  end if;
  -- The office was asked to give them this time, and no message of the visit went to them since.
  if v_last is null and p_thread is not null
     and p_starts = (select (n.payload_json ->> 'startsAt')::timestamptz
                       from public.notifications n
                      where n.type = 'visit_time_not_told' and n.subject_id = p_project
                        and n.payload_json -> 'visitIds' ? p_slot::text
                      order by n.created_at desc, n.id desc limit 1) then
    return null;
  end if;
  select count(*) into v_count from public.whatsapp_milestone_sends s
   where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
     and s.occasion like p_slot::text || '@%';
  return v_now || '#' || (v_count + 1)::text || coalesce('#' || p_thread::text, '');
end
$$;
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
                                           pg_catalog.hashtext(p_project::text));
  v_visits := array(select v.id from public.schedule_slots v
                     where v.id = any (p_visits) and v.project_id = p_project
                       and (p_starts is not null
                            or (v.state = 'cancelled' and not app.visit_called_about(p_project, v.id)))
                     order by v.id);
  if pg_catalog.cardinality(v_visits) = 0 then
    return;
  end if;
  if p_starts is null then
    -- One call for one hour: with them the other cancelled visits of the project that the same people
    -- wait for at the same time, but none that anybody else waits for, whom nothing would tell then;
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
          from app.visits_waited_for(p_project, '{}'::uuid[], '-infinity') w
         where w.project_id = p_project)
      select n.id from pg_catalog.unnest(v_visits) n(id)
       union
      select w.visit_id from waits w group by w.visit_id having pg_catalog.bool_and(w.same)
       union
      select o.id from public.schedule_slots o
        join public.schedule_slots v on v.id = any (v_visits) and v.starts_at = o.starts_at
       where o.project_id = p_project and o.state = 'cancelled'
         and not app.visit_called_about(p_project, o.id)
         and not app.visit_cancel_told(p_project, o.id, null, o.starts_at)
         and not exists (select 1 from app.visits_told(p_project, array[o.id]) t where t.told_at is not null)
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
