-- The number a message goes on is held, whatever its state, before that state is read, so taking a
-- message and recording that its number is out of use both wait for a number being put out of use
-- or brought back at that moment. Every other line and the grants stay.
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
  select m.created_at, m.thread_id, m.kind into v_created_at, v_thread, v_kind
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'outbound' and m.status = 'queued'
     and m.send_attempted_at is null
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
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
  if p_refusal = 'visit_changed'
     and exists (select 1 from public.whatsapp_milestone_sends s
                  cross join lateral app.visit_message_state(p_message) k
                  where s.message_id = p_message and s.milestone = 'visit_cancelled' and k.stands) then
    return query select v_thread, v_status, false;
    return;
  end if;
  if p_refusal = 'number_out_of_use' then
    select ec.is_active into v_in_use
      from public.entity_channels ec
      join public.whatsapp_threads t on t.channel_id = ec.id
     where t.id = v_thread
       for share of ec;
    if v_in_use then
      return query select v_thread, v_status, false;
      return;
    end if;
  end if;
  update public.whatsapp_messages m
     set status = p_status, status_at = pg_catalog.now(), refusal = p_refusal,
         error_code = p_error_code, provider_message_id = p_provider_message_id
   where m.id = p_message and m.created_at = v_created_at;
  if p_status = 'sent' then
    insert into public.whatsapp_message_keys (provider_message_id, entity_id, message_id,
                                              message_created_at, thread_id)
    values (p_provider_message_id, v_entity, p_message, v_created_at, v_thread);
  end if;
  return query select v_thread, p_status, true;
end
$$;
