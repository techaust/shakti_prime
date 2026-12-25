-- What the project screens read and record beside today's (docs/runs/phase7/vs-projects.md): the
-- day a gate's papers were handed in, held by the gates' guard; the papers missing at the current
-- step of many projects at once, and whether their goods have left, through two definers for the
-- project's own readers; and the village in the search for projects.

-- 1. app.subsidy_gates_guard(), as it stands, with the day the papers were handed in
--    (subsidy_gates.handed_in_on): given only with a submission, never after today in India, and
--    changed by no decision and by no update of its own.
create or replace function app.subsidy_gates_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_stage text;
  v_edge text;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
begin
  if not app.request_is_person() then
    raise exception 'only a person moves a subsidy gate' using errcode = '42501';
  end if;
  v_edge := old.state || '>' || new.state;
  if new.state is not distinct from old.state then
    if (new.submitted_at, new.submitted_by, new.handed_in_on, new.decided_at, new.decided_by,
        new.rejection_reason)
       is distinct from
       (old.submitted_at, old.submitted_by, old.handed_in_on, old.decided_at, old.decided_by,
        old.rejection_reason) then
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
    -- The day the papers were handed in: as given with this submission, never after today in India.
    if new.handed_in_on > v_today then
      raise exception 'the papers were handed in after today'
        using errcode = 'check_violation', constraint = 'subsidy_date_in_future';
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
       or (new.submitted_at, new.submitted_by, new.handed_in_on)
          is distinct from (old.submitted_at, old.submitted_by, old.handed_in_on) then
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
grant update (handed_in_on) on subsidy_gates to app_user;
--> statement-breakpoint

-- 2. app.projects_missing_documents(projects): the mandatory documents not filed yet at each
--    project's current step (its first open step, or the stage of its subsidy flow), for the
--    projects named that the caller reads (projects.read for the company, or a project they own or
--    are on). It answers what app.project_missing_documents() answers for that step, by the same
--    rule: a document of the project, or of the customer and of no project, of an accepted kind,
--    filed and not taken off; one the caller may not open still counts. A project with nothing
--    missing, with no step left, or that the caller does not read has no row. Requirement keys only,
--    never a document.
create function app.projects_missing_documents(p_projects uuid[])
  returns table (project_id uuid, step_key text, missing text[])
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
    with asked as materialized (
      select p.id, p.entity_id, p.account_id, p.flow,
             case p.flow
               when 'surya_ghar' then
                 (select a.state from public.subsidy_applications a where a.project_id = p.id)
               else (select m.key from public.project_milestones m
                      where m.project_id = p.id and m.state = 'open'
                      order by m.position limit 1)
             end as step
        from public.projects p
       where p.id = any (p_projects)
         and p.entity_id = any (v_entities)
         and (v_company or app.project_is_mine(p.id))
    )
    select a.id, a.step,
           pg_catalog.array_agg(r.requirement_key order by r.position, r.requirement_key)
      from asked a
      join public.document_requirements r
        on r.entity_id = a.entity_id and r.flow = a.flow and r.step_key = a.step
       and r.active and r.mandatory
     where not exists (
       select 1 from public.documents d
        where d.entity_id = a.entity_id
          and d.account_id = a.account_id
          and d.unfiled_at is null
          and d.requirement_key = r.requirement_key
          and d.kind = any (r.accepted_kinds)
          and (d.project_id is null or d.project_id = a.id))
       -- The site photos taken with the project's survey count, as app.documents_missing() has it.
       and not (r.requirement_key = 'site_photos'
                and exists (select 1 from public.survey_photos sp
                              join public.files f on f.id = sp.file_id
                             where sp.project_id = a.id
                               and sp.entity_id = a.entity_id
                               and sp.requirement_code = 'site_photos'
                               and sp.removed_at is null
                               and f.status not in ('pending', 'rejected')
                               and f.deleted_at is null))
     group by a.id, a.step;
