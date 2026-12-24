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
