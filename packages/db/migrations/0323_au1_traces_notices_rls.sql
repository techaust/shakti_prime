-- AU1 run traces and notices (docs/03-roadmap-appendix/phase6.md §2 questions 5 and 7, §5; the run
-- file docs/runs/phase6/au1-autonomy.md). A run's trace is the masked prompt and answer of each
-- model call it made, written once by the agent itself in the run's own transaction, read only
-- with audit.read in the company, and removed 30 days on by the database's daily sweep
-- (`WORKSHOP_DEFAULTS.retention.agentTraceDays`, which a test keeps equal to the job's days). The
-- notify worker tells every Executive of a company that an agent went back to asking for
-- approval.

-- 1. agent_run_traces: forced row security; written once, by the agent whose run it is.
alter table agent_run_traces enable row level security;
--> statement-breakpoint
alter table agent_run_traces force row level security;
--> statement-breakpoint
create trigger agent_run_traces_append_only before update on agent_run_traces
  for each row execute function app.raise_append_only();
--> statement-breakpoint

-- Whether a run of the request's company was recorded by the caller as that agent; a definer, as
-- no agent reads its runs back (agent_runs_read). No other role calls it but through the policy.
create or replace function app.agent_run_of_caller(p_run uuid, p_entity smallint, p_agent text)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agent_runs r
     where r.id = p_run and r.entity_id = p_entity and r.agent = p_agent
       and r.principal_id = app.user_id()
       and p_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
$$;
--> statement-breakpoint
revoke execute on function app.agent_run_of_caller(uuid, smallint, text) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.agent_run_of_caller(uuid, smallint, text) to app_user;
--> statement-breakpoint
create policy agent_run_traces_read on agent_run_traces for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('audit.read:entity')));
--> statement-breakpoint
create policy agent_run_traces_insert on agent_run_traces for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and agent like 'agent:%'
  and agent = (select coalesce(current_setting('app.role', true), ''))
  and app.agent_run_of_caller(run_id, entity_id, agent));
--> statement-breakpoint
revoke all on agent_run_traces from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select on agent_run_traces to app_user, app_reader;
--> statement-breakpoint
grant insert on agent_run_traces to app_user;
--> statement-breakpoint

-- 2. The daily sweep: traces written more than `p_days` days ago (at least 1) go; answers how many.
--    Run only by pg_cron as the owner; no request role may execute it.
create or replace function app.purge_agent_run_traces(p_days integer) returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  v_traces pg_catalog.int4;
begin
  if p_days is null or p_days < 1 then
    raise exception 'the days to keep must be at least 1' using errcode = '22023';
  end if;
  delete from public.agent_run_traces
   where created_at < pg_catalog.now() - pg_catalog.make_interval(days => p_days);
  get diagnostics v_traces = row_count;
  return v_traces;
end
$$;
--> statement-breakpoint
revoke execute on function app.purge_agent_run_traces(integer) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- The limits match `JOB_RUN_LIMIT_MINUTES` (packages/domain/src/queries/platform/scheduled-jobs.ts).
select cron.schedule('agent-run-traces-purge', '55 2 * * *',
  'set lock_timeout = ''5s''; set statement_timeout = ''5min''; select app.purge_agent_run_traces(30)');
--> statement-breakpoint

-- 3. Who is told an action type went back to asking for approval: every Executive of the company
--    who may still receive notices there. For the notify worker (notifications.send) alone.
create or replace function app.notice_executives(p_entity smallint)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select distinct uer.user_id
      from public.user_entity_roles uer
      join public.roles r on r.id = uer.role_id
     where uer.entity_id = p_entity
       and r.key = 'executive'
       and app.notice_recipient_ok(uer.user_id, p_entity)
     order by uer.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_executives(smallint) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.notice_executives(smallint) to app_user;
--> statement-breakpoint

-- 4. The lead anonymisation (0142) names what it anonymises in app.lead_anonymise_scope; a run's
--    trace about any of them goes with it: by the lead or customer the run was about, or by a
--    WhatsApp chat of that customer the run was bound to. The traces hold what the model read
--    about them, so none may outlive the anonymisation; the scope table is the owner's alone.
create or replace function app.drop_anonymised_agent_traces() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.agent_run_traces r
   where r.subject_id = new.subject_id
      or r.thread_id in (select t.id from public.whatsapp_threads t
                          where t.account_id = new.subject_id);
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.drop_anonymised_agent_traces() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
create trigger lead_anonymise_scope_drop_traces after insert on app.lead_anonymise_scope
  for each row execute function app.drop_anonymised_agent_traces();
