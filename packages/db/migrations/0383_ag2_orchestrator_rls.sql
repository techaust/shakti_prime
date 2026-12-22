-- AG2 Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5, the run file
-- docs/runs/phase6/ag2-orchestrator.md, SECURITY §3.3): a project step past its days
-- (`project_sla_alerts`), recorded only through its definer and dismissed once by a person; the
-- Orchestrator's open suggestions of a project, which it reads only for itself; the notice of a
-- late step; and two more undoes AU1's reversal note recognises.

-- 1. Row security, forced. Read with `projects.read` for the company, or at `own` for a project
--    of the caller, or by the person the alert was raised to. No request role inserts one (the
--    definer below does) or removes one. Changed only by a person, to dismiss it: its recipient or
--    a writer of the company's projects.
alter table project_sla_alerts enable row level security;
--> statement-breakpoint
alter table project_sla_alerts force row level security;
--> statement-breakpoint
create policy project_sla_alerts_read on project_sla_alerts for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))
       or recipient_id = (select app.user_id())));
--> statement-breakpoint
create policy project_sla_alerts_dismiss on project_sla_alerts for update to app_user
  using (
    entity_id = any ((select app.entity_ids())::int[])
    and dismissed_at is null
    and (select app.request_is_person())
    and (recipient_id = (select app.user_id())
         or (select app.has_perm('projects.write:entity'))))
  with check (
    entity_id = any ((select app.entity_ids())::int[])
    and dismissed_by = (select app.user_id())
    and (select app.request_is_person()));
--> statement-breakpoint
revoke all on project_sla_alerts from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on project_sla_alerts to app_user, app_reader;
--> statement-breakpoint
-- A dismissal sets its stamps and reason only.
grant update (dismissed_at, dismissed_by, dismiss_reason, updated_by) on project_sla_alerts to app_user;
--> statement-breakpoint

-- 2. The guard: an alert is raised undismissed, now; a dismissal is once, by the person making it,
--    with its reason, at the time it is made, and changes nothing else.
create or replace function app.project_sla_alerts_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.dismissed_at is not null or new.dismissed_by is not null or new.dismiss_reason is not null then
      raise exception 'an alert is raised undismissed' using errcode = '42501';
    end if;
    new.created_at := pg_catalog.now();
    new.updated_at := pg_catalog.now();
    return new;
  end if;
  if old.dismissed_at is not null then
    raise exception 'an alert is dismissed once' using errcode = '42501';
  end if;
  if new.dismissed_at is null or new.dismissed_by is distinct from app.user_id()
     or new.dismiss_reason is null
     or (pg_catalog.to_jsonb(new) - array['dismissed_at', 'dismissed_by', 'dismiss_reason', 'updated_at', 'updated_by'])
        <> (pg_catalog.to_jsonb(old) - array['dismissed_at', 'dismissed_by', 'dismiss_reason', 'updated_at', 'updated_by']) then
    raise exception 'an alert changes only its dismissal' using errcode = '42501';
  end if;
  new.dismissed_at := pg_catalog.now();
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_sla_alerts_guard() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
create trigger project_sla_alerts_guard before insert or update on project_sla_alerts
  for each row execute function app.project_sla_alerts_guard();
--> statement-breakpoint
create trigger project_sla_alerts_set_updated_at before update on project_sla_alerts
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 3. `projects.sla.alert`'s definer: one alert for the current step of a project in progress of
--    the request's company, by a holder of `projects.write` for the company (a person, or the
--    Orchestrator under Automatic). The command works out that the step is late; this checks the
--    rest again under a lock on the step, so two runs at once raise one: the project in progress,
--    the step its first open one, and no alert of the step within `p_repeat_days`. The recipient
--    is the project's owner now, never the caller's word. Answers the alert, or nothing when the
--    step was alerted within the days.
create or replace function app.project_sla_alert_record(
  p_id uuid, p_entity smallint, p_project uuid, p_milestone uuid, p_days_late integer,
  p_repeat_days integer)
  returns table (id uuid, recipient_id uuid, created_at timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_actor uuid := app.user_id();
  v_owner uuid;
begin
  if v_actor is null or not app.has_perm('projects.write:entity') then
    raise exception 'projects.write is required for the company' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_repeat_days is null or p_repeat_days < 1 then
    raise exception 'the repeat days are at least one' using errcode = 'check_violation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('project-sla:' || p_milestone::text, 0));
  select p.owner_id into v_owner
    from public.projects p
   where p.id = p_project and p.entity_id = p_entity and p.state = 'active';
  if not found then
    raise exception 'the project is not in progress' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.project_milestones m
     where m.id = p_milestone and m.project_id = p_project and m.state = 'open'
       and not exists (select 1 from public.project_milestones b
                        where b.project_id = p_project and b.state = 'open'
                          and b.position < m.position)) then
    raise exception 'the step is not the project''s current one' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.project_sla_alerts a
     where a.milestone_id = p_milestone
       and a.created_at > pg_catalog.now() - pg_catalog.make_interval(days => p_repeat_days)) then
    return;
  end if;
  insert into public.project_sla_alerts (id, entity_id, project_id, milestone_id, recipient_id,
                                         days_late, created_by)
  values (p_id, p_entity, p_project, p_milestone, v_owner, p_days_late, v_actor);
  return query
    select a.id, a.recipient_id, a.created_at from public.project_sla_alerts a where a.id = p_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_sla_alert_record(uuid, smallint, uuid, uuid, integer, integer) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.project_sla_alert_record(uuid, smallint, uuid, uuid, integer, integer) to app_user;
