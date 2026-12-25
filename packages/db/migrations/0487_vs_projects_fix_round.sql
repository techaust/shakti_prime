-- The projects' fix round (docs/runs/phase7/vs-projects.md, the reviews of 24-12-2026):
-- 1. an order with goods still to send has not arrived;
-- 2. who changed a project's details or its people last, for whoever writes the project.

-- 1. app.projects_goods(), as it stands, with the order itself read beside its dispatches: one
--    whose lines are not all delivered (partly delivered, or everything come back) still waits.
create or replace function app.projects_goods(p_projects uuid[])
  returns table (project_id uuid, goods text)
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_company boolean := app.has_perm('projects.read:entity');
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select p.id,
           case when pg_catalog.bool_or(d.state = 'in_transit') then 'on_the_way'
                when pg_catalog.count(d.id) = 0
                  or pg_catalog.bool_or(d.state in ('draft', 'ready'))
                  or pg_catalog.bool_or(o.state in ('confirmed', 'partially_dispatched'))
                  then 'waiting'
                else 'arrived' end
      from public.projects p
      left join public.sales_orders o on o.id = p.sales_order_id and o.entity_id = p.entity_id
      left join public.dispatches d
        on d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
       and d.kind in ('delivery', 'collect') and d.state <> 'cancelled'
     where p.id = any (p_projects)
       and p.entity_id = any (v_entities)
       and (v_company or app.project_is_mine(p.id))
     group by p.id;
end
$$;
--> statement-breakpoint

-- 2. app.project_changed_by(project, what, fields): the people who last changed each field named,
--    in the last 31 days, from the audit trail, which a Project Manager does not read. Only for a
--    person who writes the project, and only of the two forms that are saved as a whole: 'people'
--    (who runs it and who is on it) and 'details' (what the portal and the bill say). It gives the
--    ids alone, never a value.
create function app.project_changed_by(p_project uuid, p_what text, p_fields text[])
  returns setof uuid
  language plpgsql stable security definer
  set search_path = ''
  set plan_cache_mode = force_custom_plan
as $$
declare
  v_type text;
  v_id uuid;
  v_fields text[];
begin
  if app.user_id() is null or not app.request_is_person() or not app.has_perm('projects.write:own')
  then
    raise exception 'a person with projects.write is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects p
                  where p.id = p_project
                    and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and (app.has_perm('projects.write:entity') or app.project_is_mine(p.id))) then
    return;
  end if;
  if p_what = 'people' then
    v_type := 'project';
    v_id := p_project;
    v_fields := array['ownerId', 'assigneeIds'];
  elsif p_what = 'details' then
    v_type := 'subsidy_application';
    select a.id into v_id from public.subsidy_applications a where a.project_id = p_project;
    v_fields := array['portalApplicationNo', 'consumerNo', 'discom', 'sanctionedLoadKw',
                      'loadEnhancementRequired', 'registeredOn', 'feasibilityApprovedOn',
                      'netMeterInstalledOn', 'inspectedOn'];
  else
    raise exception 'unknown part of a project' using errcode = '22023';
  end if;
  return query
    select distinct last.actor
      from pg_catalog.unnest(p_fields) as f(name)
     cross join lateral (
       select l.actor_principal_id as actor
         from public.audit_logs l
        where l.aggregate_type = v_type and l.aggregate_id = v_id::text
          and l.created_at >= pg_catalog.now() - interval '31 days'
          and l.outcome = 'ok' and pg_catalog.jsonb_typeof(l.before_json) = 'object'
          and l.before_json -> f.name is distinct from l.after_json -> f.name
        order by l.created_at desc, l.id desc
        limit 1) last
     where f.name = any (v_fields);
