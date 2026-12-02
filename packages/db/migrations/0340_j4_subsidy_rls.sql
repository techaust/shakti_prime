-- J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): row
-- security, grants, the guards that hold the two machines' lines on every path, the gate history,
-- and the definers that open a project's flow and read its module lines.
--
-- An application, its gates and their history are read with their project: projects.read for the
-- company, or at `own` scope by the project's owner or a person on it (app.project_is_mine()).
-- They are written by whoever writes the project, and by the holders of projects.gate.approve and
-- projects.qc.signoff for the company, whose moves the guards check edge by edge. No request role
-- inserts an application or a gate: app.open_subsidy_flow() opens a PM Surya Ghar project's flow,
-- for the platform's drafting (projects.draft) and for a Project Manager (projects.write for the
-- company, as a person). Only a person moves either machine.
--
-- The lines the guards hold, whatever the path:
-- * the sanctioned load is locked when feasibility is approved, and never changes afterwards;
-- * a gate is submitted only at its stage with every mandatory document of the stage filed;
-- * a gate is approved or rejected only with projects.gate.approve, approved never by the person
--   who submitted it, rejected only with its reason, which the history keeps;
-- * a gated stage is left only once its gate is approved; QC is signed off only with
--   projects.qc.signoff.

-- 1. subsidy_applications
create trigger set_updated_at before update on subsidy_applications
  for each row execute function app.set_updated_at();
