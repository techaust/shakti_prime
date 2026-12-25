-- What the assistants wrote about a person, and what we sent them on WhatsApp, goes with the person.
-- Two ways take a person's records: an erasure somebody asked for (app.erase_privacy_subject()) and
-- the clean-up of customers gone quiet (app.anonymise_stale_leads()). What both empty here is said
-- once, in app.erase_assistant_words(); neither has a statement of its own on these tables, so what
-- is added there is taken both ways.

-- 1. The keys of a suggestion (agent_actions.input_json and decided_input_json) that hold words:
--    ASSISTANT_WORDS in packages/contracts, which a test keeps equal to this.
create or replace function app.assistant_word_keys() returns text[]
  language sql immutable set search_path = '' as $$
  select array['body', 'facts', 'note', 'title']
$$;
--> statement-breakpoint
revoke execute on function app.assistant_word_keys() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- WhatsApp writes the customer's number into the ids it gives its messages, readable by anyone who
-- undoes their base64. So once the number of a chat goes, each id is kept as a digest of itself: a
-- message delivered again, or a receipt that comes late, is still known by it, and it holds nothing
-- of anybody. Its long random part keeps the number from being found by trying them all.
create or replace function app.provider_id_digest(p_id text) returns text
  language sql stable set search_path = '' as $$
  select case when pg_catalog.starts_with(p_id, 'sha256:') then p_id
              else 'sha256:' || pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_id, 'UTF8')), 'hex')
         end
