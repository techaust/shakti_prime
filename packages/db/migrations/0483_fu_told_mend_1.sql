-- The mends of the check, folded into the slice's own migration at the join.
drop function if exists app.visit_untold(uuid, uuid);
--> statement-breakpoint
--    app.visit_nobody_told(project, start, until): the people of the project's customer whose last
--    word of that start, taken by WhatsApp until then, is that nobody comes: by a cancellation that
--    may have been read, with no booking for the time that was sent after it.
create or replace function app.visit_nobody_told(p_project uuid, p_at timestamptz, p_until timestamptz)
  returns table (thread_id uuid, phone text, sent_at timestamptz)
  language sql stable set search_path = '' as $$
  with word as materialized (
    select s.milestone, s.thread_id, app.whatsapp_chat_phone(s.thread_id) as phone, m.status,
           m.send_attempted_at as sent_at,
           app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                       m.provider_message_id) as doubted
      from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
       and s.subject_kind = 'project' and s.subject_id in (select app.visit_customer_projects(p_project))
       and p_at = any (s.visit_times) and m.send_attempted_at <= p_until)
  select distinct on (c.phone) c.thread_id, c.phone, c.sent_at from word c
   where c.milestone = 'visit_cancelled'
     and (c.doubted or c.status in ('queued', 'sent', 'delivered', 'read'))
     and not exists (select 1 from word b
                      where b.milestone <> 'visit_cancelled' and b.phone = c.phone
                        and b.status in ('sent', 'delivered', 'read') and b.sent_at > c.sent_at)
   order by c.phone, c.sent_at desc
$$;
--> statement-breakpoint
revoke execute on function app.visit_nobody_told(uuid, timestamptz, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visits_told(project, visits): a row for each visit, person and start they may know it by:
--    the last booking or reminder of theirs that WhatsApp took, and each later one it was handed and
--    never answered for, since nobody knows whether that was read, or that the office was asked to
--    give them by phone, since nobody knows whether it did: whoever was told of the visit, or that
--    nobody comes then. `last_word`: the rows of the person
--    WhatsApp told last of the visit. Every other line stays.
create or replace function app.visits_told(p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, sent_at timestamptz,
                 last_word boolean, answer_waited boolean)
  language sql stable set search_path = '' as $$
  with said as materialized (
    select v.id as visit_id, s.id as send_id, s.visit_times[1] as told_at, s.thread_id,
           app.whatsapp_chat_phone(s.thread_id) as phone, m.status, m.send_attempted_at as sent_at,
           app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                       m.provider_message_id) as doubted
      from pg_catalog.unnest(p_visits) v(id)
      join public.whatsapp_milestone_sends s
        on s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
       and s.subject_id = p_project and s.occasion like v.id::text || '@%'
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where m.send_attempted_at is not null
  ), heard as materialized (
    select * from said w
     where w.told_at is not null and (w.doubted or w.status in ('sent', 'delivered', 'read'))
  ), went as (
    select h.visit_id, h.send_id, h.told_at, h.thread_id, h.phone, h.sent_at, h.doubted,
           false as by_phone
      from heard h
     union all
    select x.visit_id, x.id, x.told_at, x.thread_id, x.phone, x.created_at, true, true
      from (select distinct on (n.id, v.id, k.phone) v.id as visit_id, n.id, k.thread_id, k.phone,
                   (n.payload_json ->> 'startsAt')::timestamptz as told_at, n.created_at
              from public.notifications n
              join pg_catalog.unnest(p_visits) v(id) on n.payload_json -> 'visitIds' ? v.id::text
             cross join lateral (
               select h.thread_id, h.phone, h.sent_at from heard h where h.visit_id = v.id
                union all
               select e.thread_id, e.phone, e.sent_at
                 from app.visit_nobody_told(p_project, (n.payload_json ->> 'startsAt')::timestamptz,
                                            n.created_at) e) k
             where n.type = 'visit_time_not_told' and n.subject_id = p_project
             order by n.id, v.id, k.phone, k.sent_at desc) x
  ), sure as (
    select distinct on (w.visit_id, w.phone) w.visit_id, w.phone, w.sent_at, w.send_id
      from went w where not w.doubted order by w.visit_id, w.phone, w.sent_at desc, w.send_id desc
  ), told as (
    select distinct on (w.visit_id, w.phone, w.told_at) w.*
      from went w
      left join sure k on k.visit_id = w.visit_id and k.phone = w.phone
     where k.send_id is null or w.send_id = k.send_id or (w.doubted and w.sent_at > k.sent_at)
     order by w.visit_id, w.phone, w.told_at, w.sent_at desc, w.send_id desc
  ), last as (
    select distinct on (t.visit_id) t.visit_id, t.phone
      from told t order by t.visit_id, t.by_phone, t.sent_at desc, t.send_id desc
  ), chat as (
    select distinct on (w.phone) w.phone, w.thread_id
      from went w order by w.phone, w.sent_at desc, w.send_id desc
  )
  select v.id, t.told_at, c.thread_id, t.sent_at, t.send_id is null or t.phone = l.phone,
         exists (select 1 from said w
                  where w.visit_id = v.id and w.status = 'queued' and not w.doubted)
    from pg_catalog.unnest(p_visits) v(id)
    left join told t on t.visit_id = v.id
    left join last l on l.visit_id = v.id
    left join chat c on c.phone = t.phone
