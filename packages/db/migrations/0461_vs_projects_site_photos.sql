-- app.projects_missing_documents() again, with the site photos of a survey counted as filed, as
-- app.documents_missing() counts them.
create or replace function app.projects_missing_documents(p_projects uuid[])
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