end
$$;
--> statement-breakpoint
revoke execute on function app.project_changed_by(uuid, text, text[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_changed_by(uuid, text, text[]) to app_user;
--> statement-breakpoint
-- 3. app.subsidy_applications_guard() (0359), with one line more: whoever records an approval writes
--    its day, though they do not write the project. Everything else is as it was.
create or replace function app.subsidy_applications_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_writes boolean;
  v_edge text;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
  v_answers boolean;
begin
  if not app.request_is_person() then
    raise exception 'only a person moves a subsidy application' using errcode = '42501';
  end if;
  v_edge := old.state || '>' || new.state;
  if old.state in ('completed', 'cancelled') then
    raise exception 'the subsidy flow has ended'
      using errcode = 'check_violation', constraint = 'subsidy_flow_closed';
  end if;
  v_writes := app.has_perm('projects.write:entity')
              or (app.has_perm('projects.write:own') and app.project_is_mine(old.project_id));
  -- The portal's and the bill's facts are written by whoever writes the project, as
  -- projects.subsidy.application.update asks; a QC signer alone changes none, and an approver only
  -- the day of the approval they are recording: that of the stage's own gate, approved in this
  -- same change, before the flow leaves the stage.
  v_answers := app.has_perm('projects.gate.approve:entity')
    and exists (select 1 from public.subsidy_gates g
                 where g.application_id = old.id and g.gate = old.state and g.state = 'approved')
    and (new.portal_application_no, new.consumer_no, new.discom, new.sanctioned_load_kw,
         new.load_enhancement_required, new.inspected_on)
        is not distinct from
        (old.portal_application_no, old.consumer_no, old.discom, old.sanctioned_load_kw,
         old.load_enhancement_required, old.inspected_on)
    and (old.state = 'portal_registration' or new.registered_on is not distinct from old.registered_on)
    and (old.state = 'feasibility'
         or new.feasibility_approved_on is not distinct from old.feasibility_approved_on)
    and (old.state = 'net_metering'
         or new.net_meter_installed_on is not distinct from old.net_meter_installed_on);
  if (new.portal_application_no, new.consumer_no, new.discom, new.sanctioned_load_kw,
      new.load_enhancement_required, new.registered_on, new.feasibility_approved_on,
      new.net_meter_installed_on, new.inspected_on)
     is distinct from
     (old.portal_application_no, old.consumer_no, old.discom, old.sanctioned_load_kw,
      old.load_enhancement_required, old.registered_on, old.feasibility_approved_on,
      old.net_meter_installed_on, old.inspected_on)
     and not v_writes and not v_answers then
    raise exception 'projects.write changes the subsidy details' using errcode = '42501';
  end if;
  -- The lock: set only by the move out of feasibility; the load never changes once it is set.
  if old.sanctioned_load_locked_at is not null
     and new.sanctioned_load_kw is distinct from old.sanctioned_load_kw then
    raise exception 'the sanctioned load is locked'
      using errcode = 'check_violation', constraint = 'sanctioned_load_locked';
  end if;
  new.sanctioned_load_locked_at := old.sanctioned_load_locked_at;
  -- Frozen while the feasibility approval is waiting for its decision, so the approver locks the
  -- load the gate was sent with; a return opens it again.
  if new.sanctioned_load_kw is distinct from old.sanctioned_load_kw
     and exists (select 1 from public.subsidy_gates g
                  where g.application_id = old.id and g.gate = 'feasibility'
                    and g.state in ('submitted', 'approved')) then
    raise exception 'the sanctioned load is under review'
      using errcode = 'check_violation', constraint = 'sanctioned_load_under_review';
  end if;
  if new.load_enhancement_required is distinct from old.load_enhancement_required
     and old.state <> 'survey' then
    raise exception 'the load increase is decided at the survey'
      using errcode = 'check_violation', constraint = 'subsidy_load_decided';
  end if;
  if (new.registered_on is distinct from old.registered_on and new.registered_on > v_today)
     or (new.feasibility_approved_on is distinct from old.feasibility_approved_on
         and new.feasibility_approved_on > v_today)
     or (new.net_meter_installed_on is distinct from old.net_meter_installed_on
         and new.net_meter_installed_on > v_today)
     or (new.inspected_on is distinct from old.inspected_on and new.inspected_on > v_today)
     or (new.subsidy_credited_on is distinct from old.subsidy_credited_on
         and new.subsidy_credited_on > v_today) then
    raise exception 'a date of the subsidy is after today'
      using errcode = 'check_violation', constraint = 'subsidy_date_in_future';
  end if;
  if new.state is not distinct from old.state then
    return new;
  end if;

  if new.state = 'cancelled' then
    if not app.has_perm('projects.write:entity') then
      raise exception 'projects.write for the company cancels the flow' using errcode = '42501';
    end if;
    return new;
  end if;
  if v_edge = 'dbt_tracking>completed' then
    if not app.has_perm('projects.write:entity') then
      raise exception 'projects.write for the company records the subsidy' using errcode = '42501';
    end if;
  elsif v_edge in ('survey>load_enhancement', 'survey>portal_registration',
                   'load_enhancement>portal_registration', 'agreement>material',
                   'material>installation', 'installation>qc') then
    if not v_writes then
      raise exception 'projects.write moves the flow' using errcode = '42501';
    end if;
  elsif v_edge = 'qc>net_metering' then
    if not app.has_perm('projects.qc.signoff:entity') then
      raise exception 'projects.qc.signoff signs off the QC' using errcode = '42501';
    end if;
  elsif v_edge in ('portal_registration>feasibility', 'feasibility>agreement',
                   'net_metering>dbt_tracking') then
    if not app.has_perm('projects.gate.approve:entity') then
      raise exception 'projects.gate.approve leaves a gated stage' using errcode = '42501';
    end if;
    if not exists (select 1 from public.subsidy_gates g
                    where g.application_id = old.id and g.gate = old.state and g.state = 'approved') then
      raise exception 'the stage''s gate is not approved'
        using errcode = 'check_violation', constraint = 'subsidy_gate_open';
    end if;
  else
    raise exception 'the subsidy flow has no move %', v_edge
      using errcode = 'check_violation', constraint = 'subsidy_stage_move';
  end if;
  if (v_edge = 'survey>load_enhancement' and not new.load_enhancement_required)
     or (v_edge = 'survey>portal_registration' and new.load_enhancement_required) then
    raise exception 'the survey decides whether the load is increased first'
      using errcode = 'check_violation', constraint = 'subsidy_load_decided';
  end if;
  -- Every move guarded by the stage's documents, the gated ones included, asks them again.
  if v_edge in ('survey>load_enhancement', 'survey>portal_registration',
                'load_enhancement>portal_registration', 'portal_registration>feasibility',
                'feasibility>agreement', 'agreement>material', 'installation>qc',
                'qc>net_metering', 'net_metering>dbt_tracking')
     and exists (select 1 from app.project_missing_documents(old.project_id, old.state)) then
    raise exception 'the stage''s mandatory documents are not filed'
      using errcode = 'check_violation', constraint = 'subsidy_documents_missing';
  end if;
  -- The order's solar modules: at least one, every one DCR (dcrRule(), question 5 (a)); then each
  -- serial that went out (J8).
  if v_edge = 'material>installation' then
    if not exists (select 1 from app.subsidy_module_lines(old.project_id) m where m.qty > 0) then
      raise exception 'the order has no solar modules'
        using errcode = 'check_violation', constraint = 'subsidy_modules_missing';
    end if;
    if exists (select 1 from app.subsidy_module_lines(old.project_id) m
                where m.qty > 0 and not m.is_dcr) then
      raise exception 'a solar module of the order is not DCR'
        using errcode = 'check_violation', constraint = 'subsidy_modules_not_dcr';
    end if;
    -- J8: every solar module serial that went out on the order's departed and delivered
    -- dispatches is DCR-valid, and at least one went out (app.dcr_project_check()).
    if pg_catalog.jsonb_array_length(app.dcr_project_check(old.project_id) -> 'problems') > 0 then
      raise exception 'a solar module serial of the project is not DCR-valid'
        using errcode = 'check_violation', constraint = 'dcr_serials_unvalidated';
    end if;
  end if;
  if v_edge = 'feasibility>agreement' then
    if new.sanctioned_load_kw is null then
      raise exception 'the sanctioned load is not recorded'
        using errcode = 'check_violation', constraint = 'sanctioned_load_missing';
    end if;
    new.sanctioned_load_locked_at := pg_catalog.now();
  end if;
  return new;
end
$$;
