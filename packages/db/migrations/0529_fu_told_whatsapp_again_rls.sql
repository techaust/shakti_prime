-- Nobody is left waiting for a cancelled visit (docs/runs/phase7/fu-told-whatsapp.md, the review's
-- round). Each function redefined here is its latest definition with only the lines named changed.

-- 1. The new kind of notice, against the rows there are.
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint

-- 2. Helpers of the definers below, called by them alone.

--    Whether WhatsApp was handed a message and its answer is not known, so nobody can say if it was
--    read: recorded as failed with no reason of WhatsApp's, or taken over two minutes ago with
--    nothing recorded.
create or replace function app.whatsapp_answer_unknown(p_status text, p_sent_at timestamptz,
                                                        p_error integer, p_provider text)
  returns boolean
  language sql stable set search_path = '' as $$
  select p_sent_at is not null and p_provider is null
         and ((p_status = 'failed' and p_error is null)
              or (p_status = 'queued' and p_sent_at <= pg_catalog.now() - interval '2 minutes'))
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_answer_unknown(text, timestamptz, integer, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_customer_projects(project): the projects of its customer in its company, itself among them;
--    a handful, so what is asked of them is looked up by project.
create or replace function app.visit_customer_projects(p_project uuid) returns setof uuid
  language sql stable rows 3 set search_path = '' as $$
  select o.id from public.projects p
    join public.projects o on o.account_id = p.account_id and o.entity_id = p.entity_id
   where p.id = p_project
$$;
--> statement-breakpoint
revoke execute on function app.visit_customer_projects(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_time_taken(project, visits, start): whether another visit than these comes, or came,
--    to the customer at that start, for any of their projects in the company.
create or replace function app.visit_time_taken(p_project uuid, p_slots uuid[], p_starts timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.schedule_slots s
                  where s.project_id in (select app.visit_customer_projects(p_project)) and s.id <> all (p_slots)
                    and s.state in ('confirmed', 'done') and s.starts_at = p_starts)
$$;
--> statement-breakpoint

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
revoke execute on function app.visit_nobody_told(uuid, timestamptz, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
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
--> statement-breakpoint

--    app.visit_days_told(project, visits, chat): every start by which the person of the chat may
--    know each visit; the visit's own when nobody was told any; one row with none when only
--    somebody else was. With no chat named, those of the person who heard last, or its own.
create or replace function app.visit_days_told(p_project uuid, p_visits uuid[], p_thread uuid)
  returns table (visit_id uuid, starts_at timestamptz)
  language sql stable set search_path = '' as $$
  with told as materialized (
    select t.visit_id, t.told_at,
           case when p_thread is null then t.last_word
                else app.whatsapp_chat_phone(t.thread_id) = app.whatsapp_chat_phone(p_thread) end as theirs
      from app.visits_told(p_project, p_visits) t where t.told_at is not null)
  select v.id, d.at
    from public.schedule_slots v
   cross join lateral (
     select t.told_at as at from told t where t.visit_id = v.id and t.theirs
      union all
     select case when exists (select 1 from told t where t.visit_id = v.id) then null
                 else v.starts_at end
      where not exists (select 1 from told t where t.visit_id = v.id and t.theirs)) d
   where v.id = any (p_visits) and v.project_id = p_project
$$;
--> statement-breakpoint

--    app.visit_times_called_off(): of all the customer's projects in the company, since the message
--    names a time and no project; and a booking for the time that may have been read since makes the
--    word untrue too. With `p_doubted`, a cancellation WhatsApp never answered for counts as said.
--    Every other line stays.
drop function app.visit_times_called_off(uuid, uuid, timestamptz[], uuid[]);
--> statement-breakpoint
create or replace function app.visit_times_called_off(p_project uuid, p_thread uuid,
                                                       p_times timestamptz[], p_visits uuid[],
                                                       p_doubted boolean default false)
  returns boolean
  language sql stable set search_path = '' as $$
  with said as (
    select s.milestone, s.visit_times, m.status, m.send_attempted_at as sent_at,
           app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                       m.provider_message_id) as doubted
      from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
       and s.subject_kind = 'project' and s.subject_id in (select app.visit_customer_projects(p_project))
       and app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(p_thread)
       and m.status in ('queued', 'sent', 'delivered', 'read', 'failed'))
  select not exists (
    select 1 from pg_catalog.unnest(p_times) t(at)
     where not exists (
       select 1 from said c
        where c.milestone = 'visit_cancelled' and t.at = any (c.visit_times)
          and case when c.doubted then p_doubted else c.status <> 'failed' end
          and (c.sent_at is null
               or (not exists (select 1 from said b
                                where b.milestone <> 'visit_cancelled' and (b.doubted or b.status not in ('queued', 'failed'))
                                  and t.at = any (b.visit_times) and b.sent_at > c.sent_at)
                   and not exists (select 1 from public.schedule_slots v
                                    where v.id = any (p_visits) and v.project_id = p_project
                                      and v.updated_at > c.sent_at)))))
$$;
revoke execute on function app.visit_times_called_off(uuid, uuid, timestamptz[], uuid[], boolean)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_cancel_told(project, visit, chat, start): whether a cancellation of the visit that
--    names this start was made for the person of the chat, whatever became of it, so it is never
--    made twice. Not one refused because the visit had changed, since that is where nothing was to
--    be said yet. With no chat named, for anybody.
create or replace function app.visit_cancel_told(p_project uuid, p_visit uuid, p_thread uuid,
                                                  p_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone = 'visit_cancelled' and s.subject_kind = 'project' and s.subject_id = p_project
       and p_at = any (s.visit_times)
       and p_visit = any (coalesce(s.visit_ids,
                                   array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]))
       and (p_thread is null
            or app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
               = app.whatsapp_chat_phone(p_thread))
       and m.refusal is distinct from 'visit_changed')
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_told(uuid, uuid, uuid, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_cancel_lost(project, visit, chat, start): whether such a cancellation was made and none
--    of them reached the person or still may: each failed or was refused; or, for another visit, one
--    of that start that nobody knows to have arrived, whose words would be the same. The office calls
--    then, but not while somebody else comes at that time, so this is asked again once they left.
create or replace function app.visit_cancel_lost(p_project uuid, p_visit uuid, p_thread uuid,
                                                  p_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.bool_and(m.status in ('failed', 'refused')), false)
         or (app.visit_times_called_off(p_project, p_thread, array[p_at], array[p_visit], true)
             and not app.visit_times_called_off(p_project, p_thread, array[p_at], array[p_visit]))
    from public.whatsapp_milestone_sends s
    join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
   where s.milestone = 'visit_cancelled' and s.subject_kind = 'project' and s.subject_id = p_project
     and p_at = any (s.visit_times)
     and p_visit = any (coalesce(s.visit_ids,
                                 array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]))
     and app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
         = app.whatsapp_chat_phone(p_thread)
     and m.refusal is distinct from 'visit_changed'
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_lost(uuid, uuid, uuid, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_called_about(project, visit): whether the office was asked to call the customer about
--    this cancelled visit already. It is asked once, for everybody who was told of the visit.
create or replace function app.visit_called_about(p_project uuid, p_visit uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.notifications n
                  where n.type = 'visit_cancel_not_told' and n.subject_id = p_project
                    and n.payload_json -> 'visitIds' ? p_visit::text)
$$;
--> statement-breakpoint
revoke execute on function app.visit_called_about(uuid, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_days_named(project, visits, chat, times): whether a cancellation of these visits that
--    names these times tells the person of the chat what is so: each visit at a start they know it
--    by, and no other such start left unsaid, but one that has come, one somebody else comes at, and
--    one they know already that nobody comes at.
create or replace function app.visit_days_named(p_project uuid, p_visits uuid[], p_thread uuid,
                                                 p_times timestamptz[])
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.bool_and(x.known and x.whole), false)
    from (select pg_catalog.bool_or(coalesce(d.starts_at = any (p_times), false)) as known,
                 pg_catalog.bool_and(coalesce(
                   d.starts_at = any (p_times) or d.starts_at <= pg_catalog.now()
                   or app.visit_time_taken(p_project, p_visits, d.starts_at)
                   or app.visit_cancel_told(p_project, d.visit_id, p_thread, d.starts_at)
                   or app.visit_times_called_off(p_project, p_thread, array[d.starts_at],
                                                 array[d.visit_id]), false)) as whole
            from app.visit_days_told(p_project, p_visits, p_thread) d
           group by d.visit_id) x
$$;
--> statement-breakpoint
revoke execute on function app.visit_days_named(uuid, uuid[], uuid, timestamptz[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_message_state(message): `stands` also asks whose chat it is now, so nothing goes to
--    one that is another customer's since; a cancellation by app.visit_days_named(). `to_call`: of a
--    cancellation, the visits to call about should it not go: those its person knows a start of that
--    nobody comes at and that is not called off otherwise.
drop function app.visit_message_state(uuid);
--> statement-breakpoint
create or replace function app.visit_message_state(p_message uuid)
  returns table (stands boolean, to_call uuid[])
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.whatsapp_threads t
                   join public.projects p on p.account_id = t.account_id
                  where t.id = s.thread_id and p.id = s.subject_id)
         and case when s.milestone <> 'visit_cancelled'
                  then exists (select 1 from public.schedule_slots v
                                where v.id = k.visits[1] and v.project_id = s.subject_id
                                  and v.state = 'confirmed'
                                  and (s.visit_times is null
                                       or pg_catalog.date_trunc('minute', v.starts_at)
                                          = pg_catalog.date_trunc('minute', s.visit_times[1])))
                  else app.visit_days_named(s.subject_id, k.visits, k.asked, s.visit_times)
                       and not exists (select 1 from pg_catalog.unnest(s.visit_times) t(at)
                                        where app.visit_time_taken(s.subject_id, k.visits, t.at))
             end,
         case when s.milestone = 'visit_cancelled' then array(
           select distinct x.visit_id from app.visit_days_told(s.subject_id, k.visits, k.asked) x
            where not coalesce(
                    app.visit_time_taken(s.subject_id, k.visits, x.starts_at)
                    or (x.starts_at <> all (s.visit_times)
                        and (x.starts_at <= pg_catalog.now()
                             or app.visit_cancel_told(s.subject_id, x.visit_id, k.asked,
                                                      x.starts_at))), false)
            order by 1) end
    from public.whatsapp_milestone_sends s
   cross join lateral (
     select coalesce(s.visit_ids, array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]) as visits,
            case when s.milestone = 'visit_cancelled'
                 then app.visit_cancel_asked(s.occasion) end as asked) k
   where s.message_id = p_message
     and s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
$$;
--> statement-breakpoint
revoke execute on function app.visit_message_state(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visits_waited_for(project, gone, since): the cancelled visits of the customer's projects in
--    the company that a person of theirs may still wait for, at a start after `since`: told of it,
--    with nobody else coming then, no cancellation of it made for them and the office not asked to
--    call; or one was made and reached nobody (`lost`). A cancellation says nothing, and asks for no
--    call, while another visit stands at its time, and this is who is looked at again once that
--    visit has left it. `gone`: visits to be taken as cancelled too.
create or replace function app.visits_waited_for(p_project uuid, p_gone uuid[], p_since timestamptz)
  returns table (project_id uuid, visit_id uuid, thread_id uuid, told_at timestamptz,
                 sent_at timestamptz, lost boolean)
  language sql stable set search_path = '' as $$
  with cancelled as materialized (
    select s.subject_id, pg_catalog.array_agg(distinct v.id) as visits
      from public.whatsapp_milestone_sends s
      join public.schedule_slots v on v.id = pg_catalog.split_part(s.occasion, '@', 1)::uuid
                                  and v.project_id = s.subject_id
     where s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
       and s.subject_id in (select app.visit_customer_projects(p_project))
       and s.visit_times[1] > p_since and v.state = 'cancelled'
     group by s.subject_id)
  select c.subject_id, t.visit_id, t.thread_id, t.told_at, t.sent_at, l.lost
    from cancelled c
   cross join lateral app.visits_told(c.subject_id, c.visits) t
   cross join lateral (select app.visit_cancel_lost(c.subject_id, t.visit_id, t.thread_id,
                                                    t.told_at) as lost) l
   where t.told_at > p_since
     and not app.visit_time_taken(c.subject_id, p_gone || t.visit_id, t.told_at)
     and not app.visit_called_about(c.subject_id, t.visit_id)
     and (l.lost
          or not app.visit_cancel_told(c.subject_id, t.visit_id, t.thread_id, t.told_at))
     and not app.visit_times_called_off(c.subject_id, t.thread_id, array[t.told_at],
                                        array[t.visit_id])
$$;
--> statement-breakpoint
revoke execute on function app.visits_waited_for(uuid, uuid[], timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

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
revoke execute on function app.visit_untold(uuid, uuid, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visit_booked_occasion(): for the person of `p_thread` when one is named, since a move goes to
--    each chat told of the visit; a message refused because the visit had changed told nobody, so a
--    move back is told anew; not again while one that says the same still waits; nor to a person the
--    office was asked to give this time by phone. Every other line stays.
drop function app.visit_booked_occasion(uuid, uuid, timestamptz, text);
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
     where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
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
revoke execute on function app.visit_booked_occasion(uuid, uuid, timestamptz, text, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visit_cancel_covered(project, visits, chat, times): whether cancellations made for the person
--    of the chat, or for anybody when none is named, tell them of these visits at these times
--    already, whatever became of them.
create or replace function app.visit_cancel_covered(p_project uuid, p_visits uuid[], p_thread uuid,
                                                     p_times timestamptz[])
  returns boolean
  language sql stable set search_path = '' as $$
  select not exists (select 1 from app.visit_days_told(p_project, p_visits, p_thread) d
                      where d.starts_at = any (p_times)
                        and not app.visit_cancel_told(p_project, d.visit_id, p_thread, d.starts_at))
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_covered(uuid, uuid[], uuid, timestamptz[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The milestone queued. Of `visit_cancelled`: due while it names each day its person knows that is
--    not called off otherwise; made again, under a number of its own, where an earlier one was
--    refused because the visit had changed. `visit_booked` with a chat named goes to that person,
--    as a cancellation does. Every other line and the grants stay.
create or replace function app.whatsapp_queue_milestone(
  p_entity smallint,
  p_milestone text,
  p_subject_kind text,
  p_subject_id uuid,
  p_thread uuid,
  p_params jsonb,
  p_requested_by uuid default null,
  p_slot uuid default null,
  p_visit_at timestamptz default null,
  p_visit_who text default null,
  p_visit_times timestamptz[] default null,
  p_visits uuid[] default null,
  p_this_person_only boolean default false
) returns table (outcome text, message_id uuid, thread_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_template public.whatsapp_templates;
  v_account uuid;
  v_state text;
  v_file uuid;
  v_project_state text;
  v_starts timestamptz;
  v_who text;
  v_occasion text := '';
  v_times timestamptz[];
  v_visits uuid[];
  v_asked uuid;
  v_again bigint;
  v_reach text;
  v_thread uuid;
  v_send uuid := app.uuid_v7();
  v_message uuid := app.uuid_v7();
  v_recorded uuid;
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if (p_slot is not null and p_subject_kind <> 'project')
     or (p_subject_kind = 'project'
         and (p_slot is null) <> (p_milestone in ('installed', 'handover_kit'))) then
    raise exception 'a visit is named for a project''s visit milestone only' using errcode = 'check_violation';
  end if;
  -- Before the template: with somebody else coming at the time there is nothing to tell, whether or
  -- not the company could.
  if p_milestone = 'visit_cancelled' and p_subject_kind = 'project' then
    v_visits := case when coalesce(pg_catalog.cardinality(p_visits), 0) = 0 then array[p_slot]
                     else p_visits end;
    if exists (select 1 from public.projects p
                cross join pg_catalog.unnest(p_visit_times) t(at)
                where p.id = p_subject_id and p.entity_id = p_entity
                  and app.visit_time_taken(p.id, v_visits, t.at)) then
      return query select 'not_due'::text, null::uuid, null::uuid;
      return;
    end if;
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, p_milestone);
  if v_template.id is null then
    return query select 'not_mapped'::text, null::uuid, null::uuid;
    return;
  end if;
  if p_subject_kind = 'quote' then
    select q.account_id, q.state, q.pdf_file_id into v_account, v_state, v_file
      from public.quotes q where q.id = p_subject_id and q.entity_id = p_entity;
  elsif p_subject_kind = 'sales_order' then
    select so.account_id, case when so.confirmed_at is null then 'draft' else 'confirmed' end
      into v_account, v_state
      from public.sales_orders so where so.id = p_subject_id and so.entity_id = p_entity;
  elsif p_subject_kind = 'dispatch' then
    select so.account_id, case when d.kind <> 'delivery' then 'not_delivery' else d.state end
      into v_account, v_state
      from public.dispatches d
      join public.sales_orders so on so.id = d.sales_order_id
     where d.id = p_subject_id and d.entity_id = p_entity;
  elsif p_subject_kind = 'project' and p_slot is null then
    -- J11: installed once its install step is done or its PM Surya Ghar stage is past the
    -- installation; the handover kit once its PDF is attached and ready, carried as the file.
    select p.account_id, p.state,
           case when p_milestone = 'installed'
                 and ((p.flow = 'standard'
                       and exists (select 1 from public.project_milestones m
                                    where m.project_id = p.id and m.entity_id = p.entity_id
                                      and m.key = 'install' and m.state = 'done'))
                      or (p.flow = 'surya_ghar'
                          and exists (select 1 from public.subsidy_applications a
                                       where a.project_id = p.id and a.entity_id = p.entity_id
                                         and a.state in ('qc', 'net_metering', 'dbt_tracking',
                                                         'completed'))))
                then 'installed' end,
           (select f.id from public.project_handovers h
              join public.files f on f.id = h.kit_file_id and f.entity_id = h.entity_id
             where p_milestone = 'handover_kit' and h.project_id = p.id
               and h.entity_id = p.entity_id and f.status = 'ready')
      into v_account, v_project_state, v_state, v_file
      from public.projects p
     where p.id = p_subject_id and p.entity_id = p_entity;
  elsif p_subject_kind = 'project' then
    select p.account_id, p.state, s.state, s.starts_at,
           coalesce('e:' || s.engineer_id::text, 'c:' || s.crew_id::text)
      into v_account, v_project_state, v_state, v_starts, v_who
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot
       for share of s;
    v_occasion := case when p_milestone = 'visit_booked'
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who, p_thread)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
    if p_milestone = 'visit_cancelled' then
      v_times := array(select distinct t from pg_catalog.unnest(p_visit_times) t order by t);
      v_asked := coalesce(p_thread, (select t.thread_id from app.visits_told(p_subject_id, v_visits) t
                                      where t.last_word and t.told_at is not null
                                      order by t.sent_at desc limit 1));
      -- Made anew when an earlier one was refused as no longer so, or named other days: numbered.
      v_again := 1 + (select pg_catalog.count(*) from public.whatsapp_milestone_sends s
                       where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
                         and s.subject_id = p_subject_id and s.occasion like p_slot::text || '@%'
                         and s.outcome = 'queued'
                         and app.visit_cancel_asked(s.occasion) is not distinct from v_asked);
      v_occasion := v_occasion || case when v_again > 1 then '~' || v_again::text else '' end
                    || coalesce('#' || v_asked::text, '');
    else
      v_times := array[v_starts];
    end if;
  else
    raise exception 'a milestone is of a quote, an order, a dispatch or a project' using errcode = 'check_violation';
  end if;
  if v_account is null then
    raise exception 'the subject is not of the company' using errcode = '42501';
  end if;
  if (p_milestone = 'quote_sent' and (p_subject_kind <> 'quote' or v_state <> 'sent'))
     or (p_milestone = 'order_confirmed'
         and (p_subject_kind <> 'sales_order' or v_state <> 'confirmed'))
     or (p_milestone = 'dispatched'
         and (p_subject_kind <> 'dispatch' or v_state not in ('in_transit', 'delivered')))
     or (p_milestone = 'visit_booked'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or v_starts <= pg_catalog.now()
              or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who))
     or (p_milestone = 'visit_reminder'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who
              or (v_starts at time zone 'Asia/Kolkata')::date
                 <> (pg_catalog.now() at time zone 'Asia/Kolkata')::date + 1))
     or (p_milestone = 'visit_cancelled'
         and (p_subject_kind <> 'project' or p_slot is null
              or v_times[1] is null or v_times[1] <= pg_catalog.now()
              or exists (select 1 from pg_catalog.unnest(v_visits || p_slot) v(id)
                          where not exists (select 1 from public.schedule_slots s
                                             where s.id = v.id and s.project_id = p_subject_id
                                               and s.state = 'cancelled'))
              or not app.visit_days_named(p_subject_id, v_visits, v_asked, v_times)))
     or (p_milestone = 'installed'
         and (p_subject_kind <> 'project' or p_slot is not null
              or v_project_state = 'cancelled' or v_state is distinct from 'installed'))
     or (p_milestone = 'handover_kit'
         and (p_subject_kind <> 'project' or p_slot is not null or v_file is null))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched', 'visit_booked',
                             'visit_reminder', 'visit_cancelled', 'installed',
                             'handover_kit') then
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  if p_milestone = 'visit_cancelled'
     and app.visit_cancel_covered(p_subject_id, v_visits, v_asked, v_times) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_occasion is null
     or exists (select 1 from public.whatsapp_milestone_sends s
                 where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                   and s.subject_id = p_subject_id and s.occasion = v_occasion) then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  if v_template.status <> 'approved' then
    insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                                 occasion, outcome, requested_by, created_by)
    values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, 'held',
            p_requested_by, v_actor)
    on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
    returning id into v_recorded;
    return query select case when v_recorded is null
                             then app.whatsapp_milestone_repeat(p_milestone, p_subject_kind,
                                                                p_subject_id, v_occasion)
                             else 'held' end,
                        null::uuid, null::uuid;
    return;
  end if;
  if p_params is null or pg_catalog.jsonb_typeof(p_params) <> 'array'
     or pg_catalog.jsonb_array_length(p_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the milestone takes as many values as its template' using errcode = 'check_violation';
  end if;
  select r.outcome, r.thread_id into v_reach, v_thread
    from app.whatsapp_customer_chat(p_entity, v_account, coalesce(v_asked, p_thread), true) r;
  if p_this_person_only
     and app.whatsapp_chat_phone(v_thread)
         is distinct from app.whatsapp_chat_phone(coalesce(v_asked, p_thread)) then
    -- The others were told of the visits too, and each hears by a message of their own.
    return query select 'no_chat'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, v_thread;
    return;
  end if;
  -- Asked with the chat held: a person hears once of one act, whichever chat it was asked for, and
  -- of two visits cancelled for one time only the first is told, also when nobody knows whether that
  -- arrived: the office calls then.
  if p_milestone = 'visit_cancelled'
     and (app.visit_cancel_covered(p_subject_id, v_visits, v_asked, v_times)
          or app.visit_times_called_off(p_subject_id, v_thread, v_times, v_visits, true)) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, visit_times, visit_ids, thread_id,
                                               message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_times, v_visits,
          v_thread, v_message, 'queued', p_requested_by, v_actor)
  on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, file_id, status, sent_by, created_at)
  values (v_message, p_entity, v_thread, 'outbound', 'template', v_template.name, p_params,
          case when p_subject_kind = 'quote' or p_milestone = 'handover_kit' then v_file end,
          'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread;
end
$$;
--> statement-breakpoint
--    app.visit_messages_told(): with whether somebody else comes at the start (`taken`), so there is
--    nothing to call off; whether the office was asked to call about the visit (`called`); and
--    whether the person's cancellation for that start reached nobody (`lost`). `called_off` counts no
--    message refused because the visit had changed.
--    Every other line and the grants stay.
drop function app.visit_messages_told(smallint, uuid, uuid[]);
--> statement-breakpoint
create or replace function app.visit_messages_told(p_entity smallint, p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, last_word boolean,
                 answer_waited boolean, called_off timestamptz[],
                 taken boolean, called boolean, lost boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select t.visit_id, t.told_at, t.thread_id, t.last_word, t.answer_waited,
           (select pg_catalog.array_agg(distinct x.at)
              from public.whatsapp_milestone_sends s
             cross join pg_catalog.unnest(s.visit_times) x(at)
              join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
             where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
               and s.subject_id = p_project and s.outcome = 'queued'
               and t.visit_id = any (s.visit_ids)
               and m.refusal is distinct from 'visit_changed'
               and (t.thread_id is null
                    or app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
                       = app.whatsapp_chat_phone(t.thread_id))),
           app.visit_time_taken(p_project, p_visits, coalesce(t.told_at, o.starts_at)),
           app.visit_called_about(p_project, t.visit_id),
           app.visit_cancel_lost(p_project, t.visit_id, t.thread_id, t.told_at)
      from app.visits_told(p_project, array(select v.id from public.schedule_slots v
                                             where v.id = any (p_visits) and v.project_id = p_project
                                               and v.entity_id = p_entity)) t
      join public.schedule_slots o on o.id = t.visit_id
     order by t.sent_at desc nulls last, t.visit_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_messages_told(smallint, uuid, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_messages_told(smallint, uuid, uuid[]) to app_user, app_reader;
--> statement-breakpoint

--    app.visit_acts_waiting(company, project, since): the acts that cancelled a visit somebody of the
--    project's customer may still wait for (app.visits_waited_for()), for the visit worker to tell
--    again: whoever cancelled, when, and those visits, each with its own start.
create or replace function app.visit_acts_waiting(p_entity smallint, p_project uuid,
                                                   p_since timestamptz)
  returns table (project_id uuid, cancelled_by uuid, cancelled_at timestamptz, visit_ids uuid[],
                 visit_starts timestamptz[])
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select v.project_id, (pg_catalog.array_agg(v.updated_by))[1], v.state_changed_at,
           pg_catalog.array_agg(v.id order by v.id),
           pg_catalog.array_agg(v.starts_at order by v.id)
      from public.schedule_slots v
     where v.id in (select w.visit_id from public.projects p
                     cross join lateral app.visits_waited_for(p.id, '{}'::uuid[], p_since) w
                     where p.id = p_project and p.entity_id = p_entity)
     group by v.project_id, v.state_changed_at
     order by v.state_changed_at, v.project_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_acts_waiting(smallint, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_acts_waiting(smallint, uuid, timestamptz) to app_user, app_reader;
--> statement-breakpoint

--    app.visit_projects_waiting(company, after, limit): the projects of the company with such a visit
--    still to come, by id after the one named, for the hourly sweep: whatever freed the time told
--    nobody (two joined customers parted), or whoever was to say it stopped halfway.
create or replace function app.visit_projects_waiting(p_entity smallint, p_after uuid,
                                                       p_limit integer)
  returns table (project_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    with told as materialized (
      select distinct v.project_id as id
        from public.schedule_slots v
        join public.whatsapp_milestone_sends s
          on s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
         and s.subject_id = v.project_id and s.occasion like v.id::text || '@%'
       where v.entity_id = p_entity and v.state = 'cancelled'
         and s.visit_times[1] > pg_catalog.now()
         and (p_after is null or v.project_id > p_after))
    select t.id from told t
     where exists (select 1 from app.visits_waited_for(t.id, '{}'::uuid[], pg_catalog.now()) w
                    where w.project_id = t.id)
     order by t.id
     limit least(p_limit, 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_projects_waiting(smallint, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_projects_waiting(smallint, uuid, integer) to app_user, app_reader;
--> statement-breakpoint

--    app.visit_booking_untold(company, project, visit): app.visit_untold() for the visit worker, once
--    it told of a booking or a move whom it could, in place of app.visit_booked_by(), which knew only
--    who booked it.
drop function app.visit_booked_by(smallint, uuid, timestamptz);
--> statement-breakpoint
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
revoke execute on function app.visit_booking_untold(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_booking_untold(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. app.whatsapp_send_extras(): with how many people were told of the message's visits
--    (`visit_people`), and, of a booking that is still so, the start its customer may not expect
--    and who changed the visit (`untold_at`, `untold_by`). Every other line and the grants stay.
drop function app.whatsapp_send_extras(uuid);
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
--> statement-breakpoint
revoke execute on function app.whatsapp_send_extras(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_extras(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. The taking of a message and its record.

--    app.whatsapp_claim_send(): the chat, held before the message, is still the customer's as the
--    message is taken; the number in use and the visits asked again. A chat emptied since sends
--    nothing. Every other line and the grants stay.
create or replace function app.whatsapp_claim_send(p_message uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_thread uuid;
  v_kind text;
  v_in_use boolean;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  perform 1 from public.whatsapp_threads t
   where t.id = (select m.thread_id from public.whatsapp_messages m
                  where m.id = p_message
                    and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for share;
  select m.created_at, m.thread_id, m.kind into v_created_at, v_thread, v_kind
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'outbound' and m.status = 'queued'
     and m.send_attempted_at is null
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.whatsapp_threads n
                  where n.id = m.thread_id and n.wa_id is not null)
     for update;
  if v_thread is null then
    return false;
  end if;
  select ec.is_active into v_in_use
    from public.entity_channels ec
    join public.whatsapp_threads t on t.channel_id = ec.id
   where t.id = v_thread
     for share of ec;
  if v_in_use is not true then
    return false;
  end if;
  if v_kind <> 'system'
     and exists (select 1 from public.whatsapp_threads t
                  where t.id = v_thread
                    and app.whatsapp_number_opted_out('+' || t.wa_id, t.opted_out_at)) then
    return false;
  end if;
  perform 1 from public.schedule_slots v
    join public.whatsapp_milestone_sends s on s.subject_id = v.project_id
   where s.message_id = p_message
     and v.id = any (case when s.milestone = 'visit_cancelled' then s.visit_ids
                          when s.milestone in ('visit_booked', 'visit_reminder')
                          then array[pg_catalog.split_part(s.occasion, '@', 1)::uuid] end)
   order by v.id
     for share of v;
  if exists (select 1 from app.visit_message_state(p_message) k where not k.stands) then
    return false;
  end if;
  update public.whatsapp_messages m
     set send_attempted_at = pg_catalog.clock_timestamp()
   where m.id = p_message and m.created_at = v_created_at;
  return true;
end
$$;
--> statement-breakpoint

--    app.whatsapp_record_send(): `visit_changed` is recorded with the visits it rests on held, so none
--    of them leaves or takes the time meanwhile unseen; and not of a booking or a reminder that is
--    so again, for the same person coming. `number_out_of_use` also of a number whose WhatsApp id
--    was taken away. The digest of the provider's id for a chat emptied meanwhile, every other line
--    and the grants stay.
create or replace function app.whatsapp_record_send(
  p_message uuid,
  p_status text,
  p_provider_message_id text,
  p_refusal text,
  p_error_code int
) returns table (thread_id uuid, status text, changed boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_entity smallint;
  v_thread uuid;
  v_status text;
  v_attempted_at timestamptz;
  v_in_use boolean;
  v_provider_id text := p_provider_message_id;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not ((p_status = 'sent' and p_provider_message_id is not null and p_refusal is null)
          or (p_status = 'failed' and p_provider_message_id is null and p_refusal is null)
          or (p_status = 'refused' and p_provider_message_id is null and p_refusal is not null)) then
    raise exception 'a send is sent with Meta''s id, failed, or refused with its reason'
      using errcode = 'check_violation';
  end if;
  -- A cancellation's refusal waits for whoever holds its chat to queue another: a visit cancelled
  -- meanwhile was left untold because this message still waited, so it goes after all.
  if p_refusal = 'visit_changed' then
    perform 1 from public.whatsapp_threads t
     where t.id = (select m.thread_id from public.whatsapp_messages m
                    where m.id = p_message
                      and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
       for update;
  else
    -- The chat before its message, as an erasure takes them.
    perform 1 from public.whatsapp_threads t
     where t.id = (select m.thread_id from public.whatsapp_messages m
                    where m.id = p_message
                      and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
       for share;
  end if;
  select m.created_at, m.entity_id, m.thread_id, m.status, m.send_attempted_at
    into v_created_at, v_entity, v_thread, v_status, v_attempted_at
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'outbound'
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_thread is null then
    return;
  end if;
  if v_status <> 'queued'
     or (p_status in ('sent', 'failed') and v_attempted_at is null)
     or (p_status = 'refused' and v_attempted_at is not null) then
    return query select v_thread, v_status, false;
    return;
  end if;
  if p_refusal = 'visit_changed' then
    -- The booking's own visit, or whichever comes at a time the cancellation names.
    perform 1 from public.schedule_slots v
     where v.id = any (array(
             select o.id from public.whatsapp_milestone_sends s
               join public.schedule_slots o on o.project_id in (select app.visit_customer_projects(s.subject_id))
              where s.message_id = p_message and s.subject_kind = 'project'
                and case when s.milestone = 'visit_cancelled'
                         then o.state = 'confirmed' and o.starts_at = any (s.visit_times)
                         else o.id::text = pg_catalog.split_part(s.occasion, '@', 1) end))
     order by v.id
       for share;
    if exists (select 1 from public.whatsapp_milestone_sends s
                 join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
                cross join lateral app.visit_message_state(p_message) k
                where s.message_id = p_message and k.stands
                  and (s.milestone = 'visit_cancelled'
                       or m.template_params ->> 0
                          = (select coalesce(e.display_name, c.name)
                               from public.schedule_slots v
                               left join public.principals e on e.id = v.engineer_id
                               left join public.crews c on c.id = v.crew_id
                              where v.id = pg_catalog.split_part(s.occasion, '@', 1)::uuid))) then
      return query select v_thread, v_status, false;
      return;
    end if;
  end if;
  if p_refusal = 'number_out_of_use' then
    select ec.is_active and ec.provider_ref is not null into v_in_use
      from public.entity_channels ec
      join public.whatsapp_threads t on t.channel_id = ec.id
     where t.id = v_thread
       for share of ec;
    if v_in_use then
      return query select v_thread, v_status, false;
      return;
    end if;
  end if;
  if exists (select 1 from public.whatsapp_threads t where t.id = v_thread and t.wa_id is null) then
    v_provider_id := app.provider_id_digest(p_provider_message_id);
  end if;
  update public.whatsapp_messages m
     set status = p_status, status_at = pg_catalog.now(), refusal = p_refusal,
         error_code = p_error_code, provider_message_id = v_provider_id
   where m.id = p_message and m.created_at = v_created_at;
  if p_status = 'sent' then
    insert into public.whatsapp_message_keys (provider_message_id, entity_id, message_id,
                                              message_created_at, thread_id)
    values (v_provider_id, v_entity, p_message, v_created_at, v_thread);
  end if;
  return query select v_thread, p_status, true;
end
$$;
--> statement-breakpoint

--    app.whatsapp_waiting_out_of_use(): also those that wait on a number in use whose WhatsApp id was
--    taken away, which nothing can be sent on. Every other line and the grants stay.
create or replace function app.whatsapp_waiting_out_of_use(p_entity smallint, p_after uuid,
                                                            p_limit integer)
  returns table (message_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select m.id
      from public.whatsapp_messages m
      join public.whatsapp_threads t on t.id = m.thread_id
      join public.entity_channels ec on ec.id = t.channel_id
     where m.entity_id = p_entity and m.status = 'queued' and m.direction = 'outbound'
       and m.send_attempted_at is null and (not ec.is_active or ec.provider_ref is null)
       and (p_after is null or m.id > p_after)
     order by m.id
     limit least(p_limit, 500);
end
$$;
--> statement-breakpoint

--    app.whatsapp_waiting_unanswered(company, after, limit): the messages of the company that a worker
--    took over an hour ago and never recorded an answer for, by id after the one named: nothing
--    sends them again, and nobody knows whether they arrived.
create or replace function app.whatsapp_waiting_unanswered(p_entity smallint, p_after uuid,
                                                            p_limit integer)
  returns table (message_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select m.id
      from public.whatsapp_messages m
     where m.entity_id = p_entity and m.status = 'queued' and m.direction = 'outbound'
       and m.send_attempted_at < pg_catalog.now() - interval '1 hour'
       and (p_after is null or m.id > p_after)
     order by m.id
     limit least(p_limit, 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_waiting_unanswered(smallint, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_waiting_unanswered(smallint, uuid, integer) to app_user, app_reader;
--> statement-breakpoint
-- 6. app.visit_cancel_check(): counts whoever waits for a visit cancelled before, once this one
--    leaves its time; asks for each person told whether that very person can be told, however many
--    they are; and looks for another visit in all the customer's projects. Who may ask, and that it
--    answers nothing else of the customer, stay, as do the grants.
create or replace function app.visit_cancel_check(p_entity smallint, p_project uuid,
                                                   p_visit uuid default null)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_visits uuid[];
  v_ahead boolean;
  v_chats uuid[];
  v_lost boolean[];
  v_people integer;
  v_template public.whatsapp_templates;
  v_outcomes text[];
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('projects.schedule.write:entity')
             or app.has_perm('projects.write:entity')) then
    raise exception 'projects.schedule.write or projects.write for the company, by a person, is required'
      using errcode = '42501';
  end if;
  select p.account_id into v_account
    from public.projects p
   where p.id = p_project and p.entity_id = p_entity
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_account is null then
    return null;
  end if;
  v_visits := array(select s.id from public.schedule_slots s
                     where s.project_id = p_project and s.entity_id = p_entity
                       and s.state = 'confirmed'
                       and case when p_visit is null then s.starts_at > pg_catalog.now()
                                else s.id = p_visit end);
  -- A message for each person told of a visit still ahead that nobody else comes for, the last one
  -- told first; a visit nobody was told of goes with that one, or alone to the customer's latest
  -- chat, and counts with whoever writes there. Whoever waits for a visit cancelled before is told with them, once these are gone too.
  with visit as (
    select t.thread_id, t.sent_at, coalesce(t.told_at, s.starts_at) as at,
           app.visit_time_taken(p_project, v_visits, coalesce(t.told_at, s.starts_at)) as taken
      from app.visits_told(p_project, v_visits) t
      join public.schedule_slots s on s.id = t.visit_id
  ), ahead as (
    select coalesce(v.thread_id, (select l.thread_id from visit l
                                   where l.at > pg_catalog.now() and not l.taken
                                     and l.thread_id is not null
                                   order by l.sent_at desc limit 1),
                    (select r.thread_id
                       from app.whatsapp_customer_chat(p_entity, v_account, null, false) r)) as chat,
           v.sent_at, v.taken, false as lost
      from visit v where v.at > pg_catalog.now()
     union all
    select w.thread_id, w.sent_at, false, w.lost
      from app.visits_waited_for(p_project, v_visits, pg_catalog.now()) w
     where pg_catalog.cardinality(v_visits) > 0
  ), person as (
    select (pg_catalog.array_agg(a.chat order by a.sent_at desc nulls last))[1] as chat,
           pg_catalog.max(a.sent_at) as sent_at, pg_catalog.bool_and(a.taken) as taken,
           pg_catalog.bool_and(a.lost) as lost
      from ahead a group by app.whatsapp_chat_phone(a.chat))
  select (select pg_catalog.count(*) from visit) = 0 or pg_catalog.count(*) > 0,
         pg_catalog.array_agg(p.chat order by p.sent_at desc nulls last) filter (where not p.taken),
         pg_catalog.array_agg(p.lost order by p.sent_at desc nulls last) filter (where not p.taken),
         pg_catalog.count(*)
    into v_ahead, v_chats, v_lost, v_people
    from person p;
  if not v_ahead then
    return 'not_due';
  end if;
  if v_people > 0 and v_chats is null then
    return 'time_taken';
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_cancelled');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  v_outcomes := array(
    -- Nothing goes again to a person whose message did not arrive: the office calls them.
    select case when v_lost[c.n]
                     or (c.chat is not null
                         and app.whatsapp_chat_phone(r.thread_id)
                             is distinct from app.whatsapp_chat_phone(c.chat))
                then 'no_chat' else r.outcome end
      from pg_catalog.unnest(coalesce(v_chats, array[null::uuid])) with ordinality c(chat, n)
     cross join lateral app.whatsapp_customer_chat(p_entity, v_account, c.chat, false) r
     order by c.n);
  return case when 'queued' = all (v_outcomes) then 'queued'
              when 'queued' = any (v_outcomes) then 'queued_in_part'
              else v_outcomes[1] end;
end
$$;
--> statement-breakpoint

-- 7. Who calls a visit's customer whom WhatsApp did not tell, in place of
--    app.notice_visit_cancel_people(), whose rules for who may be told and for an erased customer stay.
--    A visit has one notice for one reason, whoever caused it and whoever is asked: the project's are
--    asked one after another, and each notice keeps the visits it is about.
--    `start` null, cancelled visits: `visit_ids`, those nobody was asked to call about yet, and any
--    other cancelled one of the same hour that the same people wait for; no row when there are none. A start, a visit booked or moved to it: no row when the last notice about
--    the visit names that start and no word went since of another, or that nobody comes at this one.
--    `told_before`: how many notices about the visit there are, so a start it comes back to has one of
--    its own.
drop function app.notice_visit_cancel_people(smallint, uuid, uuid);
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
    -- wait for at the same time, but none that anybody else waits for, whom nothing would tell then.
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
--> statement-breakpoint
revoke execute on function app.notice_visit_call_people(smallint, uuid, uuid, uuid[], timestamptz)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_visit_call_people(smallint, uuid, uuid, uuid[], timestamptz) to app_user;
