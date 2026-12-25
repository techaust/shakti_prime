-- Folded into the slice's own migration at the join.
--    app.visit_booked_occasion(): for the person of `p_thread` when one is named, since a move goes to
--    each chat told of the visit; a message refused because the visit had changed told nobody, so a
--    move back is told anew; not again while one that says the same still waits; nor to a person the
--    office was asked to give this time by phone. Every other line stays.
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