$$;
--> statement-breakpoint
revoke execute on function app.provider_id_digest(text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- A STOP and the number it was said from. Whether a number that said STOP may be kept after its
-- person's records went, for that alone, is the owner's to say: until then it is not
-- (WORKSHOP_DEFAULTS.whatsapp.keepStoppedNumbers, which a test holds equal to this). Kept, it stands
-- on its emptied chat as a digest made with a key of this database, since a telephone number by
-- itself is found by trying them all.
create or replace function app.keeps_stopped_numbers() returns boolean
  language sql immutable set search_path = '' as $$ select false $$;
--> statement-breakpoint
revoke execute on function app.keeps_stopped_numbers() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create table app.stopped_number_key (
  only_one boolean primary key default true check (only_one),
  key text not null
);
--> statement-breakpoint
revoke all on table app.stopped_number_key from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
insert into app.stopped_number_key (key)
values (pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text);
--> statement-breakpoint
create or replace function app.stopped_number_digest(p_wa_id text) returns text
  language sql stable security definer set search_path = '' as $$
  select 'sha256:' || pg_catalog.encode(pg_catalog.sha256(
           pg_catalog.convert_to(k.key || p_wa_id, 'UTF8')), 'hex')
    from app.stopped_number_key k
$$;
--> statement-breakpoint
revoke execute on function app.stopped_number_digest(text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- What an emptied chat keeps of its number: nothing, or the digest of one that said STOP.
create or replace function app.stopped_number_kept(p_wa_id text, p_stopped_at timestamptz) returns text
  language sql stable set search_path = '' as $$
  select case when app.keeps_stopped_numbers() and p_stopped_at is not null
              then app.stopped_number_digest(p_wa_id) end
$$;
--> statement-breakpoint
revoke execute on function app.stopped_number_kept(text, timestamptz) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- When this number last said STOP, in any company, by its chats and by the emptied ones.
create or replace function app.whatsapp_stopped_at(p_wa_id text) returns timestamptz
  language sql stable set search_path = '' as $$
  select greatest(
    (select pg_catalog.max(t.opted_out_at) from public.whatsapp_threads t where t.wa_id = p_wa_id),
    (select pg_catalog.max(t.opted_out_at) from public.whatsapp_threads t
      where t.stopped_digest = (select app.stopped_number_digest(p_wa_id))))
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stopped_at(text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create or replace function app.whatsapp_number_opted_out(p_e164 text, p_stopped_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  with stop as (
    select greatest(p_stopped_at, app.whatsapp_stopped_at(pg_catalog.ltrim(p_e164, '+'))) as at
  )
  select p_e164 is null
      or ((select s.at from stop s) is not null
          and not exists (select 1 from public.contact_phones cp
                            join public.consents g on g.contact_id = cp.contact_id
                           where cp.e164 = p_e164 and g.channel = 'whatsapp'
                             and g.withdrawn_at is null and g.given_at > (select s.at from stop s)))
      or exists (select 1 from public.contact_phones cp
                   join public.consents w on w.contact_id = cp.contact_id
                  where cp.e164 = p_e164 and w.channel = 'whatsapp' and w.withdrawn_at is not null
                    and not exists (select 1 from public.consents g
                                     where g.contact_id = w.contact_id and g.channel = 'whatsapp'
                                       and g.withdrawn_at is null and g.given_at > w.withdrawn_at))
$$;
--> statement-breakpoint

-- The guards ask for each row whether its subject is named in this transaction. Asked of the id as an
-- id, the answer comes from the index; as text it read every name of the transaction for every row,
-- which is what a chat of sixty messages and its audit rows cost most of.
create or replace function app.in_lead_anonymise_scope(p_subject text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select p_subject is not null
     and exists (select 1 from app.lead_anonymise_scope s
                  where s.tx = pg_catalog.pg_current_xact_id()
                    and s.subject_id = case when pg_catalog.pg_input_is_valid(p_subject, 'uuid')
                                            then p_subject::uuid end)
$$;
--> statement-breakpoint

-- 2. A suggestion changes only its decision, once, except that it loses those keys, all of them and
--    nothing else, when its own id is named in this transaction.
create or replace function app.agent_actions_append_only() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'agent_actions is append-only' using errcode = '42501';
  end if;
  if new.input_json = old.input_json - app.assistant_word_keys()
     and new.decided_input_json is not distinct from (old.decided_input_json - app.assistant_word_keys())
     and (pg_catalog.to_jsonb(new) - 'input_json' - 'decided_input_json')
         = (pg_catalog.to_jsonb(old) - 'input_json' - 'decided_input_json')
     and app.in_lead_anonymise_scope(old.id::text) then
    return new;
  end if;
  if old.state = 'executed' and old.reversed_at is null and new.reversed_at is not null
     and (pg_catalog.to_jsonb(new) - 'reversed_at' - 'reversed_by')
         = (pg_catalog.to_jsonb(old) - 'reversed_at' - 'reversed_by') then
    return new;
  end if;
  if old.state <> 'proposed'
     or new.id <> old.id or new.entity_id <> old.entity_id or new.run_id <> old.run_id
     or new.agent <> old.agent or new.action_type <> old.action_type
     or new.input_json <> old.input_json or new.autonomy <> old.autonomy
     or new.created_at <> old.created_at or new.created_by <> old.created_by
     or new.result_id is distinct from old.result_id
     or new.refusal_reason is distinct from old.refusal_reason
     or new.reversed_at is distinct from old.reversed_at
     or new.reversed_by is distinct from old.reversed_by then
    raise exception 'agent_actions changes only its decision, once' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 3. A message keeps what it was written with, except that in a chat named in this transaction it
--    loses its words, whoever wrote them: the text, a button's answer and the values put in a
--    template; and the provider's id becomes a digest of itself. What a removed file was stays, but
--    for its name.
create or replace function app.whatsapp_messages_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_wa_id text;
  v_stopped_at timestamptz;
begin
  if tg_op = 'DELETE' then
    raise exception 'whatsapp_messages is append-only' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if new.direction = 'outbound' then
      if new.status <> 'queued' or new.provider_message_id is not null
         or new.send_attempted_at is not null then
        raise exception 'an outbound message starts queued' using errcode = 'check_violation';
      end if;
      select t.wa_id, t.opted_out_at into v_wa_id, v_stopped_at
        from public.whatsapp_threads t where t.id = new.thread_id;
      if v_wa_id is null then
        raise exception 'the chat has no number to send to' using errcode = 'check_violation';
      end if;
      if new.kind <> 'system' and app.whatsapp_number_opted_out('+' || v_wa_id, v_stopped_at) then
        raise exception 'the customer has opted out of WhatsApp' using errcode = 'check_violation';
      end if;
    end if;
    return new;
  end if;
  if pg_catalog.num_nonnulls(new.body_masked, new.button_payload, new.template_params) = 0
     and (pg_catalog.to_jsonb(new) - array['body_masked', 'button_payload', 'template_params', 'media_summary', 'provider_message_id'])
         = (pg_catalog.to_jsonb(old) - array['body_masked', 'button_payload', 'template_params', 'media_summary', 'provider_message_id'])
     and new.provider_message_id is not distinct from app.provider_id_digest(old.provider_message_id)
     and app.in_lead_anonymise_scope(old.thread_id::text) then
    return new;
  end if;
  if (new.id, new.entity_id, new.thread_id, new.direction, new.kind, new.created_at)
       is distinct from (old.id, old.entity_id, old.thread_id, old.direction, old.kind, old.created_at)
     or (new.template_name, new.template_params, new.body_masked, new.button_payload, new.sent_by,
         new.drafted_by_agent_action_id)
       is distinct from (old.template_name, old.template_params, old.body_masked, old.button_payload,
                         old.sent_by, old.drafted_by_agent_action_id)
     or (old.file_id is not null and new.file_id is distinct from old.file_id)
     or (old.provider_message_id is not null
         and new.provider_message_id is distinct from old.provider_message_id)
     or (old.send_attempted_at is not null
         and new.send_attempted_at is distinct from old.send_attempted_at) then
    raise exception 'a message keeps what it was written with' using errcode = 'check_violation';
  end if;
  if new.status is distinct from old.status
     and not app.whatsapp_status_moves(old.status, new.status) then
    raise exception 'a message status only moves forward' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint

create or replace function app.whatsapp_media_summary_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.media_summary is not null then
      raise exception 'a message is written with no media summary' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.media_summary is not null and new.media_summary is distinct from old.media_summary
     and not (new.media_summary is not distinct from old.media_summary - 'name'
              and app.in_lead_anonymise_scope(old.thread_id::text)) then
    raise exception 'a media summary stays as it was written' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 4. A file or a voice note removed later writes no name on a chat whose number is gone.
create or replace function app.whatsapp_expire_media(
  p_entity smallint, p_years integer, p_messages uuid[], p_failed integer
) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_cutoff timestamptz;
  v_files uuid[];
  v_ids uuid[];
  v_in_use uuid[];
  v_removed jsonb;
begin
  perform app.require_media_expire(p_entity);
  -- At least three years until the CA decides (BLUEPRINT §7.9): a wrong default can never
  -- remove a younger file.
  if p_years is null or p_years not between 3 and 10 then
    raise exception 'the period is 3 to 10 years' using errcode = 'check_violation';
  end if;
  if coalesce(pg_catalog.cardinality(p_messages), 0) > 500 or coalesce(p_failed, -1) < 0 then
    raise exception 'a batch names at most 500 messages' using errcode = 'check_violation';
  end if;
  v_cutoff := pg_catalog.now() - pg_catalog.make_interval(years => p_years);

  -- The messages and their files, locked, so a file is filed nowhere else while it goes.
  select pg_catalog.array_agg(m.file_id order by m.created_at, m.id),
         pg_catalog.array_agg(m.id order by m.created_at, m.id)
    into v_files, v_ids
    from (select m.id, m.created_at, m.file_id
            from public.whatsapp_messages m
            join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
           where m.id = any (coalesce(p_messages, '{}'::uuid[]))
             and m.entity_id = p_entity
             and m.kind = 'media' and m.file_id is not null and m.media_summary is null
             and m.created_at < v_cutoff
             and f.purpose = 'whatsapp_media'
           order by m.created_at, m.id
             for update of m, f) m;
  v_in_use := array(select u.id from app.whatsapp_media_files_in_use(v_files, v_ids, v_cutoff) as u(id));

  with gone as (
    update public.files f
       set deleted_at = coalesce(f.deleted_at, pg_catalog.now()), updated_by = v_actor
     where f.id = any (coalesce(v_files, '{}'::uuid[])) and not (f.id = any (v_in_use))
       and f.entity_id = p_entity
    returning f.id, f.name, f.content_type, f.size, f.status
  ),
  summarised as (
    update public.whatsapp_messages m
       set media_summary = pg_catalog.jsonb_build_object(
             'contentType', g.content_type,
             'size', g.size,
             'verdict', case g.status when 'ready' then 'passed'
                                      when 'rejected' then 'refused'
                                      else 'unchecked' end,
             'keptYears', p_years,
             'removedAt', pg_catalog.to_char(pg_catalog.now() at time zone 'UTC',
                                             'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
             || case when t.wa_id is null then '{}'::jsonb
                     else pg_catalog.jsonb_build_object('name', g.name) end
      from gone g, public.whatsapp_threads t
     where t.id = m.thread_id and m.file_id = g.id and m.id = any (v_ids) and m.entity_id = p_entity
       and m.created_at < v_cutoff
    returning m.id, m.file_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'messageId', s.id, 'fileId', s.file_id) order by s.id), '[]'::jsonb)
    into v_removed
    from summarised s;

  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error,
                                     entity_id)
  values (app.uuid_v7(), 'whatsapp-media-expire', v_started, pg_catalog.clock_timestamp(),
          pg_catalog.jsonb_array_length(v_removed),
          case when p_failed = 0 then null
               else 'the store refused ' || p_failed::text
                    || case when p_failed = 1 then ' file' else ' files' end end,
          p_entity);
  return pg_catalog.jsonb_build_object(
    'removed', v_removed,
    'inUse', coalesce(pg_catalog.cardinality(v_in_use), 0));
end
$$;
--> statement-breakpoint
create or replace function app.drop_voice_note(p_entity smallint, p_file uuid)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_type text;
  v_name text;
  v_size bigint;
begin
  perform app.require_calls_process(p_entity);
  update public.files f
     set deleted_at = pg_catalog.now(), updated_by = app.user_id()
   where f.id = p_file
     and f.entity_id = p_entity
     and f.purpose = 'whatsapp_media' and pg_catalog.starts_with(f.content_type, 'audio/')
     and f.status = 'ready' and f.deleted_at is null
  returning f.content_type, f.name, f.size into v_type, v_name, v_size;
  if not found then
    return false;
  end if;
  update public.whatsapp_messages m
     set media_summary = pg_catalog.jsonb_build_object(
           'contentType', v_type, 'size', v_size, 'verdict', 'passed',
           'removedAt', pg_catalog.to_char(pg_catalog.now() at time zone 'UTC',
                                           'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
           || case when t.wa_id is null then '{}'::jsonb
                   else pg_catalog.jsonb_build_object('name', v_name) end
    from public.whatsapp_threads t
   where t.id = m.thread_id and m.file_id = p_file and m.entity_id = p_entity and m.media_summary is null;
  return true;
end
$$;
--> statement-breakpoint

-- 5. A message still waiting is not taken to be sent once its chat has no number: not one whose
--    words the worker read before they went, nor the answer to a STOP. The chat is held first, so
--    an erasure that has begun is waited for, and is read as it was left: a claim that waited on the
--    message alone read the chat as it stood before.
create or replace function app.whatsapp_claim_send(p_message uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_taken int;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  perform 1 from public.whatsapp_threads t
   where t.id = (select m.thread_id from public.whatsapp_messages m
                  where m.id = p_message
                    and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for share;
  update public.whatsapp_messages m
     set send_attempted_at = pg_catalog.now()
   where m.id = p_message and m.direction = 'outbound' and m.status = 'queued'
     and m.send_attempted_at is null
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.whatsapp_threads n
                  where n.id = m.thread_id and n.wa_id is not null)
     and (m.kind = 'system'
          or not exists (select 1 from public.whatsapp_threads t
                          where t.id = m.thread_id
                            and app.whatsapp_number_opted_out('+' || t.wa_id, t.opted_out_at)));
  get diagnostics v_taken = row_count;
  return v_taken = 1;
end
$$;
--> statement-breakpoint

-- What WhatsApp answered to a message whose chat was emptied while it was on its way is kept as the
-- digest of its id from the first.
create or replace function app.whatsapp_record_send(p_message uuid, p_status text, p_provider_message_id text,
                                                    p_refusal text, p_error_code int)
  returns table (thread_id uuid, status text, changed boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_entity smallint;
  v_thread uuid;
  v_status text;
  v_attempted_at timestamptz;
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
  -- The chat before its message, as an erasure takes them.
  perform 1 from public.whatsapp_threads t
   where t.id = (select m.thread_id from public.whatsapp_messages m
                  where m.id = p_message
                    and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for share;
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

-- A receipt finds its message by the id or by its digest.
create or replace function app.whatsapp_record_status(p_provider_message_id text, p_status text, p_at timestamptz,
                                                      p_error_code int)
  returns table (message_id uuid, thread_id uuid, entity_id smallint, status text, changed boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key public.whatsapp_message_keys;
  v_status text;
  v_direction text;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('sent', 'delivered', 'read', 'failed') then
    raise exception 'a delivery status is sent, delivered, read or failed' using errcode = 'check_violation';
  end if;
  select * into v_key from public.whatsapp_message_keys k
   where k.provider_message_id = any (array[p_provider_message_id, app.provider_id_digest(p_provider_message_id)])
     and k.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_key.provider_message_id is null then
    return;
  end if;
  select m.status, m.direction into v_status, v_direction
    from public.whatsapp_messages m
   where m.id = v_key.message_id and m.created_at = v_key.message_created_at
   for update;
  if v_direction <> 'outbound' or not app.whatsapp_status_moves(v_status, p_status) then
    return query select v_key.message_id, v_key.thread_id, v_key.entity_id, v_status, false;
    return;
  end if;
  update public.whatsapp_messages m
     set status = p_status,
         status_at = least(coalesce(p_at, pg_catalog.now()), pg_catalog.now()),
         error_code = case when p_status = 'failed' then p_error_code else m.error_code end
   where m.id = v_key.message_id and m.created_at = v_key.message_created_at;
  return query select v_key.message_id, v_key.thread_id, v_key.entity_id, p_status, true;
end
$$;
--> statement-breakpoint

-- A message delivered again finds its key by the id or by its digest, and says when the chat it was
-- in has been emptied since (`erased`): that delivery is finished, or it would make the person anew
-- from the name and number it still carries.
drop function app.whatsapp_record_inbound(text, text, text, text, text, text, timestamptz, text, boolean);
--> statement-breakpoint
create function app.whatsapp_record_inbound(
  p_phone_number_id text,
  p_wa_id text,
  p_provider_message_id text,
  p_kind text,
  p_body_masked text,
  p_button_payload text,
  p_sent_at timestamptz,
  p_handled_by text,
  p_platform boolean default false
) returns table (
  entity_id smallint,
  thread_id uuid,
  message_id uuid,
  duplicate boolean,
  first_message boolean,
  account_id uuid,
  opportunity_id uuid,
  holders int,
  opted_out boolean,
  handled_by text,
  file_id uuid,
  erased boolean
)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_channel_id uuid;
  v_entity smallint;
  v_thread public.whatsapp_threads;
  v_created boolean;
  v_key public.whatsapp_message_keys;
  v_message uuid;
  v_at timestamptz := least(coalesce(p_sent_at, pg_catalog.now()), pg_catalog.now());
  v_holders int;
  v_account uuid;
  v_phone uuid;
  v_lead uuid;
  v_lead_owner uuid;
  v_first boolean;
  v_file uuid;
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('text', 'media', 'button')
     or p_wa_id is null or p_wa_id !~ '^[1-9][0-9]{6,14}$'
     or p_handled_by is null or p_handled_by not in ('assistant', 'people') then
    raise exception 'an inbound message needs its kind, the sender''s number and who answers'
      using errcode = 'check_violation';
  end if;
  select ec.id, ec.entity_id into v_channel_id, v_entity
    from public.entity_channels ec
   where ec.provider_ref = p_phone_number_id and ec.channel = 'whatsapp' and ec.is_active
     and ec.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_channel_id is null then
    return;
  end if;

  -- One delivery of a message at a time: the second waits, then finds the key.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('whatsapp:' || p_provider_message_id, 0));
  select * into v_key from public.whatsapp_message_keys k
   where k.provider_message_id = any (array[p_provider_message_id, app.provider_id_digest(p_provider_message_id)]);
  if v_key.provider_message_id is not null then
    select * into v_thread from public.whatsapp_threads t where t.id = v_key.thread_id;
    select m.file_id into v_file from public.whatsapp_messages m
     where m.id = v_key.message_id and m.created_at = v_key.message_created_at;
    v_first := not exists (select 1 from public.whatsapp_messages m
                            where m.thread_id = v_thread.id and m.direction = 'inbound'
                              and (m.created_at, m.id) < (v_key.message_created_at, v_key.message_id));
    select pg_catalog.count(distinct a.id)::int into v_holders
      from public.contact_phones cp
      join public.account_contacts ac on ac.contact_id = cp.contact_id
      join public.accounts a on a.id = ac.account_id and a.archived_at is null
      join public.account_entities ae on ae.account_id = a.id and ae.entity_id = v_thread.entity_id
     where cp.e164 = '+' || v_thread.wa_id;
    return query select v_thread.entity_id, v_thread.id, v_key.message_id, true, v_first,
                        v_thread.account_id, v_thread.opportunity_id, coalesce(v_holders, 0),
                        app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at),
                        v_thread.handled_by, v_file, v_thread.wa_id is null;
    return;
  end if;

  insert into public.whatsapp_threads (id, entity_id, channel_id, wa_id, handled_by, handoff_reason,
                                       handed_off_at, opted_out_at, created_by)
  values (app.uuid_v7(), v_entity, v_channel_id, p_wa_id, p_handled_by,
          case when p_handled_by = 'people' then 'no_assistant' end,
          case when p_handled_by = 'people' then pg_catalog.now() end,
          app.whatsapp_stopped_at(p_wa_id),
          v_actor)
  on conflict on constraint whatsapp_threads_channel_wa_unique do nothing;
  v_created := found;
  select * into v_thread from public.whatsapp_threads t
   where t.channel_id = v_channel_id and t.wa_id = p_wa_id for update;

  -- The company's live customers holding the number.
  select pg_catalog.count(distinct a.id)::int, (pg_catalog.array_agg(distinct a.id))[1]
    into v_holders, v_account
    from public.contact_phones cp
    join public.account_contacts ac on ac.contact_id = cp.contact_id
    join public.accounts a on a.id = ac.account_id and a.archived_at is null
    join public.account_entities ae on ae.account_id = a.id and ae.entity_id = v_entity
   where cp.e164 = '+' || p_wa_id;
  if v_thread.account_id is not null then
    v_account := v_thread.account_id;
  elsif v_holders <> 1 then
    v_account := null;
  end if;
  if v_account is not null then
    select cp.id into v_phone
      from public.contact_phones cp
      join public.account_contacts ac on ac.contact_id = cp.contact_id
     where ac.account_id = v_account and cp.e164 = '+' || p_wa_id
     order by cp.is_primary desc, cp.id
     limit 1;
    select o.id, o.owner_id into v_lead, v_lead_owner
      from public.opportunities o
     where o.account_id = v_account and o.entity_id = v_entity
       and o.state = 'open' and o.archived_at is null
     order by o.created_at desc, o.id desc
     limit 1;
  end if;

  v_message := app.uuid_v7();
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                        body_masked, button_payload, created_at)
  values (v_message, v_entity, v_thread.id, 'inbound', p_kind, p_provider_message_id,
          p_body_masked, p_button_payload, v_at);
  insert into public.whatsapp_message_keys (provider_message_id, entity_id, message_id,
                                            message_created_at, thread_id)
  values (p_provider_message_id, v_entity, v_message, v_at, v_thread.id);

  update public.whatsapp_threads t
     set account_id = v_account,
         contact_phone_id = v_phone,
         opportunity_id = v_lead,
         assignee_id = coalesce(v_lead_owner,
                                (select ae.owner_id from public.account_entities ae
                                  where ae.account_id = v_account and ae.entity_id = v_entity)),
         window_open_until = greatest(t.window_open_until, v_at + interval '24 hours'),
         last_inbound_at = greatest(t.last_inbound_at, v_at),
         -- A message the platform answers itself waits for no person; a question before it
         -- still does.
         needs_reply = t.needs_reply or not coalesce(p_platform, false),
         updated_by = v_actor
   where t.id = v_thread.id
  returning * into v_thread;

  return query select v_thread.entity_id, v_thread.id, v_message, false, v_created,
                      v_thread.account_id, v_thread.opportunity_id, v_holders,
                      app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at),
                      v_thread.handled_by, null::uuid, false;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_record_inbound(text, text, text, text, text, text, timestamptz, text, boolean) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_record_inbound(text, text, text, text, text, text, timestamptz, text, boolean) to app_user;
--> statement-breakpoint
-- Whether the chat a WhatsApp message came in was emptied since: the lead intake asks it of a message
-- whose sender it has just recorded, and holds the chat to its end.
create or replace function app.whatsapp_message_erased(p_provider_message_id text) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_erased boolean;
begin
  if app.user_id() is null or not app.has_perm('crm.ingest.run:entity') then
    raise exception 'crm.ingest.run is required' using errcode = '42501';
  end if;
  select t.wa_id is null into v_erased
    from public.whatsapp_threads t
   where t.id = (select k.thread_id from public.whatsapp_message_keys k
                  where k.provider_message_id = any (array[p_provider_message_id, app.provider_id_digest(p_provider_message_id)])
                    and k.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for share;
  return coalesce(v_erased, false);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_message_erased(text) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.whatsapp_message_erased(text) to app_user;
--> statement-breakpoint
-- 6. The traces of runs go with the chat they read, named by its own id: on a customer others share
--    no customer is named. By their indexes, one for each way a trace is found.
create or replace function app.drop_anonymised_agent_traces() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.agent_run_traces r
   where r.id in (
     select x.id from public.agent_run_traces x where x.subject_id = new.subject_id
     union all
     select x.id from public.agent_run_traces x where x.thread_id = new.subject_id
     union all
     select x.id from public.whatsapp_threads t
       join public.agent_run_traces x on x.thread_id = t.id
      where t.account_id = new.subject_id);
  return new;
end
$$;
--> statement-breakpoint

-- 7. The one place. Of the leads, the chats and the calls it is given, and of nothing else: whose they
--    are is the caller's to decide, and on a customer others share a customer's id would reach the
--    other people's drafts, so it is never asked for one. A run names the chat it was bound to and the
--    call it read, so what it made of them goes with them though the lead it is about stays.
--    - What the assistants proposed about them loses its words, whatever became of it: the keys of
--      step 1, in what was proposed and in what a person changed it to. Who proposed what, when, how
--      it was decided and what it made stay, so no figure of the assistants' record moves.
--    - A suggestion still open leaves the inbox with no decision: a refusal would count against the
--      assistant, and there is nothing left to approve.
--    - The traces of those runs go, and of every run of the chats and the calls.
--    - Every message of the chats loses its words, theirs and ours, and its provider's id becomes a
--      digest; that it was sent, when, how and by which template stays.
--    - The calls are marked, so nothing still being made of one is written (step 8).
--    - The audit rows of the runs, the suggestions and the inbox items keep who, what and when.
--    Answers how many suggestions and messages lost words.
create or replace function app.erase_assistant_words(p_leads uuid[], p_threads uuid[], p_calls uuid[])
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_actor uuid := app.user_id();
  v_actions uuid[];
  v_runs uuid[];
  v_items uuid[];
  v_audit record;
  v_drafts integer;
  v_messages integer;
begin
  v_runs := array(
    select r.id from public.agent_runs r where r.thread_id is not null and r.thread_id = any (p_threads)
    union
    select r.id from public.agent_runs r where r.provider_call_id is not null and r.provider_call_id = any (p_calls));
  select coalesce(pg_catalog.array_agg(a.id), '{}'),
         array(select r from pg_catalog.unnest(v_runs || pg_catalog.array_agg(a.run_id)) r group by r)
    into v_actions, v_runs
    from (
     select x.id, x.run_id from public.agent_actions x
      where x.input_json ->> 'opportunityId'
            = any (array(select l::text from pg_catalog.unnest(p_leads) l))
     union
     select x.id, x.run_id from public.agent_actions x
      where x.input_json ->> 'threadId' is not null
        and x.input_json ->> 'threadId'
            = any (array(select t::text from pg_catalog.unnest(p_threads) t))
     union
     select x.id, x.run_id from public.agent_actions x where x.run_id = any (v_runs)) a;
  v_items := array(select i.id from public.inbox_items i where i.agent_action_id = any (v_actions));

  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_actions || v_runs || v_items || coalesce(p_threads, '{}')) s
   where not exists (select 1 from app.lead_anonymise_scope n where n.tx = v_tx and n.subject_id = s);

  update public.agent_actions x
     set input_json = x.input_json - app.assistant_word_keys(),
         decided_input_json = x.decided_input_json - app.assistant_word_keys()
   where x.id = any (v_actions)
     and (x.input_json ?| app.assistant_word_keys()
          or coalesce(x.decided_input_json ?| app.assistant_word_keys(), false));
  get diagnostics v_drafts = row_count;

  update public.inbox_items i
     set state = 'done', done_by = v_actor, done_at = pg_catalog.now(), updated_by = v_actor
   where i.id = any (v_items) and i.state = 'open';

  -- A run about another person's lead may have read one of the chats: its trace shows what was said.
  delete from public.agent_run_traces r
   where r.id in (select x.id from public.agent_run_traces x where x.run_id = any (v_runs)
                  union all
                  select x.id from public.agent_run_traces x where x.thread_id = any (p_threads));

  -- Told are those that lose words; an id alone is nothing the person said or was sent.
  v_messages := (select pg_catalog.count(*) from public.whatsapp_messages m
                  where m.thread_id = any (p_threads)
                    and (pg_catalog.num_nonnulls(m.body_masked, m.button_payload, m.template_params) > 0
                         or m.media_summary ? 'name'));
  update public.whatsapp_messages m
     set body_masked = null, button_payload = null, template_params = null,
         media_summary = m.media_summary - 'name',
         provider_message_id = app.provider_id_digest(m.provider_message_id)
   where m.thread_id = any (p_threads)
     and (pg_catalog.num_nonnulls(m.body_masked, m.button_payload, m.template_params) > 0
          or m.media_summary ? 'name'
          or not pg_catalog.starts_with(m.provider_message_id, 'sha256:'));
  update public.whatsapp_message_keys k
     set provider_message_id = app.provider_id_digest(k.provider_message_id)
   where k.thread_id = any (p_threads) and not pg_catalog.starts_with(k.provider_message_id, 'sha256:');
  update public.provider_calls c set erased_at = pg_catalog.now()
   where c.id = any (p_calls) and c.erased_at is null;

  -- Row by row, by its key, as the clean-up does: joined as sets, the planner may read the whole of
  -- audit_logs for a few.
  for v_audit in
    select l.id, l.created_at, app.audit_blank(l.input_json) as input_blank,
           app.audit_blank(l.before_json) as before_blank, app.audit_blank(l.after_json) as after_blank
      from public.audit_logs l
     where l.aggregate_type = any (array['agent_run', 'agent_action', 'inbox_item'])
       and l.aggregate_id = any (array(select s::text from pg_catalog.unnest(v_runs || v_actions || v_items) s))
  loop
    update public.audit_logs l
       set input_json = v_audit.input_blank, before_json = v_audit.before_blank,
           after_json = v_audit.after_blank
     where l.id = v_audit.id and l.created_at = v_audit.created_at
       and (l.input_json is distinct from v_audit.input_blank
            or l.before_json is distinct from v_audit.before_blank
            or l.after_json is distinct from v_audit.after_blank);
  end loop;

  return pg_catalog.jsonb_build_object('assistant_drafts', v_drafts, 'messages', v_messages);
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_assistant_words(uuid[], uuid[], uuid[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 8. Nothing is written after. A run that read a lead, a chat or a recorded call before its records
--    went files what it made of them just after: a suggestion about them is refused, and so is the
--    summary of the call, and its run is then kept as failed, without the trace of what it read. Each
--    waits for whoever holds the lead, the chat or the call now, in the order an erasure takes them.
create or replace function app.records_gone(p_type text, p_subject text, p_thread text, p_call uuid)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gone boolean := false;
  v_found boolean;
begin
  if p_subject is not null and pg_catalog.pg_input_is_valid(p_subject, 'uuid') then
    if p_type = 'opportunity' then
      select o.anonymised_at is not null into v_found
        from public.opportunities o where o.id = p_subject::uuid for key share;
    elsif p_type = 'account' then
      select a.anonymised_at is not null into v_found
        from public.accounts a where a.id = p_subject::uuid for key share;
    end if;
    v_gone := coalesce(v_found, false);
  end if;
  if p_thread is not null and pg_catalog.pg_input_is_valid(p_thread, 'uuid') then
    v_found := null;
    select t.wa_id is null into v_found
      from public.whatsapp_threads t where t.id = p_thread::uuid for key share;
    v_gone := v_gone or coalesce(v_found, false);
  end if;
  if p_call is not null then
    v_found := null;
    select c.erased_at is not null into v_found
      from public.provider_calls c where c.id = p_call for key share;
    v_gone := v_gone or coalesce(v_found, false);
  end if;
  return v_gone;
end
$$;
--> statement-breakpoint
revoke execute on function app.records_gone(text, text, text, uuid) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create or replace function app.agent_actions_refuse_gone() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_thread uuid;
  v_call uuid;
begin
  select r.thread_id, r.provider_call_id into v_thread, v_call from public.agent_runs r where r.id = new.run_id;
  if app.records_gone('opportunity', new.input_json ->> 'opportunityId',
                      coalesce(new.input_json ->> 'threadId', v_thread::text), v_call) then
    raise exception 'the records this is about were removed'
      using errcode = 'check_violation', constraint = 'agent_action_records_gone';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_actions_refuse_gone() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger agent_actions_refuse_gone before insert on public.agent_actions
  for each row execute function app.agent_actions_refuse_gone();
--> statement-breakpoint
create or replace function app.agent_run_traces_skip_gone() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.records_gone(new.subject_type, new.subject_id::text, new.thread_id::text,
                      (select r.provider_call_id from public.agent_runs r where r.id = new.run_id)) then
    return null;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_run_traces_skip_gone() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger agent_run_traces_skip_gone before insert on public.agent_run_traces
  for each row execute function app.agent_run_traces_skip_gone();
--> statement-breakpoint
create or replace function app.copilot_notes_refuse_gone() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.records_gone('opportunity', new.opportunity_id::text, null, new.provider_call_id) then
    raise exception 'the records this is about were removed'
      using errcode = 'check_violation', constraint = 'copilot_note_records_gone';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.copilot_notes_refuse_gone() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger copilot_notes_refuse_gone before insert on public.copilot_notes
  for each row execute function app.copilot_notes_refuse_gone();
--> statement-breakpoint

-- 9. A chat matched to no customer holds a number and no more than that, so it is found by the number.

-- The chats with no customer on a number of these people, read before the numbers go: 'asker' where
-- nobody else still known has the number, else 'unclear', which is asked about.
create or replace function app.privacy_unmatched_chats(p_people uuid[])
  returns table (id uuid, entity_id smallint, at timestamptz, whose text)
  language sql stable set search_path = '' as $$
  select h.id, h.entity_id, greatest(h.last_inbound_at, h.created_at),
         case when app.privacy_number_of(null, h.wa_id, p_people) then 'asker' else 'unclear' end
    from public.whatsapp_threads h
   where h.account_id is null
     and h.wa_id = any (array(select pg_catalog.substr(p.e164, 2) from public.contact_phones p
                               where p.contact_id = any (p_people)))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_unmatched_chats(uuid[]) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- What the case shows before an erasure, as it stood, with those chats.
create or replace function app.privacy_erasure_items(p_entity smallint, p_request uuid)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text, uploaded_by uuid, joined_into uuid, whose text, order_id uuid,
                 order_no text, said text, version text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  v record;
  v_phones uuid[];
  v_open uuid[];
  v_since timestamptz;
  v_before uuid[];
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'erasure' or r.state <> 'in_progress' or r.subject_kind = 'employee'
     or (r.erased_at is not null and r.erasure_json -> 'reach' is null) then
    return;
  end if;
  select * into v from app.privacy_case_reach(p_entity, p_request);
  if v.before is null and r.subject_kind = 'lead' and app.privacy_several_people(v.full_accounts) then
    return;
  end if;
  v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v.people));
  v_open := app.privacy_open_orders(v.full_accounts || v.person_accounts);
  if v.before is not null then
    -- Nothing can be done yet while every order it waits for is still open.
    if not app.privacy_can_finish(p_request) then
      return;
    end if;
    v_since := (v.before ->> 'at')::timestamptz;
    v_before := app.privacy_ids(v.before, 'theirs') || app.privacy_ids(v.before, 'kept')
      || app.privacy_ids(v.before, 'near');
  end if;
  return query
    with shown as (
      -- On the customers others share, by whose each is.
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, s.whose
        from app.privacy_shared_records(v.person_accounts, v.people, v.before) s
       where s.whose in ('unclear', 'asker')
      union all
      -- On a customer that is theirs alone, everything.
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, 'asker'
        from app.privacy_shared_records(v.full_accounts, v.people, v.before) s
       where s.kind <> 'customer'
         and (s.kind <> 'lead' or exists (select 1 from public.opportunities o
                                           where o.id = s.record_id and o.anonymised_at is null))
      union all
      select 'customer', a.id, null, a.created_at, false, 'asker'
        from public.accounts a where a.id = any (v.full_accounts) and a.name <> ''
      union all
      -- On any other, by a number that is theirs alone.
      select 'chat', h.id, h.entity_id, greatest(h.last_inbound_at, h.created_at), false, 'asker'
        from public.whatsapp_threads h
       where h.contact_phone_id = any (v_phones) and h.wa_id is not null
         and not (coalesce(h.account_id = any (v.full_accounts || v.person_accounts), false))
         and app.privacy_number_of(h.contact_phone_id, h.wa_id, v.people)
      union all
      select 'call', pc.id, pc.entity_id, pc.started_at, false, 'asker'
        from public.provider_calls pc join public.opportunities o on o.id = pc.opportunity_id
       where pc.contact_phone_id = any (v_phones)
         and not (o.account_id = any (v.full_accounts || v.person_accounts))
         and app.privacy_number_of(pc.contact_phone_id, null, v.people)
      union all
      -- And the chats with no customer on their numbers.
      select 'chat', u.id, u.entity_id, u.at, false, u.whose from app.privacy_unmatched_chats(v.people) u),
    listed as (
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, s.whose, n.id as order_id
        from shown s
        left join lateral (
          select so.id from public.sales_orders so
           where s.kind in ('customer', 'lead', 'order') and so.id = any (v_open)
             and case s.kind when 'order' then so.id = s.record_id
                             when 'lead' then so.opportunity_id = s.record_id
                             when 'customer' then s.record_id
                               in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                             else false end
           order by so.created_at, so.id limit 1) n on true
       where ((s.kind = any (app.privacy_asked_kinds())
               and (s.kind <> 'call' or app.privacy_call_holds(s.record_id)))
              or (s.kind = 'order' and s.whose = 'asker' and n.id is not null))
         and (v_since is null
              or (s.at > v_since and s.kind <> 'customer' and not (s.record_id = any (v_before)))
              or (s.kind in ('customer', 'site') and app.privacy_changed_since(v.before, s.kind, s.record_id)))
      union all
      select 'person', c.id, null, c.created_at, false,
             case when c.id = any (v.people) then 'asker' else 'other' end, null
        from public.contacts c
       where c.name <> ''
         and (c.id = any (v.people)
              or exists (select 1 from public.account_contacts ac
                          where ac.contact_id = c.id and ac.account_id = any (v.person_accounts)))),
    said as (
      select l.*, case when l.whose = 'unclear' then app.privacy_item_said(p_request, l.kind, l.record_id) end as said
        from listed l)
    select l.kind, l.record_id, l.entity_id, l.at, l.names_asker, i.choice,
           case l.kind when 'upload' then (select f.created_by from public.files f where f.id = l.record_id) end,
           case l.kind when 'customer' then
             (select a from pg_catalog.unnest(v.person_accounts) a
               where l.record_id = any (app.joined_customers(array[a]))
                 and not exists (select 1 from public.customer_merges cm
                                  where cm.merged_account_id = a and cm.undone_at is null)
               order by a limit 1) end,
           l.whose, l.order_id, so.so_no, l.said,
           pg_catalog.md5(pg_catalog.string_agg(
             pg_catalog.concat_ws(':', l.kind, l.record_id, l.whose, l.order_id, l.said), ' ')
             over (order by l.kind, l.record_id, l.whose
                   rows between unbounded preceding and unbounded following))
      from said l
      left join public.sales_orders so on so.id = l.order_id
      left join public.privacy_request_items i
        on l.whose = 'unclear' and i.request_id = p_request and i.kind = l.kind and i.record_id = l.record_id
       and i.said = l.said
     order by pg_catalog.array_position(app.privacy_asked_kinds(), l.kind), l.at, l.record_id;
end
$$;
--> statement-breakpoint

-- The clean-up goes by leads, and such a chat has none. The chats of one company with no customer,
-- none of whose number is on record, in which nobody wrote for the whole period, theirs or ours.
create or replace function app.stale_chats(p_entity smallint, p_months integer, p_limit integer)
  returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_cutoff timestamptz;
begin
  if app.user_id() is null or not app.has_perm('crm.retention.run:entity') then
    raise exception 'crm.retention.run is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_months is null or p_months < 12 or p_months > 120 then
    raise exception 'the retention period must be between 12 and 120 months'
      using errcode = '22023';
  end if;
  -- No number of them would take every chat that is due in one transaction.
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'a night takes 1 to 500 chats' using errcode = '22023';
  end if;
  v_cutoff := pg_catalog.now() - pg_catalog.make_interval(months => p_months);
  return query
    select t.id from public.whatsapp_threads t
     where t.account_id is null and t.entity_id = p_entity and t.wa_id is not null
       and t.created_at < v_cutoff
       and (t.last_inbound_at is null or t.last_inbound_at < v_cutoff)
       and not exists (select 1 from public.whatsapp_messages m
                        where m.thread_id = t.id and m.created_at >= v_cutoff)
       and not exists (select 1 from public.contact_phones p where p.e164 = '+' || t.wa_id)
     order by t.created_at, t.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.stale_chats(smallint, integer, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stale_chats(smallint, integer, integer) to app_user, app_reader;
--> statement-breakpoint

-- Empties them as the clean-up of a customer empties theirs: the words by the one list, the papers
-- and files sent in the chat, and the number. One that fails changes nothing and is recorded; the
-- others go on.
create or replace function app.anonymise_stale_chats(p_entity smallint, p_months integer, p_limit integer)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_chat uuid;
  v_files uuid[];
  v_done uuid[] := '{}';
  v_failed integer := 0;
  v_state text;
begin
  for v_chat in select s from app.stale_chats(p_entity, p_months, p_limit) s loop
    begin
      -- A message arriving now, or a customer being found for it, holds it and keeps it for tonight.
      perform 1 from public.whatsapp_threads x where x.id = v_chat for update skip locked;
      continue when not found;
      continue when not exists (
        select 1 from public.whatsapp_threads t
         where t.id = v_chat and t.account_id is null
           and not exists (select 1 from public.contact_phones p where p.e164 = '+' || t.wa_id)
           and not exists (select 1 from public.whatsapp_messages m
                            where m.thread_id = t.id
                              and m.created_at >= pg_catalog.now() - pg_catalog.make_interval(months => p_months)));
      v_files := (select p.files from app.retention_papers('{}', array[v_chat]) p)
        || array(select m.file_id from public.whatsapp_messages m
                  where m.thread_id = v_chat and m.direction = 'inbound' and m.file_id is not null);
      update public.files f
         set name = 'Erased file', updated_by = v_actor
       where f.id = any (v_files) and f.name <> 'Erased file';
      update public.files f
         set scan_result = f.scan_result - 'lastFour', updated_by = v_actor
       where f.id = any (v_files)
         and f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
      update public.files f
         set deleted_at = pg_catalog.now(), bytes_pending = true, updated_by = v_actor
       where f.id = any (v_files) and f.deleted_at is null;
      perform app.erase_assistant_words('{}', array[v_chat], '{}');
      update public.whatsapp_threads x
         set stopped_digest = app.stopped_number_kept(x.wa_id, x.opted_out_at), wa_id = null,
             needs_reply = false, updated_by = v_actor
       where x.id = v_chat;
      delete from app.lead_anonymise_scope s where s.tx = v_tx;
      v_done := v_done || v_chat;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v_failed := v_failed + 1;
    end;
  end loop;
  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error, entity_id)
  values (v_run, 'chats-anonymise', v_started, pg_catalog.clock_timestamp(), pg_catalog.cardinality(v_done),
          case when v_failed > 0 then 'failed with code ' || v_state || ' for ' || v_failed::text
                 || case when v_failed = 1 then ' chat' else ' chats' end end, p_entity);
  return pg_catalog.jsonb_build_object('chats', pg_catalog.to_jsonb(v_done), 'failed', v_failed);
end
$$;
--> statement-breakpoint
revoke execute on function app.anonymise_stale_chats(smallint, integer, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.anonymise_stale_chats(smallint, integer, integer) to app_user;
--> statement-breakpoint

-- 10. The erasure somebody asked for, as it stood, with that one call in place of its own statements
--    on the suggestions and the messages.
create or replace function app.erase_privacy_subject(p_entity smallint, p_request uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_now timestamptz := pg_catalog.now();
  v_reach record;
  v_person_only uuid[] := '{}';
  -- The joined customers that were the person's own record, of customers with other people.
  v_own uuid[] := '{}';
  v_full uuid[] := '{}';
  v_kept_accounts uuid[] := '{}';
  v_leads uuid[];
  v_contacts uuid[];
  v_unlink uuid[] := '{}';
  v_threads uuid[];
  v_told_chats uuid[];
  v_phone_ids uuid[];
  v_subjects uuid[];
  v_kept_sites uuid[];
  v_kept_orders uuid[];
  v_orders uuid[];
  v_kept_quotes uuid[];
  v_person_calls uuid[];
  v_files uuid[];
  v_counts jsonb := '{}'::jsonb;
  v_kept jsonb := '[]'::jsonb;
  v_n integer;
  v_result jsonb;
  v_parts jsonb := '[]'::jsonb;
  v_part_files uuid[];
  v_part_audit text[];
  v_found uuid[];
  v_held uuid[];
  v_holding uuid[];
  -- On a customer others share: what is the asker's own, and what waits for an order.
  v_told_all jsonb;
  v_seen jsonb;
  v_missing integer;
  v_full_leads uuid[];
  v_shared record;
  v_sites uuid[];
  v_projects uuid[];
  v_open_orders uuid[];
  v_buyer_orders uuid[];
  v_wait_accounts uuid[];
  v_wait_sites uuid[];
  v_wait_quotes uuid[];
  v_wait_documents uuid[];
  v_renamed uuid[];
  v_renamed_gstins text[];
  v_told record;
  v_audit_rows uuid[] := '{}';
  v_waiting jsonb;
  v_kept_by_choice uuid[];
  v_kept_chats uuid[];
  v_kept_calls uuid[];
  v_kept_documents uuid[];
  v_calls integer;
  -- Looking again, once an order that was waited for has closed: what was written down then, and
  -- what waited.
  v_again boolean;
  v_before jsonb;
  v_theirs uuid[];
  v_waited_names uuid[] := '{}';
  v_waited_sites uuid[] := '{}';
  v_waited_quotes uuid[] := '{}';
  v_law_customers uuid[];
  v_near uuid[];
begin
  if v_actor is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity
     for update;
  if not found then
    raise exception 'privacy request % not found', p_request using errcode = 'no_data_found';
  end if;
  v_again := r.erased_at is not null;
  if r.kind <> 'erasure' or r.state <> 'in_progress' or (v_again and r.erasure_json -> 'reach' is null) then
    raise exception 'privacy request % cannot be erased now', p_request
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;

  -- Someone on the staff: nothing is erased, and each kept staff record is named with its count
  -- (DP1b, app.erase_privacy_people()).
  if r.subject_kind = 'employee' then
    v_result := pg_catalog.jsonb_build_object(
      'erased', '{}'::jsonb,
      'kept', app.erase_privacy_people(p_entity, p_request, r.employee_id, '{}', '{}', '{}', '{}', '{}')
              -> 'kept',
      'waiting', '[]'::jsonb, 'files', '[]'::jsonb);
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result - 'files'
     where id = p_request;
    return v_result;
  end if;

  -- The customers erased whole, and the people erased. A customer joined into another is part of
  -- it, through as many joins as there are, so it is erased or kept with it. They are held in id
  -- order and read again until they are the ones held: a join that was running when this began is
  -- waited for, and what it brought is erased too.
  -- When an order it waited for has closed, all of this runs again over the same customers and the
  -- same person: what the order held back goes, and with it what was written since.
  loop
    select * into v_reach from app.privacy_case_reach(p_entity, p_request);
    v_full := v_reach.full_accounts;
    v_person_only := v_reach.person_accounts;
    v_own := v_reach.own_accounts;
    v_contacts := v_reach.people;
    v_before := v_reach.before;
    v_unlink := array(select distinct ac.contact_id from public.account_contacts ac
                       where not v_again and ac.account_id = any (v_full) and not (ac.contact_id = any (v_contacts)));
    v_found := array(select a from pg_catalog.unnest(v_full || v_person_only) a order by a);
    exit when v_found = v_held;
    v_held := v_found;
    perform 1 from public.accounts a where a.id = any (v_held) order by a.id for update;
  end loop;

  -- A lead names no one: on a customer with several people it would take them all.
  if not v_again and r.subject_kind = 'lead' and app.privacy_several_people(v_full) then
    raise exception 'privacy request % is about a lead whose customer has several people', p_request
      using errcode = 'check_violation', constraint = 'privacy_lead_several_people';
  end if;

  -- Hold their leads in every company and the people, in id order.
  perform 1 from public.opportunities o where o.account_id = any (v_full) order by o.id for update;
  perform 1 from public.contacts c where c.id = any (v_contacts) order by c.id for update;

  v_full_leads := array(select o.id from public.opportunities o where o.account_id = any (v_full));
  v_phone_ids := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));

  -- On the customers others share: what is shown to be the asker's goes, what is shown to be
  -- another person's stays, and what shows neither goes or stays as the person who handles the
  -- request chose. Nothing is erased while one of them has no choice (point 4).
  v_told_all := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::jsonb)
                   from app.privacy_erasure_items(p_entity, p_request) x);
  v_missing := (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear' and x.value ->> 'choice' is null);
  if v_missing > 0 then
    raise exception 'privacy request %: % records wait for a choice', p_request, v_missing
      using errcode = 'check_violation', constraint = 'privacy_erasure_choices_missing';
  end if;
  -- Of those asked about now: a choice made before a join or its undoing may be about none.
  v_kept_by_choice := array(select (x.value ->> 'record_id')::uuid
                              from pg_catalog.jsonb_array_elements(v_told_all) x
                             where x.value ->> 'choice' = 'keep')
    || app.privacy_ids(v_before, 'kept');
  v_theirs := app.privacy_ids(v_before, 'theirs');
  -- What this erasure goes by, read once no join or choice can change it: the command compares it
  -- with what the last question showed, and takes all of it back when they differ. An order that
  -- closes from here on changes nothing asked: it only keeps, by the law, what was to wait for it.
  v_seen := pg_catalog.jsonb_build_object(
    'version', coalesce(v_told_all #>> '{0,version}', ''),
    'choices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'kind', x.value ->> 'kind', 'recordId', x.value ->> 'record_id',
                         'choice', x.value ->> 'choice')), '[]'::jsonb)
                  from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear'));
  with told as materialized (
    select x.kind, x.record_id from pg_catalog.jsonb_to_recordset(v_told_all) as x(kind text, record_id uuid, choice text, whose text)
     where x.choice = 'erase' or x.whose = 'asker'),
  found as materialized (select * from app.privacy_shared_records(v_person_only, v_contacts, v_before)),
  own as (
    select s.kind, s.record_id from found s
     where (s.whose = 'asker' and not (s.record_id = any (v_kept_by_choice)))
        or (s.whose = 'unclear' and (s.kind, s.record_id) in (select t.kind, t.record_id from told t))
    -- And what was theirs when their records were erased.
    union select 'lead', x.id from public.opportunities x where x.id = any (v_theirs)
    union select 'site', x.id from public.customer_sites x where x.id = any (v_theirs)
    union select 'document', x.id from public.documents x where x.id = any (v_theirs)
    union select 'order', x.id from public.sales_orders x where x.id = any (v_theirs)
    union select 'project', x.id from public.projects x where x.id = any (v_theirs)
    union select 'loan', x.id from public.customer_loans x where x.id = any (v_theirs)
    union select 'warranty_claim', x.id from public.warranty_claims x where x.id = any (v_theirs)
    union select 'serial', x.id from public.serials x where x.id = any (v_theirs))
  select coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'customer'), '{}'::uuid[]) as customers,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'lead'), '{}'::uuid[]) as leads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'site'), '{}'::uuid[]) as sites,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'note'), '{}'::uuid[]) as notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'task'), '{}'::uuid[]) as tasks,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'document'), '{}'::uuid[]) as documents,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'upload'), '{}'::uuid[]) as uploads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'chat'), '{}'::uuid[]) as chats,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'call'), '{}'::uuid[]) as calls,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'enquiry_note'), '{}'::uuid[]) as enquiry_notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'order'), '{}'::uuid[]) as orders,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'project'), '{}'::uuid[]) as projects,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'loan'), '{}'::uuid[]) as loans,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'warranty_claim'), '{}'::uuid[]) as claims,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'serial'), '{}'::uuid[]) as serials,
         -- A claim nothing shows whose it is stays by the law, and is told when it names the asker.
         array(select s.record_id from found s
                where s.kind = 'warranty_claim' and s.whose = 'unclear' and s.names_asker) as may_claims,
         -- What was written as this began: looked at now, so not again.
         array(select s.record_id from found s where s.at > v_now - interval '1 minute') as near
    into v_shared from own o;
  perform 1 from public.opportunities o where o.id = any (v_shared.leads) order by o.id for update;
  v_leads := v_full_leads || v_shared.leads;
  -- What waited for an order and is not done yet. A name that waited goes: from a customer that has
  -- somebody else it is called by them, and one the law came to keep stays.
  if v_again then
    v_waited_names := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'customer'
                               and i.order_id is not null and i.done_at is null);
    v_waited_sites := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'site'
                               and i.order_id is not null and i.done_at is null);
    v_waited_quotes := array(select i.record_id from public.privacy_request_items i
                              where i.request_id = p_request and i.kind = 'quote'
                                and i.order_id is not null and i.done_at is null);
  end if;
  -- What the law keeps is read once no open order can be dispatched, invoiced or paid any more: one
  -- that is just being dispatched is waited for, or its buyer would lose the name for good.
  perform 1 from public.sales_orders so
   where so.id = any (app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  v_law_customers := app.tax_record_customers(v_full || v_person_only);
  v_renamed := v_shared.customers || array(
    select a.id from public.accounts a
     where a.id = any (v_waited_names) and a.name <> '' and not (a.id = any (v_law_customers))
       and exists (select 1 from pg_catalog.unnest(app.privacy_people_on(a.id)) p(id)
                     join public.contacts c on c.id = p.id where c.name <> ''));
  v_own := v_own || array(select a from pg_catalog.unnest(v_waited_names) a
                           where not (a = any (v_renamed || v_law_customers || v_own || v_full)));
  v_renamed_gstins := array(select a.gstin from public.accounts a
                             where a.id = any (v_renamed || v_own) and a.gstin is not null);
  -- The chats of the customers erased whole, those written down above as the asker's or chosen to be
  -- erased, and any the asker's number shows as theirs by now. What was written down stands: a number
  -- entered for somebody else since would make its chat nobody's to tell, after the question was
  -- answered. They are held in id order before
  -- anything on them is erased, so a message or a paper the WhatsApp path adds at the same time waits
  -- (DP1b, review 8), and looked at again until they are the ones held: one that staff tied to
  -- somebody else meanwhile is that person's.
  v_told_chats := array(select (x.value ->> 'record_id')::uuid
                          from pg_catalog.jsonb_array_elements(v_told_all) x
                         where x.value ->> 'kind' = 'chat'
                           and (x.value ->> 'whose' = 'asker' or x.value ->> 'choice' = 'erase'));
  v_held := null;
  loop
    v_threads := array(select x.id from public.whatsapp_threads x
                        where x.account_id = any (v_full) or x.id = any (v_shared.chats)
                           or ((x.id = any (v_told_chats)
                                or (not (x.id = any (v_kept_by_choice))
                                    and ((x.contact_phone_id = any (v_phone_ids)
                                          and not (coalesce(x.account_id = any (v_person_only), false))
                                          and app.privacy_number_of(x.contact_phone_id, x.wa_id, v_contacts))
                                         or x.id in (select u.id from app.privacy_unmatched_chats(v_contacts) u
                                                      where u.whose = 'asker'))))
                               and (x.account_id is null or x.contact_phone_id = any (v_phone_ids)))
                        order by x.id);
    exit when v_threads = v_held;
    v_held := v_threads;
    perform 1 from public.whatsapp_threads x where x.id = any (v_held) order by x.id for update;
  end loop;
  -- What WhatsApp is being handed at this moment would go out after the person was erased: a message
  -- taken to be sent is answered for within two minutes, or never went.
  if exists (select 1 from public.whatsapp_messages m
              where m.thread_id = any (v_threads) and m.direction = 'outbound' and m.status = 'queued'
                and m.send_attempted_at > pg_catalog.clock_timestamp() - interval '2 minutes') then
    raise exception 'privacy request %: a message to the person is on its way', p_request
      using errcode = 'check_violation', constraint = 'privacy_message_on_its_way';
  end if;
  -- One on a number somebody else has too stays, and is told as what may be theirs; so does one that
  -- was written down or has come since, and is not among those that go. One kept by choice is told as
  -- such. Looking again, the number is gone: those told then are told still.
  v_kept_chats := array(select x.id from public.whatsapp_threads x
                         where x.wa_id is not null and not (x.id = any (v_threads || v_kept_by_choice))
                           and (x.id = any (v_told_chats)
                                or (x.contact_phone_id = any (v_phone_ids)
                                    and not (coalesce(x.account_id = any (v_person_only), false)))
                                or x.id in (select u.id from app.privacy_unmatched_chats(v_contacts) u)))
    || app.privacy_ids(v_before, 'keptChats');
  -- The calls of the customers erased whole and to the erased people's numbers, whatever lead they
  -- were on; on a customer others share, by whose the call is.
  v_person_calls := array(select pc.id from public.provider_calls pc
                           join public.opportunities o on o.id = pc.opportunity_id
                          where pc.opportunity_id = any (v_full_leads) or pc.id = any (v_shared.calls)
                             or (pc.contact_phone_id = any (v_phone_ids)
                                 and not (o.account_id = any (v_person_only))
                                 and (app.privacy_number_of(pc.contact_phone_id, null, v_contacts)
                                      or exists (select 1 from pg_catalog.jsonb_array_elements(v_told_all) t
                                                  where t.value ->> 'kind' = 'call' and t.value ->> 'whose' = 'asker'
                                                    and t.value ->> 'record_id' = pc.id::text))));
  -- Held before what was recorded of them is read, after the chats: a transcript being attached, or
  -- a summary being filed, is waited for and goes too, and one that comes later finds them erased.
  perform 1 from public.provider_calls pc where pc.id = any (v_person_calls) order by pc.id for update;
  v_kept_calls := array(select pc.id from public.provider_calls pc
                         join public.opportunities o on o.id = pc.opportunity_id
                        where pc.contact_phone_id = any (v_phone_ids) and not (pc.id = any (v_person_calls))
                          and not (o.account_id = any (v_person_only))
                          and app.privacy_call_holds(pc.id))
    || app.privacy_ids(v_before, 'keptCalls');
  -- One that holds only its time and outcome loses the number alone.
  v_calls := (select pg_catalog.count(*) from pg_catalog.unnest(v_person_calls) c where app.privacy_call_holds(c));
  v_orders := array(select so.id from public.sales_orders so
                     where so.account_id = any (v_full) or so.id = any (v_shared.orders)
                        or so.opportunity_id = any (v_shared.leads));
  v_projects := array(select pj.id from public.projects pj
                       where pj.account_id = any (v_full) or pj.id = any (v_shared.projects)
                          or pj.sales_order_id = any (v_orders));
  -- An order holds its rows still until this is done, so none is confirmed or cancelled meanwhile:
  -- the other people's too, whose customer may bear the asker's name.
  perform 1 from public.sales_orders so
   where so.id = any (v_orders || app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  -- What the law keeps, and whose name with it: only the customer's a record was made for
  -- (app.tax_record_customers()), so a customer that has nothing of its own keeps no name because
  -- another was joined into it, and a joined one keeps its own.
  v_kept_orders := array(select o from pg_catalog.unnest(app.tax_kept_orders(v_full || v_person_only)) o
                          where o = any (v_orders));
  v_kept_accounts := array(select a from pg_catalog.unnest(v_law_customers) a
                            where a = any (v_full || v_own || v_waited_names));
  v_holding := array(
    select so.account_id from public.sales_orders so where so.id = any (v_kept_orders)
    union select x.account_id from public.projects x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.warranty_claims x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.customer_loans x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.serials x where x.account_id = any (v_full || v_own)
    union select so.account_id from public.sales_orders so
           where so.id = any (app.tax_kept_orders(v_own) || app.privacy_open_orders(v_full || v_own)));
  v_kept_quotes := array(select so.quote_id from public.sales_orders so
                          where so.id = any (v_kept_orders) and so.quote_id is not null);
  v_kept_sites := array(
    select so.site_id from public.sales_orders so
     where so.id = any (v_kept_orders) and so.site_id is not null
    union select pj.site_id from public.projects pj
     where pj.id = any (v_projects) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w
     where (w.account_id = any (v_full) or w.id = any (v_shared.claims)) and w.site_id is not null
    -- One that waited, where other work of the customer has come to stand.
    union select so.site_id from public.sales_orders so
     where so.site_id = any (v_waited_sites) and so.id = any (app.tax_kept_orders(v_full || v_person_only))
    union select pj.site_id from public.projects pj where pj.site_id = any (v_waited_sites)
    union select w.site_id from public.warranty_claims w where w.site_id = any (v_waited_sites));
  v_sites := array(select s.id from public.customer_sites s
                    where (s.account_id = any (v_full) or s.id = any (v_shared.sites))
                      and not (s.id = any (v_kept_sites)));

  -- What an order under way stands on waits for it to close (point 3): the name and GSTIN of the
  -- customer it is of and of the one it was made for, the papers filed for that customer, the site,
  -- and the printed and signed quote. Everything else goes now. A name chosen to be erased is the
  -- buyer's of every order of its customer, whoever's the order is, so it waits for them all.
  v_buyer_orders := app.privacy_open_orders(v_full || v_person_only);
  v_open_orders := array(select o from pg_catalog.unnest(v_buyer_orders) o where o = any (v_orders));
  v_wait_accounts := array(
    select distinct x.a
      from public.sales_orders so
      cross join lateral (values (so.account_id),
                                 (app.customer_of_record(so.account_id, 'allOrders', so.id))) x(a)
     where so.id = any (v_buyer_orders) and x.a = any (v_full || v_own || v_renamed)
       and not (x.a = any (v_kept_accounts)));
  v_renamed := array(select a from pg_catalog.unnest(v_renamed) a where not (a = any (v_wait_accounts)));
  v_wait_sites := array(select distinct so.site_id from public.sales_orders so
                         where so.site_id = any (v_sites)
                           and (so.id = any (v_open_orders)
                                -- One that waited waits for the next order at it, whoever's it is.
                                or (so.id = any (v_buyer_orders) and so.site_id = any (v_waited_sites))));
  v_sites := array(select s from pg_catalog.unnest(v_sites) s where not (s = any (v_wait_sites)));
  v_wait_quotes := array(select q.id from public.sales_orders so join public.quotes q on q.id = so.quote_id
                          where so.id = any (v_open_orders) and not (q.id = any (v_kept_quotes))
                            and pg_catalog.num_nonnulls(q.pdf_file_id, q.signed_file_id) > 0);
  v_wait_documents := array(select d.id from public.documents d
                             where d.project_id is null
                               and (d.account_id = any (v_full) or d.id = any (v_shared.documents))
                               and (app.customer_of_record(d.account_id, 'documents', d.id)
                                      = any (v_wait_accounts)
                                    -- The asker's own, for their own order, on a customer that stays.
                                    or (d.id = any (v_shared.documents)
                                        and exists (
                                          select 1 from public.sales_orders so
                                           where so.id = any (v_open_orders)
                                             and app.customer_of_record(d.account_id, 'documents', d.id)
                                                 in (so.account_id,
                                                     app.customer_of_record(so.account_id, 'allOrders', so.id))))));
  -- One row for each, with the order it waits for: the oldest, when there are several.
  insert into public.privacy_request_items (id, entity_id, request_id, kind, record_id, order_id, created_by)
  select pg_catalog.gen_random_uuid(), p_entity, p_request, w.kind, w.record_id, w.order_id, v_actor
    from (select distinct on (x.kind, x.record_id) x.kind, x.record_id, x.order_id
            from (select 'customer' as kind, a as record_id, so.id as order_id, so.created_at
                    from pg_catalog.unnest(v_wait_accounts) a
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and a in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                  union all
                  select 'site', so.site_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_buyer_orders) and so.site_id = any (v_wait_sites)
                  union all
                  select 'quote', so.quote_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_open_orders) and so.quote_id = any (v_wait_quotes)
                  union all
                  select 'document', d.id, so.id, so.created_at
                    from public.documents d
                    cross join lateral (values (app.customer_of_record(d.account_id, 'documents', d.id))) c(id)
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and c.id in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                     and (c.id = any (v_wait_accounts) or so.id = any (v_open_orders))
                   where d.id = any (v_wait_documents)) x
           order by x.kind, x.record_id, x.created_at, x.order_id) w
  on conflict on constraint privacy_request_items_record_unique
  do update set order_id = excluded.order_id, done_at = null, updated_by = v_actor;
  -- What waited and waits no more is settled now. While nothing is, there is nothing to do yet.
  if v_again then
    update public.privacy_request_items i set done_at = v_now, updated_by = v_actor
     where i.request_id = p_request and i.order_id is not null and i.done_at is null
       and not (i.record_id = any (case i.kind when 'customer' then v_wait_accounts
                                               when 'site' then v_wait_sites
                                               when 'quote' then v_wait_quotes else v_wait_documents end));
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'privacy request %: its orders are still under way', p_request
        using errcode = 'check_violation', constraint = 'privacy_orders_under_way';
    end if;
  end if;

  -- DP1b: each module's records of the person, in a fixed order (docs/runs/phase7/
  -- dp1b-privacy-coverage.md, point 6): what each erased by kind, what it keeps with why, the
  -- files it erased and the ids whose audit rows are blanked.
  -- A paper filed for a customer whose name the law keeps stays with it, as one of the asker's
  -- customers erased whole does, and is told.
  v_kept_documents := array(select d.id from public.documents d
                             where d.id = any (v_shared.documents)
                               and app.customer_of_record(d.account_id, 'documents', d.id) = any (v_kept_accounts));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_projects(
      p_entity, v_full, v_kept_accounts || v_wait_accounts, v_leads, v_threads, v_orders,
      array(select d from pg_catalog.unnest(v_shared.documents) d
             where not (d = any (v_kept_documents || v_wait_documents))),
      v_kept_documents, v_shared.uploads,
      array(select x from pg_catalog.unnest(v_projects) x
             where not exists (select 1 from public.projects pj where pj.id = x and pj.account_id = any (v_full))),
      v_wait_documents));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_logistics(p_entity, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_finance(p_entity, v_full || v_own, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_people(p_entity, p_request, null, v_full || v_own, v_kept_accounts, v_leads, v_contacts,
                             v_threads));
  v_part_files := array(select (f.value #>> '{}')::uuid
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'files') f);
  v_part_audit := array(select a.value #>> '{}'
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'audit') a);

  -- The files erased with the person: the copies of quotes the law does not keep (they print the
  -- name and address), the WhatsApp files the person sent, and the recordings and transcripts of
  -- the calls to their numbers or on the erased leads, in whichever company holds them. Marked
  -- deleted here with their bytes due (`bytes_pending`); the worker deletes the bytes in each
  -- file's own company, and the hourly files sweep takes any the store refused.
  v_files := array(
    select q.pdf_file_id from public.quotes q
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.pdf_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select q.signed_file_id from public.quotes q
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.signed_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select m.file_id from public.whatsapp_messages m
     where m.thread_id = any (v_threads) and m.direction = 'inbound' and m.file_id is not null
    union select pc.recording_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.recording_file_id is not null
    union select pc.transcript_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.transcript_file_id is not null);
  -- A file's name can hold the person's, so it goes with the file, for one deleted before too.
  -- One whose bytes went before keeps the last digits the checks found, which only the files' job may
  -- change: its bytes are due once more, and the sweep takes the digits with what is left of them.
  update public.files f
     set name = 'Erased file',
         bytes_pending = f.bytes_pending
           or (f.deleted_at is not null and coalesce(f.scan_result ? 'lastFour', false)),
         updated_by = v_actor
   where (f.id = any (v_files) or f.id = any (v_part_files)
          or (f.purpose = 'customer_document' and f.account_id = any (v_full) and f.deleted_at is not null))
     and (f.name <> 'Erased file'
          or (f.deleted_at is not null and not f.bytes_pending
              and coalesce(f.scan_result ? 'lastFour', false)));
  v_files := array(select f.id from public.files f
                    where (f.id = any (v_files) or f.id = any (v_part_files))
                      and f.deleted_at is null order by f.id);
  update public.files f
     set deleted_at = v_now, bytes_pending = true, updated_by = v_actor
   where f.id = any (v_files);
  v_counts := v_counts || pg_catalog.jsonb_build_object('files', pg_catalog.cardinality(v_files));

  -- For one person of a customer with others: the audit rows about that customer and its leads
  -- that hold the person's name or number, or the GSTIN erased with them (finding 3), where the
  -- name or number is theirs alone, those that hold the customer's name that goes, and those that
  -- wrote a note erased here: by its moment (the note and its row are written in one step) and its
  -- words, where what the trail holds hidden, such as a telephone number, stands for anything. So a
  -- note that is kept keeps its row, though it says the same.
  select * into v_told from app.privacy_telling(v_person_only, v_contacts);
  v_told.asker_names := v_told.asker_names || array(
    select k from public.accounts a, app.person_name_key(a.name) k
     where a.id = any (v_renamed) and pg_catalog.length(k) >= 3
       and k not in (select app.person_name_key(c.name) from public.account_contacts ac
                       join public.contacts c on c.id = ac.contact_id
                      where ac.account_id = any (v_person_only) and not (c.id = any (v_contacts)))
       -- Of one that waited, whose person is off it by now, its own people say so too.
       and k not in (select app.person_name_key(c.name) from public.contacts c
                      where c.id = any (app.privacy_people_on(a.id))
                        and not (c.id = any (v_contacts))));
  if pg_catalog.cardinality(v_person_only) > 0 then
    v_audit_rows := array(
      select x.id from app.privacy_customer_audit(v_person_only, null) x
       where (app.privacy_words_name(
                pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text, x.after_json::text),
                v_told.asker_names, v_told.asker_numbers, v_told.other_names)
              or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                          where pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text,
                                                     x.after_json::text) ilike '%' || g || '%')
              or exists (select 1 from public.activities n
                          where n.id = any (v_shared.notes)
                            and case when x.command = 'crm.note.add'
                                  then x.created_at = n.created_at
                                   and n.body like pg_catalog.regexp_replace(pg_catalog.regexp_replace(
                                         x.input_json ->> 'body', '([\\%_])', '\\\1', 'g'), '[*]+', '%', 'g')
                                  else n.body = x.input_json ->> 'body' end)));
  end if;

  -- Name every subject for the append-only triggers' one exception, as the retention job does. A
  -- customer others share, and their enquiries, are never named: naming one drops the traces and
  -- the voice commands about it, and opens its every row.
  v_subjects := v_leads || v_full || v_own || v_contacts || v_threads
    || v_shared.sites || v_shared.notes || v_shared.tasks || v_shared.enquiry_notes || v_audit_rows
    || array(select x.id from public.customer_sites x where x.account_id = any (v_full))
    || array(select x.id from public.account_entities x where x.account_id = any (v_full))
    || array(select x.id from public.tasks x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.calls x where x.opportunity_id = any (v_leads))
    || v_person_calls
    || array(select x.call_id from public.provider_calls x
              where x.id = any (v_person_calls) and x.call_id is not null)
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full))
    || array(select a::uuid from pg_catalog.unnest(v_part_audit) a);
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  delete from public.activities x
   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('notes', v_n);

  -- What the Co-pilot wrote goes with its call, or with its enquiry when it names no call.
  delete from public.copilot_notes x
   where x.provider_call_id = any (v_person_calls) or x.opportunity_id = any (v_full_leads)
      or (x.opportunity_id = any (v_leads) and x.provider_call_id is null);

  -- What the assistants proposed about their leads, in their chats and from their calls, and every
  -- word of the chats, by the one list the clean-up goes by too.
  v_counts := v_counts || app.erase_assistant_words(v_leads, v_threads, v_person_calls);

  update public.inbox_items x
     set note = null, updated_by = v_actor
   where (x.subject_id = any (v_full_leads) or x.subject_id = any (v_full)
          or x.id = any (v_shared.enquiry_notes))
     and x.note is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('enquiry_notes', v_n);

  update public.tasks x
     set title = null, updated_by = v_actor
   where (x.opportunity_id = any (v_full_leads) or x.account_id = any (v_full)
          or x.id = any (v_shared.tasks))
     and x.title is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('tasks', v_n, 'calls', v_calls);

  -- The qualification answers (the electricity consumer number and the bill) and the sizings'
  -- inputs of the erased leads (finding 5).
  update public.lead_qualifications q
     set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
   where q.opportunity_id = any (v_leads)
     and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('qualifications', v_n);
  update public.sizings z set inputs_json = '{}'::jsonb
   where z.opportunity_id = any (v_leads) and z.inputs_json <> '{}'::jsonb;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sizings', v_n);

  -- A chat that stays because the number is another person's too is theirs from here on. A call's
  -- number is only ever cleared: app.privacy_shared_records() goes by the choice that kept it.
  update public.whatsapp_threads x
     set contact_phone_id = o.id, updated_by = v_actor
    from (select distinct on (th.id) th.id as thread_id, p.id
            from public.whatsapp_threads th
            join public.contact_phones mine on mine.id = th.contact_phone_id
            join public.contact_phones p on p.e164 = mine.e164 and not (p.contact_id = any (v_contacts))
            join public.account_contacts ac on ac.contact_id = p.contact_id
             and (ac.account_id = any (v_person_only) or ac.account_id = th.account_id)
           where th.contact_phone_id = any (v_phone_ids) and not (th.id = any (v_threads))
           order by th.id, p.created_at, p.id) o
   where x.id = o.thread_id;
  delete from public.contact_phones x where x.id = any (v_phone_ids);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('phones', v_n);

  update public.provider_calls x
     set provider_call_sid = null
   where x.id = any (v_person_calls) and x.provider_call_sid is not null;

  update public.whatsapp_threads x
     set stopped_digest = app.stopped_number_kept(x.wa_id, x.opted_out_at), wa_id = null,
             needs_reply = false, updated_by = v_actor
   where x.id = any (v_threads) and x.wa_id is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('chats', v_n);

  update public.contacts x
     set name = '', email = null,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   -- One erased before is not counted again.
   where x.id = any (v_contacts) and (x.name <> '' or x.email is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('people', v_n);
  -- The person leaves the customers that keep other people, and a lead's people with another
  -- customer are kept and leave the erased one.
  delete from public.account_contacts ac
   where (ac.contact_id = any (v_contacts) and ac.account_id = any (v_person_only))
      or (ac.contact_id = any (v_unlink) and ac.account_id = any (v_full));

  update public.customer_sites x
     set address = null, village = null, pin = null, lat = null, lng = null,
         technical_json = '{}'::jsonb,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_sites)
     and (x.archived_at is null or x.address is not null or x.village is not null or x.pin is not null
          or x.lat is not null or x.technical_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sites', v_n);

  v_n := app.privacy_name_by_who_stays(v_renamed, v_person_only);
  if v_n <> pg_catalog.cardinality(v_renamed) then
    raise exception 'privacy request %: a customer chosen to lose its name has no one to be called by', p_request
      using errcode = 'data_exception';
  end if;
  -- A customer that loses its name but still holds a kept record of one joined into it is archived,
  -- not marked anonymised: an order under way there goes on, and app.refuse_anonymised_customer()
  -- would refuse its next step.
  v_n := (select pg_catalog.count(*) from public.accounts x
           where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
             and x.name <> '');
  update public.accounts x
     set name = '', gstin = null,
         anonymised_at = case when x.id = any (v_holding) then x.anonymised_at
                              else coalesce(x.anonymised_at, v_now) end,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
     and (x.name <> '' or x.gstin is not null or x.anonymised_at is null);
  -- Every customer the erasure reached, the kept ones and the ones the person left too: no merge
  -- or undoing touches one again (docs/07-security.md §5).
  update public.accounts x
     set erasure_reached_at = v_now, updated_by = v_actor
   where x.id = any (v_full || v_person_only) and x.erasure_reached_at is null;
  -- One that only loses the name the asker had given it stays, and is told apart.
  v_counts := v_counts || pg_catalog.jsonb_build_object(
    'customers', v_n, 'customer_names', pg_catalog.cardinality(v_renamed));

  update public.opportunities x
     set campaign_json = '{}'::jsonb, anonymised_at = coalesce(x.anonymised_at, v_now),
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_leads) and (x.anonymised_at is null or x.campaign_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('leads', v_n);

  -- The import rows that made the leads or the customers erased; for one person of a customer
  -- with others, that customer's rows that hold their name or number (finding 3).
  with made as (
    update public.import_rows ir
       set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
           updated_by = v_actor
     where (ir.created_type = 'opportunity' and ir.created_id = any (v_leads))
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full || v_own))
        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_person_only))
             or (ir.created_type = 'opportunity'
                 and ir.created_id in (select o.id from public.opportunities o
                                         where o.account_id = any (v_person_only))))
            and (app.privacy_words_name(ir.raw_json::text, v_told.asker_names, v_told.asker_numbers,
                                        v_told.other_names)
                 or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                             where ir.raw_json::text ilike '%' || g || '%')))
    returning ir.job_id, ir.row_no
  )
  update public.import_rows s
     set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
         updated_by = v_actor
    from made
   where s.job_id = made.job_id
     and s.state = 'skipped'
     and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

  -- The audit rows about any of the subjects keep who did what and when, without the personal
  -- details (the owner's decision of 13-10-2026, as the retention job); for one person of a
  -- customer with others, the rows about that customer and its leads that hold the person's name
  -- or number (finding 3).
  update public.audit_logs l
     set input_json = app.audit_blank(l.input_json),
         before_json = app.audit_blank(l.before_json),
         after_json = app.audit_blank(l.after_json)
   where (l.id, l.created_at) in (
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                'contact', 'site', 'account_entity', 'task',
                                                'call', 'sizing', 'consent', 'inbox_item'])
              and x.aggregate_id
                  = any (array(select s::text from pg_catalog.unnest(
                                 v_leads || v_full || v_own || v_contacts || v_shared.sites || v_shared.tasks
                                 || v_shared.enquiry_notes || v_shared.calls) s))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                'document', 'document_request', 'document_intake',
                                                'visit_offer', 'subsidy_application',
                                                'subsidy_gate', 'discom_pack'])
              and x.aggregate_id = any (v_part_audit)
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'accountId'
              and x.input_json ->> 'accountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'opportunityId'
              and x.input_json ->> 'opportunityId'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'existingAccountId'
              and x.input_json ->> 'existingAccountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'proposal'
              and x.input_json #>> '{proposal,input,opportunityId}'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x where x.id = any (v_audit_rows));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- Notices to staff about what was erased on a customer others share.
  delete from public.notifications x
   where x.subject_id = any (v_shared.tasks || v_shared.enquiry_notes);

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    -- A customer with other people stays theirs, and so does one joined into it that had them.
    (select pg_catalog.jsonb_build_object('record', 'shared_customer', 'count', pg_catalog.count(*), 'reason', 'other_people')
       from public.accounts a
      where a.id = any (v_person_only) and not (a.id = any (v_own))
        -- One an earlier request blanked is nobody's now, and was told then (N3).
        and a.name <> '' having pg_catalog.count(*) > 0),
    -- The asker's name on a customer that stays, which its invoices name.
    (select pg_catalog.jsonb_build_object('record', 'customer', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.accounts a
      where a.id = any (app.tax_record_customers(v_person_only)) and not (a.id = any (v_own))
        and not (a.id = any (v_waited_names))
        and app.privacy_words_name(a.name, v_told.asker_names || v_told.asker_parts, '{}', v_told.other_names)
     having pg_catalog.count(*) > 0),
    case when pg_catalog.cardinality(v_kept_sites) > 0 then pg_catalog.jsonb_build_object(
      'record', 'sites', 'count', pg_catalog.cardinality(v_kept_sites), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_orders) > 0 then pg_catalog.jsonb_build_object(
      'record', 'orders', 'count', pg_catalog.cardinality(v_kept_orders), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_quotes) > 0 then pg_catalog.jsonb_build_object(
      'record', 'quotes', 'count', pg_catalog.cardinality(v_kept_quotes), 'reason', 'tax_records') end,
    (select pg_catalog.jsonb_build_object('record', 'proformas', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.proformas pf where pf.sales_order_id = any (v_orders) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'payments', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.payment_milestones pm
      where pm.sales_order_id = any (v_orders) and pm.paid_amount > 0 having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'loans', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.customer_loans cl
      where cl.account_id = any (v_full) or cl.id = any (v_shared.loans) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'projects', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.projects pj where pj.id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'warranty_claims', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.warranty_claims w
      where w.account_id = any (v_full) or w.id = any (v_shared.claims) having pg_catalog.count(*) > 0),
    case when pg_catalog.cardinality(v_shared.may_claims) > 0 then pg_catalog.jsonb_build_object(
      'record', 'warranty_claims', 'count', pg_catalog.cardinality(v_shared.may_claims),
      'reason', 'may_be_others') end,
    (select pg_catalog.jsonb_build_object('record', 'serials', 'count', pg_catalog.count(*), 'reason', 'stock_ledger')
       from public.serials s
      where s.account_id = any (v_full) or s.id = any (v_shared.serials) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'consents', 'count', pg_catalog.count(*), 'reason', 'consent_proof')
       from public.consents k where k.contact_id = any (v_contacts) having pg_catalog.count(*) > 0),
    -- On another customer, by a number the asker and somebody else both have.
    case when pg_catalog.cardinality(v_kept_chats) > 0 then pg_catalog.jsonb_build_object(
      'record', 'chats', 'count', pg_catalog.cardinality(v_kept_chats), 'reason', 'may_be_others') end,
    case when pg_catalog.cardinality(v_kept_calls) > 0 then pg_catalog.jsonb_build_object(
      'record', 'calls', 'count', pg_catalog.cardinality(v_kept_calls), 'reason', 'may_be_others') end
  ], null))::jsonb
    || (select coalesce(pg_catalog.jsonb_agg(k.value order by p.n, k.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) with ordinality p(value, n),
               pg_catalog.jsonb_array_elements(p.value -> 'kept') with ordinality k(value, n))
    -- What nothing showed to be the asker's, and the person who handled the request chose to keep.
    || (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'record', k.record, 'count', k.n, 'reason', 'may_be_others') order by k.at), '[]'::jsonb)
          from (select case i.kind when 'customer' then 'customer' when 'lead' then 'leads'
                                   when 'site' then 'sites' when 'note' then 'notes'
                                   when 'task' then 'tasks' when 'document' then 'documents'
                                   when 'upload' then 'uploads' when 'chat' then 'chats'
                                   when 'call' then 'calls' else 'enquiry_notes' end as record,
                       pg_catalog.array_position(app.privacy_asked_kinds(), i.kind) as at,
                       pg_catalog.count(*) as n
                  from public.privacy_request_items i
                 where i.request_id = p_request and i.choice = 'keep'
                   and i.record_id = any (v_kept_by_choice)
                 group by i.kind) k)
    || pg_catalog.jsonb_build_array(
         pg_catalog.jsonb_build_object('record', 'audit_trail', 'count', 1, 'reason', 'audit_trail'));
  v_counts := v_counts
    || (select coalesce(pg_catalog.jsonb_object_agg(e.key, e.value), '{}'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) p,
               pg_catalog.jsonb_each(p.value -> 'erased') e);

  -- One line for each record and reason. Looking again counts everything anew, but what only the
  -- erasure itself could still see: that is told as it was then, and what went is added up.
  v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
               from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                            pg_catalog.sum((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                       from pg_catalog.jsonb_array_elements(v_kept) with ordinality k(value, at)
                      group by 1, 2) l);
  if v_again then
    v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
                 from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                              pg_catalog.max((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                         from pg_catalog.jsonb_array_elements(r.erasure_json -> 'kept' || v_kept)
                                with ordinality k(value, at)
                        group by 1, 2) l);
    v_counts := (select pg_catalog.jsonb_object_agg(n.key, n.n)
                   from (select e.key, pg_catalog.sum((e.value #>> '{}')::integer) as n
                           from (select * from pg_catalog.jsonb_each(r.erasure_json -> 'erased')
                                 union all select * from pg_catalog.jsonb_each(v_counts)) e
                          group by e.key) n);
  end if;
  v_waiting := app.privacy_waiting(p_request);
  v_result := pg_catalog.jsonb_build_object('erased', v_counts, 'kept', v_kept, 'waiting', v_waiting,
    'seen', v_seen, 'files', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', f.id, 'entityId', f.entity_id) order by f.entity_id, f.id),
                              '[]'::jsonb)
                from public.files f where f.id = any (v_files)));
  -- While something waits, whom and what this reached is written down by id: the person is off their
  -- customers from here on, and what is written about them until the order closes is looked for then.
  v_near := v_shared.near;
  update public.privacy_requests
     set erased_at = coalesce(erased_at, v_now), updated_by = v_actor, ready_at = null,
         erasure_json = v_result - array['files', 'seen']
           || case when pg_catalog.jsonb_array_length(v_waiting) = 0 then '{}'::jsonb
              else pg_catalog.jsonb_build_object('reach', pg_catalog.jsonb_build_object(
                'at', v_now - interval '1 minute', 'full', v_full, 'shared', v_person_only,
                'own', v_reach.own_accounts, 'people', v_contacts, 'kept', v_kept_by_choice, 'near', v_near,
                'keptChats', v_kept_chats, 'keptCalls', v_kept_calls,
                -- How the customers and the sites that stay were left, by which one that is written
                -- over is told: not what goes, or waits to go, without being asked about.
                'request', p_request, 'left', (
                  select pg_catalog.jsonb_object_agg(x.id, app.privacy_item_said(p_request, x.kind, x.id))
                    from (select 'customer' as kind, a as id from pg_catalog.unnest(v_person_only) a
                           where not (a = any (v_wait_accounts || v_own))
                          union all
                          select 'site', s.id from public.customer_sites s
                           where s.account_id = any (v_person_only)
                             and not (s.id = any (v_sites || v_wait_sites || v_kept_sites || v_shared.sites))) x),
                'theirs', v_leads || v_orders || v_projects || v_sites || v_wait_sites || v_kept_sites
                  || v_shared.sites || v_shared.documents || v_wait_documents || v_shared.loans
                  || v_shared.claims || v_shared.serials)) end
   where id = p_request;
  -- What a record said is needed only until it is erased or kept.
  update public.privacy_request_items i set said = null
   where i.said is not null
     and (i.request_id = p_request
          or i.record_id in (select (x.value ->> 'record_id')::uuid from pg_catalog.jsonb_array_elements(v_told_all) x));
  return v_result;