--> statement-breakpoint

-- 4. The Orchestrator's own suggestions about the projects named that still wait for a person
--    (state `proposed`, under Suggest or Needs approval) or that a person turned down within
--    `p_rejected_days` (rejected under Needs approval, dismissed under Suggest), so its next run
--    proposes nothing more for the same step meanwhile. It
--    answers only the Orchestrator (the request's role), in a company of the request, and only of
--    its own actions: the action type, and the step each names (a visit's or an alert's step, or a
--    documents request's step key). Nothing about who decided or why.
create or replace function app.orchestrator_open_steps(
  p_entity smallint, p_projects uuid[], p_rejected_days integer)
  returns table (project_id uuid, action_type text, milestone_id text, step_key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(pg_catalog.current_setting('app.role', true), '') <> 'agent:orchestrator'
     or app.user_id() is null then
    raise exception 'only the Orchestrator reads its open suggestions' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select (a.input_json ->> 'projectId')::uuid, a.action_type, a.input_json ->> 'milestoneId',
           a.input_json ->> 'stepKey'
      from public.agent_actions a
     where (a.input_json ->> 'projectId') = any (
             select pg_catalog.unnest(coalesce(p_projects, '{}'::uuid[]))::text)
       and a.state in ('proposed', 'rejected', 'dismissed')
       and (a.state = 'proposed'
            or a.decided_at > pg_catalog.now()
                              - pg_catalog.make_interval(days => greatest(p_rejected_days, 0)))
       and a.entity_id = p_entity
       and a.agent = 'agent:orchestrator';
end
$$;
--> statement-breakpoint
revoke execute on function app.orchestrator_open_steps(smallint, uuid[], integer) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.orchestrator_open_steps(smallint, uuid[], integer) to app_user;
--> statement-breakpoint

-- 5. Who the notice of a late step is for, as the notify worker reads it (`notifications.send`):
--    the person the alert was raised to while they may still receive the company's notices, else
--    the company's General Managers; nobody once it is dismissed.
create or replace function app.notice_sla_people(p_entity smallint, p_alert uuid)
  returns table (user_id uuid, account_id uuid, project_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_alert record;
begin
  perform app.require_notice_sender(p_entity);
  select a.recipient_id, a.project_id, p.account_id into v_alert
    from public.project_sla_alerts a
    join public.projects p on p.id = a.project_id and p.entity_id = a.entity_id
   where a.id = p_alert and a.entity_id = p_entity and a.dismissed_at is null;
  if not found then
    return;
  end if;
  if v_alert.recipient_id is not null and app.notice_recipient_ok(v_alert.recipient_id, p_entity) then
    return query select v_alert.recipient_id, v_alert.account_id, v_alert.project_id;
    return;
  end if;
  return query
    select distinct uer.user_id, v_alert.account_id, v_alert.project_id
      from public.user_entity_roles uer
      join public.roles r on r.id = uer.role_id
     where uer.entity_id = p_entity
       and r.key = 'general_manager'
       and app.notice_recipient_ok(uer.user_id, p_entity)
     order by uer.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_sla_people(smallint, uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.notice_sla_people(smallint, uuid) to app_user;
--> statement-breakpoint

-- 6. AU1's reversal note with AG1's quote withdrawn and two more undoes, every earlier line kept: a visit the
--    Orchestrator proposed on its own that a person cancelled (the cancel notes it only while the
--    visit was still proposed: once a person has confirmed it, the visit is theirs), and the alert
--    of a late step a person dismissed.
create or replace function app.agent_note_reversal(
  p_entity smallint, p_action_type text, p_result uuid, p_since timestamptz)
  returns table (action_id uuid, agent text, config_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v record;
  v_undone boolean;
  v_config uuid;
begin
  if app.user_id() is null or app.is_agent_request()
     or not exists (select 1 from public.principals p
                     where p.id = app.user_id() and p.kind = 'user' and p.archived_at is null) then
    raise exception 'only a person undoes what an agent did' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select a.id, a.agent, a.input_json into v
    from public.agent_actions a
   where a.result_id = p_result and a.entity_id = p_entity and a.action_type = p_action_type
     and a.state = 'executed' and a.autonomy = 'automatic' and a.reversed_at is null
     and a.created_at >= p_since
   order by a.created_at desc, a.id desc
   limit 1;
  if not found then
    return;
  end if;
  v_undone := case p_action_type
    when 'crm.task.create' then exists (
      select 1 from public.tasks t
       where t.id = p_result and t.entity_id = p_entity and t.state = 'cancelled')
    when 'crm.duplicate.suggest' then exists (
      select 1 from public.duplicate_candidates d
       where d.id = p_result and d.entity_id = p_entity and d.state = 'dismissed')
    when 'crm.opportunity.assign' then exists (
      select 1 from public.opportunities o
       where o.id = p_result and o.entity_id = p_entity
         and o.owner_id is distinct from (v.input_json ->> 'ownerId')::uuid)
    when 'crm.lead.qualification.set' then exists (
      -- Each fact as its column keeps it: the agent's value cast to the column's own type, so a
      -- value the column rounded (7.555 kept as 7.56) is not taken for a person's change.
      select 1
        from public.lead_qualifications q,
             pg_catalog.jsonb_each(coalesce(v.input_json -> 'facts', '{}'::jsonb)) f(key, value)
       where q.opportunity_id = p_result and q.entity_id = p_entity
         and case f.key
               when 'pumpDepthFt'
                 then q.pump_depth_ft is distinct from (f.value #>> '{}')::integer
               when 'requiredHp'
                 then q.required_hp is distinct from (f.value #>> '{}')::numeric(6, 2)
               when 'monthlyBillRupees'
                 then q.monthly_bill_rupees is distinct from (f.value #>> '{}')::numeric(14, 2)
               when 'roofAreaSqFt'
                 then q.roof_area_sq_ft is distinct from (f.value #>> '{}')::integer
               when 'sanctionedLoadKw'
                 then q.sanctioned_load_kw is distinct from (f.value #>> '{}')::numeric(8, 2)
               when 'discomConsumerNo'
                 then q.discom_consumer_no is distinct from (f.value #>> '{}')
               else false
             end)
    -- AG1: a draft quote the Sizing & Quote agent made, withdrawn.
    when 'sales.quote.create' then exists (
      select 1 from public.quotes q
       where q.id = p_result and q.entity_id = p_entity and q.state = 'withdrawn')
    -- AG2: a visit the Orchestrator proposed on its own, cancelled. `projects.slot.cancel` notes
    -- the undo only for a visit cancelled while still proposed (a confirmed one is the person's).
    when 'projects.slot.propose' then exists (
      select 1 from public.schedule_slots s
       where s.id = p_result and s.entity_id = p_entity and s.state = 'cancelled')
    -- AG2: the alert of a late step, dismissed.
    when 'projects.sla.alert' then exists (
      select 1 from public.project_sla_alerts a
       where a.id = p_result and a.entity_id = p_entity and a.dismissed_at is not null)
    else false
  end;
  if not v_undone then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('agent-config:' || v.agent, 0));
  update public.agent_actions a
     set reversed_at = pg_catalog.now(), reversed_by = app.user_id()
   where a.id = v.id and a.reversed_at is null;
  update public.agent_configs c
     set autonomy = 'needs_approval', demoted_at = pg_catalog.now(),
         demotion_cause = 'reversed', updated_by = app.user_id()
   where c.agent = v.agent and c.action_type = p_action_type and c.entity_id = p_entity
     and c.autonomy = 'automatic'
  returning c.id into v_config;
  action_id := v.id;
  agent := v.agent;
  config_id := v_config;
  return next;
end
$$;
