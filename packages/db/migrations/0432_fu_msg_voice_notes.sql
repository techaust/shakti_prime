-- A customer's video and voice note on WhatsApp (docs/07-security.md §8, docs/05-database.md §7).
-- Neither can be masked, so a video is not kept while WORKSHOP_DEFAULTS.whatsapp.keepVideos is off,
-- its message saying only that one came. A voice note is a message like any other of the chat, heard
-- by the people who read the chat; what it takes from a call recording is that each listen is
-- audited, and that it is removed when a call recording would be.

-- 1. A video that came and was not kept (messaging.media.note_video): the platform writes on the
--    inbound message, once, what it was and that it was not kept. A message with a file, or with
--    a summary already, changes nothing.
create or replace function app.whatsapp_note_video(p_message uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  update public.whatsapp_messages m
     set media_summary = pg_catalog.jsonb_build_object('contentType', 'video/mp4',
                                                       'verdict', 'not_kept')
   where m.id = p_message and m.direction = 'inbound' and m.kind = 'media'
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and m.file_id is null and m.media_summary is null;
  return found;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_note_video(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_note_video(uuid) to app_user;
--> statement-breakpoint

-- 2. Whether the caller may hear a chat's voice notes: a person who reads the chat, by the rule its
--    messages are read by (whatsapp_threads_read, which this runs under as the caller); never an
--    agent, the platform or a voice session, whatever chat they read.
create or replace function app.whatsapp_listen_scope_ok(p_entity smallint, p_thread uuid)
  returns boolean
  language sql stable set search_path = '' as $$
  select app.request_is_person()
     and exists (select 1 from public.whatsapp_threads t
                  where t.id = p_thread and t.entity_id = p_entity)
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_listen_scope_ok(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_listen_scope_ok(smallint, uuid) to app_user;
--> statement-breakpoint

-- 3. The voice notes the hourly sweep removes, as app.call_recordings_due() answers the calls'
--    recordings: those whose message came before `p_before`, and every one of a chat whose
--    customer was removed, whatever its age, oldest first. One another record uses is kept.
create or replace function app.voice_notes_due(p_before timestamptz, p_limit integer)
  returns table (file_id uuid, entity_id smallint, bucket text, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('calls.process:entity') then
    raise exception 'calls.process is required' using errcode = '42501';
  end if;
  return query
    with kept as (
      select m.id, m.created_at, m.file_id, m.entity_id
        from public.whatsapp_messages m
       where m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
         and m.kind = 'media' and m.file_id is not null and m.media_summary is null
         and m.created_at < p_before
      union
      select m.id, m.created_at, m.file_id, m.entity_id
        from public.whatsapp_threads t
        join public.whatsapp_messages m on m.thread_id = t.id and m.entity_id = t.entity_id
       where t.wa_id is null
         and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
         and m.kind = 'media' and m.file_id is not null and m.media_summary is null
    ),
    due as (
      select k.id, k.created_at, f.id as file_id, f.entity_id, f.bucket, f.key
        from kept k
        join public.files f on f.id = k.file_id and f.entity_id = k.entity_id
       where f.purpose = 'whatsapp_media' and pg_catalog.starts_with(f.content_type, 'audio/')
         and f.status = 'ready' and f.deleted_at is null
       order by k.created_at, k.id
       limit least(greatest(coalesce(p_limit, 0), 0), 500)
    )
    select d.file_id, d.entity_id, d.bucket, d.key
      from due d
     where not (d.file_id in (
             select u.id from app.whatsapp_media_files_in_use(
                      array(select x.file_id from due x), array(select x.id from due x),
                      '-infinity'::timestamptz) as u(id)))
     order by d.created_at, d.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.voice_notes_due(timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.voice_notes_due(timestamptz, integer) to app_user;
--> statement-breakpoint

-- 4. Their removal, once the sweep deleted the bytes, as app.drop_call_recording() marks a
--    recording: the file's row stays, marked deleted, and the message keeps what it was.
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
           'contentType', v_type, 'name', v_name, 'size', v_size, 'verdict', 'passed',
           'removedAt', pg_catalog.to_char(pg_catalog.now() at time zone 'UTC',
                                           'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
   where m.file_id = p_file and m.entity_id = p_entity and m.media_summary is null;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.drop_voice_note(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.drop_voice_note(smallint, uuid) to app_user;