end
$$;
--> statement-breakpoint

-- 11. And the clean-up, the same.
create or replace function app.anonymise_stale_leads(p_entity smallint, p_months integer,
                                                     p_leads uuid[], p_kept uuid[])
  returns jsonb
  language plpgsql volatile security definer set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_cutoff timestamptz;
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_account uuid;
  -- The customer and every one joined into it, and all their leads; v_leads are those not yet
  -- anonymised, which this call marks, counts and answers.
  v_ids uuid[];
  v_all_leads uuid[];
  v_leads uuid[];
  v_contacts uuid[];
  v_threads uuid[];
  v_paper_ids text[];
  v_chats uuid[];
  v_files uuid[];
  v_emptied uuid[];
  v_subjects uuid[];
  v_held bigint;
  v_audit record;
  v_done uuid[] := '{}';
  -- The joined customers whose details went, for a record of each.
  v_joined uuid[];
  v_joined_done uuid[] := '{}';
  v_kept integer := 0;
  v_failed integer := 0;
  v_state text;
  v_constraint text;
  v_error text;
begin
  if v_actor is null or not app.has_perm('crm.retention.run:entity') then
    raise exception 'crm.retention.run is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_months is null or p_months < 12 or p_months > 120 then
    raise exception 'the retention period must be between 12 and 120 months'
      using errcode = '22023';
  end if;
  v_cutoff := pg_catalog.now() - pg_catalog.make_interval(months => p_months);

  -- The leads found kept, each with its reason: the window passes them by until the customer stops
  -- being a dealer, or a join or its undoing changes who is judged together (step 8).
  update public.opportunities o
     set retention_kept_at = pg_catalog.now(), retention_kept_reason = k.reason
    from (select x.id, app.lead_kept_reason(x.id) as reason
            from public.opportunities x
           where x.entity_id = p_entity
             and x.id = any (coalesce(p_kept, '{}'::uuid[]))
             and x.retention_kept_at is null
             and x.anonymised_at is null
             and x.state <> 'won') k
   where o.id = k.id and k.reason is not null;
  get diagnostics v_kept = row_count;

  for v_account in
    select distinct o.account_id
      from public.opportunities o
     where o.entity_id = p_entity and o.id = any (coalesce(p_leads, '{}'::uuid[]))
     order by 1
  loop
    begin
      -- Hold the customers, then every lead of theirs in every company; a quote, an order, a lead, a
      -- join, an undoing or any other write being made for one of them holds a lock on it, and they
      -- all wait for the next night.
      v_ids := app.retention_customers(v_account);
      select pg_catalog.count(*) into v_held
        from (select a.id from public.accounts a
               where a.id = any (v_ids) order by a.id
                 for update skip locked) a;
      continue when v_held <> pg_catalog.cardinality(v_ids);
      -- A join or an undoing that ended before they were held changed who goes together.
      continue when app.retention_customers(v_account) is distinct from v_ids;
      select coalesce(pg_catalog.array_agg(l.id), '{}'), pg_catalog.count(*),
             coalesce(pg_catalog.array_agg(l.id) filter (where l.anonymised_at is null), '{}')
        into v_all_leads, v_held, v_leads
        from (select o.id, o.anonymised_at
                from public.opportunities o
               where o.account_id = any (v_ids)
               order by o.id
                 for update skip locked) l;
      continue when pg_catalog.cardinality(v_leads) = 0
        or v_held <> (select pg_catalog.count(*) from public.opportunities o
                       where o.account_id = any (v_ids));
      -- Hold their people; one may be on two of the customers.
      select coalesce(pg_catalog.array_agg(c.id), '{}'), pg_catalog.count(*)
        into v_contacts, v_held
        from (select c.id
                from public.contacts c
               where c.id in (select ac.contact_id from public.account_contacts ac
                               where ac.account_id = any (v_ids))
               order by c.id
                 for update skip locked) c;
      continue when v_held <> (select pg_catalog.count(distinct ac.contact_id)
                                 from public.account_contacts ac
                                where ac.account_id = any (v_ids));
      -- And their numbers: a call being recorded, or a number being changed, keeps them for tonight.
      select pg_catalog.count(*) into v_held
        from (select p.id from public.contact_phones p
               where p.contact_id = any (v_contacts) order by p.id
                 for update skip locked) p;
      continue when v_held <> (select pg_catalog.count(*) from public.contact_phones p
                                where p.contact_id = any (v_contacts));
      -- Hold the WhatsApp chats that count as theirs, in every company: a message arriving now
      -- keeps them for tonight. Only those tied to them are emptied below.
      v_chats := app.retention_chats(v_ids);
      select coalesce(pg_catalog.array_agg(t.id) filter (where t.account_id = any (v_ids)), '{}'),
             pg_catalog.count(*)
        into v_threads, v_held
        from (select x.id, x.account_id
                from public.whatsapp_threads x
               where x.id = any (v_chats)
               order by x.id
                 for update skip locked) t;
      continue when v_held <> pg_catalog.cardinality(v_chats)
        or app.retention_chats(v_ids) is distinct from v_chats;
      -- And their papers: one being taken off now holds its own row alone.
      select pg_catalog.count(*) into v_held
        from (select d.id from public.documents d
               where d.account_id = any (v_ids) order by d.id
                 for update skip locked) d;
      continue when v_held <> (select pg_catalog.count(*) from public.documents d
                                where d.account_id = any (v_ids));
      -- Every lead is checked again, with all it asks about its customers, now that all are held.
      continue when exists (select 1 from pg_catalog.unnest(v_leads) l(id)
                             where not app.lead_is_stale(l.id, v_cutoff));

      -- Their papers (step 10), and the files the person sent on WhatsApp.
      select p.files, p.audit into v_files, v_paper_ids
        from app.retention_papers(v_ids, v_threads) p;
      if app.retention_takes_chat_files() then
        v_files := v_files || array(select m.file_id from public.whatsapp_messages m
                                     where m.thread_id = any (v_threads) and m.direction = 'inbound'
                                       and m.file_id is not null);
      else
        v_files := array(select f from pg_catalog.unnest(v_files) f
                          where not exists (select 1 from public.whatsapp_messages m
                                             where m.thread_id = any (v_threads) and m.file_id = f));
      end if;
      -- A file's name can hold the person's, so it goes at once, for a paper deleted before too. The
      -- last digits the checks kept leave with the bytes (step 12), which are due from now and which
      -- the hourly sweep removes from the store; a file whose bytes went before, a paper somebody
      -- deleted or a photo of a chat the media job took, has none left to wait for. One list for both.
      v_emptied := v_files || array(select f.id from public.files f
                                     where f.purpose = 'customer_document'
                                       and f.account_id = any (v_ids) and f.deleted_at is not null);
      update public.files f
         set name = 'Erased file', updated_by = v_actor
       where f.id = any (v_emptied) and f.name <> 'Erased file';
      update public.files f
         set scan_result = f.scan_result - 'lastFour', updated_by = v_actor
       where f.id = any (v_emptied)
         and f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
      update public.files f
         set deleted_at = pg_catalog.now(), bytes_pending = true, updated_by = v_actor
       where f.id = any (v_files) and f.deleted_at is null;

      -- Name every subject for the append-only triggers' one exception.
      v_subjects := v_all_leads || v_ids || v_contacts || v_threads
        || array(select x.id from public.customer_sites x where x.account_id = any (v_ids))
        || array(select x.id from public.account_entities x where x.account_id = any (v_ids))
        || array(select x.id from public.tasks x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.provider_calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.sizings x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.consents x where x.contact_id = any (v_contacts))
        || array(select x.id from public.inbox_items x
                  where x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
        || array(select a::uuid from pg_catalog.unnest(v_paper_ids) a);
      insert into app.lead_anonymise_scope (tx, subject_id)
      select v_tx, s from pg_catalog.unnest(v_subjects) s;

      -- The customers' notes.
      delete from public.activities x where x.account_id = any (v_ids) and x.type = 'note';

      -- A2: the Caller Co-pilot's briefs and call summaries on the leads (the guard's one
      -- exception).
      delete from public.copilot_notes x where x.opportunity_id = any (v_all_leads);

      -- What the assistants proposed about the leads and in the chats, and every word of the chats,
      -- by the one list an erasure goes by too.
      perform app.erase_assistant_words(v_all_leads, v_threads,
        array(select x.id from public.provider_calls x where x.opportunity_id = any (v_all_leads)));

      -- The notes of Agent Inbox items about the leads or the customers.
      update public.inbox_items x
         set note = null, updated_by = v_actor
       where (x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
         and x.note is not null;

      update public.tasks x
         set title = null, updated_by = v_actor
       where x.opportunity_id = any (v_all_leads) and x.title is not null;

      -- The electricity consumer number and the bill, and what was typed into the sizings.
      update public.lead_qualifications q
         set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
       where q.opportunity_id = any (v_all_leads)
         and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
      update public.sizings z
         set inputs_json = '{}'::jsonb
       where z.opportunity_id = any (v_all_leads) and z.inputs_json <> '{}'::jsonb;

      -- T3: the provider calls on the leads or naming one of their numbers keep no provider id, by
      -- which the provider could find the numbers, and no phone (the delete below clears it); the
      -- leads' recordings are due for removal at once (app.call_recordings_due() names the
      -- recordings of an anonymised lead).
      update public.provider_calls x
         set provider_call_sid = null
       where (x.opportunity_id = any (v_all_leads)
              or x.contact_phone_id = any (array(select p.id from public.contact_phones p
                                                  where p.contact_id = any (v_contacts))))
         and x.provider_call_sid is not null;

      delete from public.contact_phones x where x.contact_id = any (v_contacts);

      -- The customers' WhatsApp chats lose the number and wait for no one. A message from the number
      -- later opens a new chat.
      update public.whatsapp_threads x
         set stopped_digest = app.stopped_number_kept(x.wa_id, x.opted_out_at), wa_id = null,
             needs_reply = false, updated_by = v_actor
       where x.id = any (v_threads) and (x.wa_id is not null or x.needs_reply);

      update public.contacts x
         set name = '', email = null,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_contacts)
         and (x.name <> '' or x.email is not null or x.archived_at is null);

      update public.customer_sites x
         set address = null, village = null, pin = null, lat = null, lng = null,
             technical_json = '{}'::jsonb,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.account_id = any (v_ids)
         and (pg_catalog.num_nonnulls(x.address, x.village, x.pin, x.lat, x.lng) > 0
              or x.technical_json <> '{}'::jsonb or x.archived_at is null);

      v_joined := array(select x.id from public.accounts x
                         where x.id = any (v_ids) and x.id <> v_account and x.anonymised_at is null
                         order by x.id);
      update public.accounts x
         set name = '', gstin = null, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_ids) and x.anonymised_at is null;

      update public.opportunities x
         set campaign_json = '{}'::jsonb, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_leads);

      -- The import rows that made the leads or the customers (on `import_rows_created_idx`), then
      -- the later rows of the same files skipped as repeats of them (on
      -- `import_rows_skipped_repeat_idx`): what the file said is removed; the row's state, what it
      -- made and why it was refused stay, so the job's reconciliation still adds up.
      with made as (
        select r.job_id, r.row_no from public.import_rows r
         where (r.created_type = 'opportunity' and r.created_id = any (v_all_leads))
            or (r.created_type in ('account', 'account_link') and r.created_id = any (v_ids))
      ), cleared as (
        update public.import_rows r
           set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
               updated_by = v_actor
          from made
         where r.job_id = made.job_id and r.row_no = made.row_no
           and (r.raw_json <> '{}'::jsonb or r.normalised_json is not null or r.dedupe_json is not null)
      )
      update public.import_rows s
         set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
             updated_by = v_actor
        from made
       where s.job_id = made.job_id
         and s.state = 'skipped'
         and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

      -- The audit rows about any of the subjects: by their record, or by the customer or lead
      -- their input names (a note, a task, a lead made or refused for the known customer, an
      -- agent's run about a lead), each found on its own index; and those about the papers. One an
      -- erasure blanked before is left as it is.
      -- Row by row, by its key: joined as sets, the planner reads the whole of audit_logs for a few.
      -- What each becomes is worked out once.
      for v_audit in
        select b.*
          from (
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                 'contact', 'site', 'account_entity', 'task',
                                                 'call', 'sizing', 'consent', 'inbox_item'])
               and x.aggregate_id = any (array(select s::text from pg_catalog.unnest(v_subjects) s))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                 'document', 'document_request', 'document_intake',
                                                 'visit_offer', 'subsidy_application',
                                                 'subsidy_gate', 'discom_pack'])
               and x.aggregate_id = any (v_paper_ids)
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'accountId'
               and x.input_json ->> 'accountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'opportunityId'
               and x.input_json ->> 'opportunityId'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'existingAccountId'
               and x.input_json ->> 'existingAccountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'proposal'
               and x.input_json #>> '{proposal,input,opportunityId}'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))) found
         cross join lateral (
            select l.id, l.created_at, l.input_json, l.before_json, l.after_json,
                   app.audit_blank(l.input_json) as input_blank,
                   app.audit_blank(l.before_json) as before_blank,
                   app.audit_blank(l.after_json) as after_blank
              from public.audit_logs l
             where l.id = found.id and l.created_at = found.created_at
            offset 0) b
         where b.input_json is distinct from b.input_blank
            or b.before_json is distinct from b.before_blank
            or b.after_json is distinct from b.after_blank
      loop
        update public.audit_logs l
           set input_json = v_audit.input_blank, before_json = v_audit.before_blank,
               after_json = v_audit.after_blank
         where l.id = v_audit.id and l.created_at = v_audit.created_at;
      end loop;

      delete from app.lead_anonymise_scope s where s.tx = v_tx;
      v_done := v_done || v_leads;
      v_joined_done := v_joined_done || v_joined;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      v_error := 'failed with code ' || v_state
                   || case when coalesce(v_constraint, '') = '' then ''
                           else ' on ' || v_constraint end;
    end;
  end loop;

  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error)
  values (v_run, 'leads-anonymise', v_started, pg_catalog.clock_timestamp(),
          pg_catalog.cardinality(v_done),
          case when v_failed = 0 then null
               else v_error || ' for ' || v_failed::text
                    || case when v_failed = 1 then ' customer' else ' customers' end end);
  return pg_catalog.jsonb_build_object(
    'leads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', o.id, 'entityId', o.entity_id) order by o.id)
                         from public.opportunities o where o.id = any (v_done)), '[]'::jsonb),
    'joined', pg_catalog.to_jsonb(v_joined_done),
    'kept', v_kept,
    'failed', v_failed,
    'error', case when v_failed = 0 then null else v_error end);