$$;
--> statement-breakpoint
--    app.visit_untold(project, visit, message): the start of a confirmed visit still to come, and who
--    last changed it, when somebody of the customer may expect otherwise: they were last told another
--    start of it, or that nobody comes at this one, as far as anybody knows: that word counts once
--    WhatsApp has it, a later booking only once it was sent. Nobody does to whom a message still goes
--    that says otherwise, since that one asks by itself should it not arrive; `message` is one that
--    did not. No row while no earlier word is untrue.
create or replace function app.visit_untold(p_project uuid, p_visit uuid, p_message uuid default null)
  returns table (starts_at timestamptz, changed_by uuid)
  language sql stable set search_path = '' as $$
  select v.starts_at, v.updated_by
    from public.schedule_slots v
   where v.id = p_visit and v.project_id = p_project and v.state = 'confirmed'
     and v.starts_at > pg_catalog.now()
     and exists (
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
             and app.whatsapp_chat_phone(b.thread_id) = w.phone))
$$;
--> statement-breakpoint
revoke execute on function app.visit_untold(uuid, uuid, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visit_booking_untold(company, project, visit): app.visit_untold() for the visit worker, once
--    it told of a booking or a move whom it could.
create or replace function app.visit_booking_untold(p_entity smallint, p_project uuid, p_visit uuid)
  returns table (starts_at timestamptz, changed_by uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select u.starts_at, u.changed_by from public.projects p
     cross join lateral app.visit_untold(p.id, p_visit) u
     where p.id = p_project and p.entity_id = p_entity;
end
$$;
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
    template_header text,
    visit_id uuid,
    visit_state text,
    visit_starts_at timestamptz,
    visit_with text,
    visit_to_call uuid[],
    visit_first_time timestamptz,
    visit_stands boolean,
    miscalled_slot_id uuid,
    miscalled_by uuid,
    visit_people integer,
    untold_at timestamptz,
    untold_by uuid
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header, v.id, v.state, v.starts_at, coalesce(e.display_name, c.name),
           k.to_call, s.visit_times[1], k.stands, w.slot_id, w.cancelled_by,
           case when v.id is not null
                then (select pg_catalog.count(distinct app.whatsapp_chat_phone(t.thread_id))::integer
                        from app.visits_told(s.subject_id, coalesce(s.visit_ids, array[v.id])) t) end,
           u.starts_at, u.changed_by
      from public.whatsapp_messages m
      left join public.whatsapp_milestone_sends s
        on s.message_id = m.id and s.entity_id = m.entity_id
      left join public.whatsapp_templates wt
        on wt.entity_id = m.entity_id and wt.name = m.template_name and wt.language = 'en'
      left join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
      -- The visit a visit's milestone names first in its occasion.
      left join public.schedule_slots v
        on v.id = case when s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
                       then pg_catalog.split_part(s.occasion, '@', 1)::uuid end
       and v.project_id = s.subject_id and v.entity_id = s.entity_id
      left join lateral app.visit_message_state(m.id) k on v.id is not null
      -- A booking or a reminder WhatsApp did not deliver after all, once the cancellation of its
      -- visit went to that person with another day than the one they now were told last.
      left join lateral (
        select pg_catalog.split_part(c.occasion, '@', 1)::uuid as slot_id,
               c.requested_by as cancelled_by
          from public.whatsapp_milestone_sends c
          join public.whatsapp_messages cm on cm.id = c.message_id and cm.entity_id = c.entity_id
         cross join lateral app.visit_days_told(s.subject_id, array[v.id], s.thread_id) d
         where c.milestone = 'visit_cancelled' and c.subject_kind = 'project'
           and c.subject_id = s.subject_id and v.id = any (c.visit_ids)
           and app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(c.occasion), c.thread_id))
               = app.whatsapp_chat_phone(s.thread_id)
           and cm.send_attempted_at is not null and cm.status in ('queued', 'sent', 'delivered', 'read')
           and d.starts_at > pg_catalog.now() and d.starts_at <> all (c.visit_times)
           and not app.visit_time_taken(s.subject_id, array[v.id], d.starts_at)
         order by cm.send_attempted_at desc
         limit 1) w on s.milestone in ('visit_booked', 'visit_reminder') and m.status = 'failed'
      left join public.principals e on e.id = v.engineer_id
      left join public.crews c on c.id = v.crew_id
      -- Not once the visit is another person's or at another time: that change has its own message.
      left join lateral app.visit_untold(s.subject_id, v.id, m.id) u
        on s.milestone = 'visit_booked' and v.starts_at = s.visit_times[1]
       and m.template_params ->> 0 = coalesce(e.display_name, c.name)
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
