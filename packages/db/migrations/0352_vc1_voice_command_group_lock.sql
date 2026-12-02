-- VC1 Voice Command mode, one request one action across companies (the run file's review, M1):
-- the read policy shows a person only their proposals in the request's companies, so a decision
-- cannot see by itself a group's readings in another company. This definer locks every reading of
-- the person's own group, whatever companies the request covers, in id order (the order the
-- command's own lock then takes), and answers how many there are, so `voice.command.confirm` and
-- `.discard` refuse to decide a group they do not see whole (`voice_command_group_hidden`). It
-- reveals nothing but the count of the person's own readings, and only to the person as
-- themselves (`app.request_is_person()`). The unique index on a group's confirmed reading (the
-- generated migration before this one) holds the same rule in the database.
create or replace function app.voice_command_group_lock(p_group uuid) returns integer
  language sql volatile security definer set search_path = '' as $$
  select pg_catalog.count(*)::integer
    from (select 1
            from public.voice_commands v
           where v.group_id = p_group
             and v.user_id = app.user_id()
             and app.request_is_person()
           order by v.id
             for update) as locked
$$;
--> statement-breakpoint
revoke execute on function app.voice_command_group_lock(uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.voice_command_group_lock(uuid) to app_user;