end
$$;
--> statement-breakpoint

-- 12. The person's copy holds the chats with no customer that an erasure of them would take, by the same
--     app.privacy_unmatched_chats(): one on a number that is theirs alone is in it. One that somebody
--     else may have written in is named to whoever handles the case, and is in it only once they say
--     that it is this person's; what comes in after that asks again.
create or replace function app.privacy_copy_chats_on(p_entity smallint, p_request uuid, p_people uuid[])
  returns table (id uuid, at timestamptz, whose text, choice text, said text)
  language sql stable set search_path = '' as $$
  select u.id, u.at, u.whose, i.choice, w.said
    from app.privacy_unmatched_chats(p_people) u
    cross join lateral (
      select case when u.whose = 'unclear' then app.privacy_item_said(p_request, 'chat', u.id) end as said) w
    left join public.privacy_request_items i
      on i.request_id = p_request and i.kind = 'chat' and i.record_id = u.id and i.said = w.said
   where u.entity_id = p_entity
$$;
revoke execute on function app.privacy_copy_chats_on(smallint, uuid, uuid[])
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- Those chats of an access case that are asked about, for whoever handles it: their ids and what was
-- said of each. The caller reads the words under their own policies. The people are those
-- app.privacy_export_records() goes by.
create or replace function app.privacy_copy_chats(p_entity smallint, p_request uuid)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text, said text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  v_people uuid[];
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state not in ('in_progress', 'answered')
     or r.subject_kind = 'employee' then
    return;
  end if;
  if r.subject_kind = 'lead' then
    v_people := array(select ac.contact_id from public.account_contacts ac
                        join public.opportunities o on o.account_id = ac.account_id
                       where o.id = r.opportunity_id and o.entity_id = p_entity order by 1);
    if not (v_people <@ app.same_person(v_people[1], p_entity)) then
      return;
    end if;
  else
    v_people := app.same_person(r.contact_id, p_entity);
  end if;
  return query
    select 'chat'::text, c.id, p_entity, c.at, false, c.choice, c.said
      from app.privacy_copy_chats_on(p_entity, p_request, v_people) c
     where c.whose = 'unclear'
     order by c.at, c.id;
