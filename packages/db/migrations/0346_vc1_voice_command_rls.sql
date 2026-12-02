-- VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5, the run file
-- docs/runs/phase6/vc1-voice-command.md, SECURITY §3.4): a spoken request is filed as proposals by
-- the person's own live Command session, and read, confirmed or discarded only by that person as
-- themselves. Nothing here runs the proposed command: the person's confirm runs it through the
-- command layer, as them.

-- 1. The minutes a proposal can be confirmed after it is filed. `AGENT_DEFAULTS.voice.command`
--    names the same number (confirmMinutes), and a test holds the two equal.
create or replace function app.voice_command_confirm_minutes() returns integer
  language sql immutable set search_path = '' as $$
  select 15
$$;
--> statement-breakpoint
revoke execute on function app.voice_command_confirm_minutes() from public, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.voice_command_confirm_minutes() to app_user, app_reader;
--> statement-breakpoint

-- 2. Whether the request acts through the person's own live Command session, covering the
--    company: the session the request names (`app.voice_session_id()`, set only for a voice
--    session principal), opened by the request's person, in Command mode, not ended and inside its
--    own longest length, over the company, which the request also covers. A definer, as the insert
--    policy asks it of a row the session is about to write.
create or replace function app.voice_command_session_ok(p_session uuid, p_entity smallint)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select p_session is not null
     and p_session = app.voice_session_id()
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (
       select 1
         from public.voice_sessions vs
         join public.principals p on p.id = vs.id and p.kind = 'voice_session'
        where vs.id = p_session
          and vs.user_id = app.user_id()
          and p.created_by = app.user_id()
          and vs.mode = 'command'
          and vs.ended_at is null
          and pg_catalog.now() < vs.started_at + pg_catalog.make_interval(mins => vs.max_minutes)
          and p_entity = any (vs.entity_ids))
$$;
--> statement-breakpoint
revoke execute on function app.voice_command_session_ok(uuid, smallint) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.voice_command_session_ok(uuid, smallint) to app_user;
--> statement-breakpoint

-- 3. Row security, forced. Read only by its person, in a request covering its company (the voice
--    session reads its own filing back as the person). Filed only by the person's own live Command
--    session, as proposed. Decided only by the person as themselves (`app.request_is_person()`:
--    never their voice session, an agent or the system), in a request covering its company. No
--    request role removes one.
alter table voice_commands enable row level security;
--> statement-breakpoint
alter table voice_commands force row level security;
--> statement-breakpoint
create policy voice_commands_read on voice_commands for select to app_user, app_reader using (
  user_id = (select app.user_id())
  and entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint
create policy voice_commands_insert on voice_commands for insert to app_user with check (
  user_id = (select app.user_id())
  and entity_id = any ((select app.entity_ids())::int[])
  and session_id = (select app.voice_session_id())
  and state = 'proposed'
  and decided_at is null
  and result_id is null
  and app.voice_command_session_ok(session_id, entity_id));
--> statement-breakpoint
create policy voice_commands_update on voice_commands for update to app_user
  using (
    user_id = (select app.user_id())
    and entity_id = any ((select app.entity_ids())::int[])
    and (select app.request_is_person()))
  with check (
    user_id = (select app.user_id())
    and entity_id = any ((select app.entity_ids())::int[])
    and (select app.request_is_person()));
--> statement-breakpoint
revoke all on voice_commands from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on voice_commands to app_user, app_reader;
--> statement-breakpoint
grant insert on voice_commands to app_user;
--> statement-breakpoint
-- A decision changes the state and its stamps only.
grant update (state, decided_at, result_id) on voice_commands to app_user;
--> statement-breakpoint

-- 4. The guard holds the table to the `voice_command` machine. A filing is proposed and undecided,
--    its input names its own company, and its times are set here: filed now, and open to a decision
--    for `app.voice_command_confirm_minutes()`. A decision moves a proposal, before it expires, to
--    confirmed (naming what the command made) or discarded, once, and changes nothing else.
create or replace function app.voice_commands_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.state <> 'proposed' or new.decided_at is not null or new.result_id is not null then
      raise exception 'a voice command is filed as proposed' using errcode = '42501';
    end if;
    if (new.input_json ->> 'entityId') is distinct from new.entity_id::text then
      raise exception 'a voice command runs in its own company' using errcode = '42501';
    end if;
    new.created_at := pg_catalog.now();
    new.updated_at := pg_catalog.now();
    new.expires_at := pg_catalog.now()
      + pg_catalog.make_interval(mins => app.voice_command_confirm_minutes());
    return new;
  end if;
  if old.state <> 'proposed' then
    raise exception 'a voice command is decided once' using errcode = '42501';
  end if;
  if pg_catalog.now() >= old.expires_at then
    raise exception 'the voice command expired' using errcode = '42501';
  end if;
  if new.state not in ('confirmed', 'discarded') or new.decided_at is null
     or (pg_catalog.to_jsonb(new) - array['state', 'decided_at', 'result_id', 'updated_at'])
        <> (pg_catalog.to_jsonb(old) - array['state', 'decided_at', 'result_id', 'updated_at']) then
    raise exception 'a voice command changes only its decision' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.voice_commands_guard() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger voice_commands_guard before insert or update on voice_commands
  for each row execute function app.voice_commands_guard();
--> statement-breakpoint
create trigger voice_commands_set_updated_at before update on voice_commands
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 5. The lead anonymisation (0142) names what it anonymises in app.lead_anonymise_scope; a
--    proposal about any of those leads goes with it, decided or not, as AU1's traces go. A trigger
--    of its own: no shared function is redefined.
create or replace function app.drop_anonymised_voice_commands() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.voice_commands v
   where (v.input_json ->> 'opportunityId') = new.subject_id::text;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.drop_anonymised_voice_commands() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger lead_anonymise_scope_drop_voice_commands after insert on app.lead_anonymise_scope
  for each row execute function app.drop_anonymised_voice_commands();
