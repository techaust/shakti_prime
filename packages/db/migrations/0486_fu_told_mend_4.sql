-- Folded into the slice's own migration at the join.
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
