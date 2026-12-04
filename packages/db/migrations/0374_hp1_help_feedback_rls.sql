-- HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4): row security and grants
-- for help_feedback, and the notify worker's definer that finds who is told of it.

-- 1. help_feedback: by company. A person writes their own feedback (profile.write, which every
--    staff role holds at own scope); only a holder of help.feedback.read in its company reads it.
--    Nobody changes or removes a row: app_user has no update or delete grant.
alter table help_feedback enable row level security;
--> statement-breakpoint
alter table help_feedback force row level security;
--> statement-breakpoint
create policy help_feedback_read on help_feedback for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('help.feedback.read:entity')));
--> statement-breakpoint
create policy help_feedback_insert on help_feedback for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('profile.write:own'))
  and author_id = (select app.user_id()));
--> statement-breakpoint
revoke all on help_feedback
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on help_feedback to app_user;
--> statement-breakpoint
grant select on help_feedback to app_reader;
--> statement-breakpoint

-- 2. Who a feedback notice is for: the active people of its company whose role holds
--    help.feedback.read (the Executives), except the person who sent it.
create or replace function app.notice_feedback_people(p_entity smallint, p_feedback uuid)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select distinct uer.user_id
      from public.help_feedback f
      join public.user_entity_roles uer on uer.entity_id = f.entity_id
      join public.role_permissions rp on rp.role_id = uer.role_id
     where f.id = p_feedback
       and f.entity_id = p_entity
       and rp.permission_key = 'help.feedback.read'
       and uer.user_id <> f.author_id
       and app.notice_recipient_ok(uer.user_id, p_entity)
     order by uer.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_feedback_people(smallint, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_feedback_people(smallint, uuid) to app_user;
--> statement-breakpoint

-- 3. How much feedback the caller has sent since `p_since` (the start of their day in India,
--    given by `help.feedback.submit`), counted under a lock of the caller's own, so two sends at
--    once count each other. The sender cannot read feedback, so the command asks this definer;
--    it answers a count of the caller's own rows and nothing else.
create or replace function app.help_feedback_sent_since(p_since timestamptz)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_sent integer;
begin
  if app.user_id() is null or not app.has_perm('profile.write:own') then
    raise exception 'profile.write is required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('help_feedback:' || app.user_id()::text, 0));
  select count(*)::integer into v_sent
    from public.help_feedback f
   where f.author_id = app.user_id() and f.created_at >= p_since;
  return v_sent;
end
$$;
--> statement-breakpoint
revoke execute on function app.help_feedback_sent_since(timestamptz) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.help_feedback_sent_since(timestamptz) to app_user;