--> statement-breakpoint
alter table subsidy_applications enable row level security;
--> statement-breakpoint
alter table subsidy_applications force row level security;
--> statement-breakpoint
create policy subsidy_applications_read on subsidy_applications for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
create policy subsidy_applications_update on subsidy_applications for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and ((select app.has_perm('projects.write:entity'))
              or (select app.has_perm('projects.gate.approve:entity'))
              or (select app.has_perm('projects.qc.signoff:entity'))
              or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and ((select app.has_perm('projects.write:entity'))
                   or (select app.has_perm('projects.gate.approve:entity'))
                   or (select app.has_perm('projects.qc.signoff:entity'))
                   or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint

-- 2. The application's guard: the `project_surya_ghar` machine's edges with the permissions the
--    commands ask, and the facts the database holds (documents filed, the stage's gate approved,
--    the load recorded, the order's panels DCR), the load frozen while feasibility is under review
--    and locked when it is approved, the portal's dates never after today in India, and nothing
--    changed after the flow ended. The command fires the machine first and names the refusal; this
--    holds the same line for any other path.
create or replace function app.subsidy_applications_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_writes boolean;
  v_edge text;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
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
  -- projects.subsidy.application.update asks; an approver or a QC signer alone changes none.
  if (new.portal_application_no, new.consumer_no, new.discom, new.sanctioned_load_kw,
      new.load_enhancement_required, new.registered_on, new.feasibility_approved_on,
      new.net_meter_installed_on, new.inspected_on)
     is distinct from
     (old.portal_application_no, old.consumer_no, old.discom, old.sanctioned_load_kw,
      old.load_enhancement_required, old.registered_on, old.feasibility_approved_on,
      old.net_meter_installed_on, old.inspected_on)
     and not v_writes then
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
  -- The order's solar modules: at least one, every one DCR (dcrRule(), question 5 (a)), until
  -- J8 checks each serial.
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
--> statement-breakpoint
revoke execute on function app.subsidy_applications_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger subsidy_applications_guard before update on subsidy_applications
  for each row execute function app.subsidy_applications_guard();
--> statement-breakpoint

-- 3. subsidy_gates: read with the project; moved by whoever writes the project (submit,
--    resubmit) and by the company's approvers (approve, reject).
create trigger set_updated_at before update on subsidy_gates
  for each row execute function app.set_updated_at();
--> statement-breakpoint
alter table subsidy_gates enable row level security;
--> statement-breakpoint
alter table subsidy_gates force row level security;
--> statement-breakpoint
create policy subsidy_gates_read on subsidy_gates for select to app_user, app_reader using (
  exists (select 1 from projects p where p.id = subsidy_gates.project_id));
--> statement-breakpoint
create policy subsidy_gates_update on subsidy_gates for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and ((select app.has_perm('projects.write:entity'))
              or (select app.has_perm('projects.gate.approve:entity'))
              or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and ((select app.has_perm('projects.write:entity'))
                   or (select app.has_perm('projects.gate.approve:entity'))
                   or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint

-- 4. The gate's guard: the `subsidy_gate` machine's edges, each only at the gate's stage. A
--    submission is the caller's own, with the stage's mandatory documents filed; a decision is the
--    caller's own, with projects.gate.approve, and an approval never by the person who submitted.
create or replace function app.subsidy_gates_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_stage text;
  v_edge text;
begin
  if not app.request_is_person() then
    raise exception 'only a person moves a subsidy gate' using errcode = '42501';
  end if;
  v_edge := old.state || '>' || new.state;
  if new.state is not distinct from old.state then
    if (new.submitted_at, new.submitted_by, new.decided_at, new.decided_by, new.rejection_reason)
       is distinct from
       (old.submitted_at, old.submitted_by, old.decided_at, old.decided_by, old.rejection_reason) then
      raise exception 'a gate changes only by a move' using errcode = '42501';
    end if;
    return new;
  end if;
  select a.state into v_stage from public.subsidy_applications a where a.id = old.application_id;
  if v_stage is distinct from old.gate then
    raise exception 'the project is not at this gate''s stage'
      using errcode = 'check_violation', constraint = 'subsidy_gate_not_at_stage';
  end if;
  if v_edge in ('pending>submitted', 'rejected>submitted') then
    if not (app.has_perm('projects.write:entity')
            or (app.has_perm('projects.write:own') and app.project_is_mine(old.project_id))) then
      raise exception 'projects.write submits a gate' using errcode = '42501';
    end if;
    if new.submitted_by is distinct from app.user_id() then
      raise exception 'a gate is submitted by the person submitting it' using errcode = '42501';
    end if;
    if exists (select 1 from app.project_missing_documents(old.project_id, old.gate)) then
      raise exception 'the gate''s mandatory documents are not filed'
        using errcode = 'check_violation', constraint = 'subsidy_documents_missing';
    end if;
  elsif v_edge in ('submitted>approved', 'submitted>rejected') then
    if not app.has_perm('projects.gate.approve:entity') then
      raise exception 'projects.gate.approve decides a gate' using errcode = '42501';
    end if;
    if new.decided_by is distinct from app.user_id()
       or (new.submitted_at, new.submitted_by) is distinct from (old.submitted_at, old.submitted_by) then
      raise exception 'a gate is decided by the person deciding it' using errcode = '42501';
    end if;
    if new.state = 'approved' and new.decided_by = old.submitted_by then
      raise exception 'the person who submitted a gate does not approve it'
        using errcode = 'check_violation', constraint = 'subsidy_gate_own_submission';
    end if;
    -- An approval asks the stage's mandatory documents again: one unfiled since the gate was
    -- sent stops it.
    if new.state = 'approved'
       and exists (select 1 from app.project_missing_documents(old.project_id, old.gate)) then
      raise exception 'the gate''s mandatory documents are not filed'
        using errcode = 'check_violation', constraint = 'subsidy_documents_missing';
    end if;
  else
    raise exception 'a subsidy gate has no move %', v_edge
      using errcode = 'check_violation', constraint = 'subsidy_gate_move';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.subsidy_gates_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger subsidy_gates_guard before update on subsidy_gates
  for each row execute function app.subsidy_gates_guard();
--> statement-breakpoint

-- 5. The history: every move of a gate, with who, when and a rejection's reason. Written here
--    only, so no path moves a gate without it; append-only.
create or replace function app.subsidy_gates_history() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state,
                                          to_state, reason, actor_id)
  values (app.uuid_v7(), new.entity_id, new.id, new.project_id,
          case when new.state = 'submitted' and old.state = 'rejected' then 'resubmit'
               when new.state = 'submitted' then 'submit'
               when new.state = 'approved' then 'approve'
               else 'reject' end,
          old.state, new.state,
          case when new.state = 'rejected' then new.rejection_reason end,
          app.user_id());
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.subsidy_gates_history() from public, readonly_reporter;
--> statement-breakpoint
create trigger subsidy_gates_history after update of state on subsidy_gates
  for each row when (new.state is distinct from old.state)
  execute function app.subsidy_gates_history();
--> statement-breakpoint
alter table subsidy_gate_events enable row level security;
--> statement-breakpoint
alter table subsidy_gate_events force row level security;
--> statement-breakpoint
create policy subsidy_gate_events_read on subsidy_gate_events for select to app_user, app_reader using (
  exists (select 1 from projects p where p.id = subsidy_gate_events.project_id));
--> statement-breakpoint
create trigger subsidy_gate_events_append_only before update or delete on subsidy_gate_events
  for each row execute function app.raise_append_only();
--> statement-breakpoint

-- 6. Grants: an application changes in its stage, the portal's facts and the load; a gate in its
--    state and decision; the history is only read.
revoke all on subsidy_applications, subsidy_gates, subsidy_gate_events
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on subsidy_applications, subsidy_gates, subsidy_gate_events to app_user, app_reader;
--> statement-breakpoint
grant update (state, state_changed_at, load_enhancement_required, portal_application_no, consumer_no,
              discom, sanctioned_load_kw, registered_on, feasibility_approved_on,
              net_meter_installed_on, inspected_on, subsidy_credited_on, cancel_reason, updated_at,
              updated_by)
  on subsidy_applications to app_user;
--> statement-breakpoint
grant update (state, state_changed_at, submitted_at, submitted_by, decided_at, decided_by,
              rejection_reason, updated_at)
  on subsidy_gates to app_user;
--> statement-breakpoint

-- 7. Opens a PM Surya Ghar project's flow (the `project_surya_ghar` machine's `create` and its
--    effect `open_gates`): the application at the survey and one pending gate per gated stage, for
--    the platform's drafting (projects.draft) or a Project Manager opening a project drafted
--    before (projects.write for the company, as a person). `false` when the project's flow is
--    open already. A standard project, or one that has ended, gets none.
create or replace function app.open_subsidy_flow(p_project uuid, p_application uuid)
  returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects%rowtype;
begin
  if app.user_id() is null
     or not (app.has_perm('projects.draft:entity')
             or (app.has_perm('projects.write:entity') and app.request_is_person())) then
    raise exception 'projects.draft, or projects.write as a person, is required' using errcode = '42501';
  end if;
  select * into v_project from public.projects p
   where p.id = p_project and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_project.id is null then
    raise exception 'project not found' using errcode = '42501';
  end if;
  if v_project.flow <> 'surya_ghar' then
    raise exception 'a standard project has no subsidy flow'
      using errcode = 'check_violation', constraint = 'subsidy_flow_standard';
  end if;
  if exists (select 1 from public.subsidy_applications a where a.project_id = p_project) then
    return false;
  end if;
  if v_project.state in ('completed', 'cancelled') then
    raise exception 'the project has ended'
      using errcode = 'check_violation', constraint = 'subsidy_flow_closed';
  end if;
  insert into public.subsidy_applications (id, entity_id, project_id, created_by)
  values (p_application, v_project.entity_id, p_project, app.user_id());
  insert into public.subsidy_gates (id, entity_id, application_id, project_id, gate, position)
  select app.uuid_v7(), v_project.entity_id, p_application, p_project, g.gate, g.ord::smallint
    from unnest(array['portal_registration', 'feasibility', 'net_metering']::text[])
         with ordinality as g(gate, ord);
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.open_subsidy_flow(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.open_subsidy_flow(uuid, uuid) to app_user;
--> statement-breakpoint

-- 8. The solar modules of a project's order, with each item's DCR flag and ALMM reference and how
--    many, kit components counted through their kits: what `material.delivered` checks until J8
--    checks each serial (question 5 (a)). A Project Manager reads no order under the order
--    policies, so a definer, for a caller who reads the project.
create or replace function app.subsidy_module_lines(p_project uuid)
  returns table (item_id uuid, is_dcr boolean, almm_ref text, qty numeric)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_order uuid;
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  select p.entity_id, p.sales_order_id into v_entity, v_order
    from public.projects p
   where p.id = p_project
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id));
  if v_order is null then
    raise exception 'project not found' using errcode = '42501';
  end if;
  return query
    select i.id, i.is_dcr, i.almm_ref, pg_catalog.sum(x.qty)
      from (select l.item_id, l.qty
              from public.sales_order_lines l
             where l.sales_order_id = v_order and l.entity_id = v_entity and l.item_id is not null
            union all
            select c.item_id, l.qty * c.qty
              from public.sales_order_lines l
              join public.kit_components c on c.kit_id = l.kit_id
             where l.sales_order_id = v_order and l.entity_id = v_entity and l.kit_id is not null) x
      join public.items i on i.id = x.item_id
     where i.category = 'solar_module'
     group by i.id, i.is_dcr, i.almm_ref
     order by i.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.subsidy_module_lines(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.subsidy_module_lines(uuid) to app_user;