end
$$;
revoke execute on function app.privacy_copy_chats(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_copy_chats(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- Whether one of them is this person's, said by whoever handles the case while it is in hand.
create or replace function app.choose_privacy_copy_chat(p_entity smallint, p_request uuid, p_thread uuid,
                                                        p_choice text)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  c record;
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity
     for update;
  if not found then
    raise exception 'privacy request % not found', p_request using errcode = 'no_data_found';
  end if;
  if r.kind <> 'access' or r.state <> 'in_progress' then
    raise exception 'privacy request % asks about nothing now', p_request
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  if p_choice is null or p_choice not in ('theirs', 'not_theirs') then
    raise exception 'a chat of a copy is theirs or not' using errcode = 'check_violation';
  end if;
  select * into c from app.privacy_copy_chats(p_entity, p_request) x where x.record_id = p_thread;
  if not found then
    raise exception 'privacy request % does not ask about it', p_request
      using errcode = 'check_violation', constraint = 'privacy_item_not_asked';
  end if;
  insert into public.privacy_request_items (id, entity_id, request_id, kind, record_id, choice, said, created_by)
  values (pg_catalog.gen_random_uuid(), p_entity, p_request, 'chat', p_thread, p_choice, c.said, app.user_id())
  on conflict on constraint privacy_request_items_record_unique
  do update set choice = excluded.choice, said = excluded.said, updated_by = app.user_id();
  -- As it stood, so that the caller can record what was said of it before.
  return query select c.kind, c.record_id, c.entity_id, c.at, c.names_asker, c.choice;
end
$$;
revoke execute on function app.choose_privacy_copy_chat(smallint, uuid, uuid, text)
  from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.choose_privacy_copy_chat(smallint, uuid, uuid, text) to app_user;
--> statement-breakpoint

-- The copy itself, as it stood, with those chats; and with the template of each message we sent and
-- what was filled in, which without them was an empty line.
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
  -- The chats with no customer on the person's numbers that are not shown, or said, to be theirs.
  v_unsaid boolean;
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
                       'withinSite', a.within_geofence) order by a.occurred_at, a.id), '[]'::jsonb)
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
  -- And those with no customer. One said to be somebody else's is told of no more than what the data
  -- shows to be.
  select v_threads || coalesce(pg_catalog.array_agg(c.id)
                                 filter (where c.whose = 'asker' or c.choice = 'theirs'), '{}'::uuid[]),
         coalesce(pg_catalog.bool_or(c.whose = 'unclear' and c.choice is null), false)
    into v_threads, v_unsaid
    from app.privacy_copy_chats_on(p_entity, p_request, v_contacts) c;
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
  v_left_out := v_unsaid or pg_catalog.cardinality(v_unshown) > 0 or pg_catalog.cardinality(v_contacts) = 0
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
                   -- What we sent by a template: its name as staff read it, and what was filled in.
                   'template', (select w.label from public.whatsapp_templates w
                                 where w.entity_id = m.entity_id and w.name = m.template_name
                                   and w.language = 'en'),
                   'templateValues', (select pg_catalog.string_agg(v.value, ', ' order by v.nth)
                                        from pg_catalog.jsonb_array_elements_text(m.template_params)
                                             with ordinality v(value, nth)),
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
