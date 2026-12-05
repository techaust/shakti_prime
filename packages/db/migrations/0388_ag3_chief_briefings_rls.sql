-- AG3 the Chief of Staff's morning briefing (docs/03-roadmap-appendix/phase6.md §2 question 4, §5;
-- the run file docs/runs/phase6/ag3-chief-of-staff.md points 7 and 9). A company's briefing for one
-- day in India is written once, by agent:chief alone, in a run of its own; it is read by whoever
-- holds, in its company, every grant the Chief read it with, at company scope or wider, so nobody
-- reads a narrative made from rows they could not read; it is never changed, and the database
-- removes it 90 days on (`WORKSHOP_DEFAULTS.retention.chiefBriefingDays`, which a test keeps
-- equal to the job's days). The notify worker tells each Executive and General Manager.

-- 1. chief_briefings: forced row security; read with the Chief's five grants, on both pools.
alter table chief_briefings enable row level security;
--> statement-breakpoint
alter table chief_briefings force row level security;
--> statement-breakpoint
create policy chief_briefings_read on chief_briefings for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('reports.read:entity'))
  and (select app.has_perm('crm.lead.read:entity'))
  and (select app.has_perm('crm.account.read:entity'))
  and (select app.has_perm('projects.read:entity'))
  and (select app.has_perm('inventory.stock.read:entity')));
--> statement-breakpoint
-- Inserted only by the Chief's own principal holding agents.briefing.write in the company, for a
-- run of the company it recorded itself as agent:chief (AU1's app.agent_run_of_caller()), as
-- itself; never by a person, another agent or the workers.
create policy chief_briefings_insert on chief_briefings for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and (select coalesce(current_setting('app.role', true), '')) = 'agent:chief'
  and (select app.has_perm('agents.briefing.write:entity'))
  and app.agent_run_of_caller(agent_run_id, entity_id, 'agent:chief'));
--> statement-breakpoint
revoke all on chief_briefings from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select, insert on chief_briefings to app_user;
--> statement-breakpoint
grant select on chief_briefings to app_reader;
--> statement-breakpoint
-- No request changes a briefing; none may remove one (no delete grant), only the sweep below.
create trigger chief_briefings_append_only before update on chief_briefings
  for each row execute function app.raise_append_only();
--> statement-breakpoint

-- 2. The daily sweep: briefings written more than `p_days` days ago (at least 1) go; answers how
--    many. Run only by pg_cron as the owner; no request role may execute it.
create or replace function app.purge_chief_briefings(p_days integer) returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  v_rows pg_catalog.int4;
begin
  if p_days is null or p_days < 1 then
    raise exception 'the days to keep must be at least 1' using errcode = '22023';
  end if;
  delete from public.chief_briefings
   where created_at < pg_catalog.now() - pg_catalog.make_interval(days => p_days);
  get diagnostics v_rows = row_count;
  return v_rows;
end
$$;
--> statement-breakpoint
revoke execute on function app.purge_chief_briefings(integer) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- The limits match `JOB_RUN_LIMIT_MINUTES` (packages/domain/src/queries/platform/scheduled-jobs.ts).
select cron.schedule('chief-briefings-purge', '10 2 * * *',
  'set lock_timeout = ''5s''; set statement_timeout = ''5min''; select app.purge_chief_briefings(90)');
--> statement-breakpoint

-- 3. agents.briefing.write is agent-only, as agents.note.write and projects.visit.propose are: the
--    role editor never offers it to a staff role and the holder guard refuses it to one. Every
--    other clause is the latest definition's (DP1's, with AU1's Executive-only
--    agents.promotion.signoff and DP1's Executive-only privacy.write), unchanged.
create or replace function app.role_may_hold(p_role_key text, p_permission_key text) returns boolean
  language sql immutable set search_path = '' as $$
  select case
    when p_permission_key = any (app.platform_only_permissions()) then p_role_key like 'system:%'
    when p_permission_key in ('agents.note.write', 'projects.visit.propose',
                              'agents.briefing.write')
      then p_role_key like 'agent:%'
    when p_permission_key like 'admin.%' or p_permission_key = 'integrations.dlq.replay'
      or p_permission_key = 'agents.promotion.signoff'
      or p_permission_key = 'privacy.write'
      then p_role_key = 'executive'
    when p_permission_key = 'finance.cost.read' then p_role_key in ('executive', 'accounts')
    when p_permission_key = 'procurement.rate.read'
      then p_role_key in ('executive', 'inventory_manager', 'accounts')
    else true
  end
$$;
--> statement-breakpoint
revoke execute on function app.role_may_hold(text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.role_may_hold(text, text) to app_user;
--> statement-breakpoint

-- 4. Who is told the briefing is ready: every Executive and General Manager of the company who may
--    still receive notices there and whose role there holds every grant the briefing is read with
--    (chief_briefings_read), at company scope or wider, so nobody is told of a briefing they cannot
--    read. For the notify worker (notifications.send) alone.
create or replace function app.notice_briefing_people(p_entity smallint)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select distinct uer.user_id
      from public.user_entity_roles uer
      join public.roles r on r.id = uer.role_id
     where uer.entity_id = p_entity
       and r.key in ('executive', 'general_manager')
       and app.notice_recipient_ok(uer.user_id, p_entity)
       and (select pg_catalog.count(distinct rp.permission_key)
              from public.role_permissions rp
             where rp.role_id = uer.role_id
               and rp.scope in ('entity', 'all')
               and rp.permission_key in ('reports.read', 'crm.lead.read', 'crm.account.read',
                                         'projects.read', 'inventory.stock.read')) = 5
     order by uer.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_briefing_people(smallint) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.notice_briefing_people(smallint) to app_user;
