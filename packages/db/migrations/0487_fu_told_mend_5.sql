-- Folded into the slice's own migration at the join.
--    app.visit_nobody_told(project, start, until): the people of the project's customer whose last
--    word of that start, taken by WhatsApp until then, is that nobody comes: by a cancellation that
--    may have been read, with no booking for the time that was sent after it. Nobody erased since.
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
      join public.whatsapp_threads t on t.id = s.thread_id and t.wa_id is not null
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
--    app.visits_told(project, visits): a row for each visit, person and start they may know it by:
--    the last booking or reminder of theirs that WhatsApp took, and each later one it was handed and
--    never answered for, since nobody knows whether that was read, or that the office was asked to
--    give them by phone, since nobody knows whether it did: whoever was told of the visit, or that
--    nobody comes then. A chat whose number was removed is nobody's any more, so it tells of no one. `last_word`: the rows of the person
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
      join public.whatsapp_threads c on c.id = s.thread_id and c.wa_id is not null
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