end
$$;
--> statement-breakpoint
revoke execute on function app.projects_missing_documents(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.projects_missing_documents(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 3. app.projects_goods(projects): whether the goods of each project named that the caller reads
--    have left the hub: `waiting` while nothing has, or a dispatch of the order is still being made
--    ready; `on_the_way` while one is on the road; `arrived` once every one is delivered. One word a
--    project and nothing else, so a project's reader who reads no dispatch learns no number, hub,
--    vehicle, line or value; the dispatch itself stays under its own policy.
create function app.projects_goods(p_projects uuid[])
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
                  or pg_catalog.bool_or(d.state in ('draft', 'ready')) then 'waiting'
                else 'arrived' end
      from public.projects p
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
revoke execute on function app.projects_goods(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.projects_goods(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 4. app.project_search_ids(), as it stands, with the village of the project's own site as a third
--    text: whoever reads a project reads its village (app.project_customers()), so a match by it
--    tells no more. The villages are found through the indexes that the customers' search uses.
create or replace function app.project_search_ids(p_text text, p_similarity real, p_max integer)
returns setof uuid
language plpgsql security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set random_page_cost = 1.1
rows 20
as $$
declare
  v_user uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_mine boolean := not app.has_perm('projects.read:entity');
  v_want integer := least(greatest(coalesce(p_max, 0), 1), 200);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
  v_lower text := pg_catalog.lower(v_text);
  v_numbers boolean := pg_catalog.char_length(v_text) >= 3;
  v_threshold text := coalesce(nullif(
    pg_catalog.current_setting('pg_trgm.word_similarity_threshold', true), ''), '0.6');
  v_starts text;
  v_contains text;
  v_levels real[];
  v_last boolean;
  v_found integer;
  v_ids uuid[];
begin
  if v_user is null or not app.request_is_person() or not app.has_perm('projects.read:own') then
    raise exception 'a person with projects.read is required'
      using errcode = 'insufficient_privilege';
  end if;
  if pg_catalog.char_length(v_text) < 2 then
    return;
  end if;
  v_starts := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    v_lower, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_contains := '%' || v_starts;
  v_levels := case when v_mine or p_similarity is null then array[p_similarity]
                   else array[0.9, 0.7, 0.55, p_similarity]::real[] end;

  for i in 1 .. pg_catalog.cardinality(v_levels) loop
    v_last := i = pg_catalog.cardinality(v_levels);
    if p_similarity is not null then
      perform pg_catalog.set_config(
        'pg_trgm.word_similarity_threshold', v_levels[i]::text, true);
    end if;
    with mine as materialized (
      select p.id, p.project_no, a.name, s.village
        from public.projects p join public.accounts a on a.id = p.account_id
        left join public.customer_sites s on s.id = p.site_id
       where v_mine and p.owner_id = v_user
      union
      select p.id, p.project_no, a.name, s.village
        from public.project_assignments pa
        join public.projects p on p.id = pa.project_id
        join public.accounts a on a.id = p.account_id
        left join public.customer_sites s on s.id = p.site_id
       where v_mine and pa.person_id = v_user
    ),
    named as (
      select a.id, a.name from public.accounts a
       where not v_mine and not v_last and pg_catalog.lower(a.name) like v_starts
      union
      select a.id, a.name from public.accounts a
       where not v_mine and v_last and a.name ilike v_contains
      union
      select a.id, a.name from public.accounts a
       where not v_mine and p_similarity is not null and v_text operator(public.<%) a.name
    ),
    sited as (
      select s.id, s.account_id, s.village from public.customer_sites s
       where not v_mine and not v_last and pg_catalog.lower(s.village) like v_starts
      union
      select s.id, s.account_id, s.village from public.customer_sites s
       where not v_mine and v_last and s.village ilike v_contains
      union
      select s.id, s.account_id, s.village from public.customer_sites s
       where not v_mine and p_similarity is not null and v_text operator(public.<%) s.village
    ),
    -- The projects with a matching number, customer or village, each with the text that matched.
    hits as (
      select p.id, p.project_no as text from public.projects p
       where not v_mine and v_numbers and p.project_no ilike v_contains
      union all
      select m.id, m.project_no from mine m where v_numbers and m.project_no ilike v_contains
      union all
      select m.id, m.name from mine m
       where m.name ilike v_contains
          or (p_similarity is not null and v_text operator(public.<%) m.name)
      union all
      select m.id, m.village from mine m
       where m.village ilike v_contains
          or (p_similarity is not null and v_text operator(public.<%) m.village)
      union all
      select p.id, n.name from named n join public.projects p on p.account_id = n.id
      union all
      -- By the customer's projects, which the index on their account finds, then the site itself.
      select p.id, s.village from sited s
        join public.projects p on p.account_id = s.account_id and p.site_id = s.id
    ),
    ranked as (
      select p.id, p.updated_at,
             max(case when pg_catalog.lower(h.text) = v_lower then 4
                      when pg_catalog.lower(h.text) like v_starts then 2 else 0 end
                 + public.word_similarity(v_text, h.text)) as score
        from hits h
        join public.projects p on p.id = h.id
       where p.entity_id = any (v_entities)
         and (not v_mine
           or p.owner_id = v_user
           or exists (select 1 from public.project_assignments pa
                       where pa.project_id = p.id and pa.person_id = v_user))
       group by p.id, p.updated_at
    )
    -- A pass is enough when the projects wanted all score at its level or above: a number that
    -- only holds the text may score below a name a wider pass would find.
    select (select pg_catalog.count(*) from ranked k where k.score >= v_levels[i]),
           array(select k.id from ranked k
                  order by k.score desc, k.updated_at desc, k.id desc
                  limit v_want)
      into v_found, v_ids;
    exit when v_found >= v_want;
  end loop;
  if p_similarity is not null then
    perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_threshold, true);
  end if;

  return query select x.id from pg_catalog.unnest(v_ids) with ordinality as x(id, n) order by x.n;
end
$$;
