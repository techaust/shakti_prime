-- J3's completeness check (app.documents_missing(), last written with F3's site photos) answered
-- whoever held projects.read or projects.write at any scope for any project id, so a person on
-- their own projects alone could learn which kinds of paper a colleague's customer had not given.
-- Now a project it is given must be of the company and the customer named, for every caller, and a
-- caller without documents.read over the customer must read it, as app.project_missing_documents()
-- asks before it calls this: a step's guard and a subsidy stage's answer as before. projects.write
-- alone opens nothing. A call that names no company is refused too: its right was null, and a null
-- raised nothing (SECURITY §4). Every other line, the signature, the owner and the grants stand.
create or replace function app.documents_missing(
  p_entity_id smallint, p_account_id uuid, p_project_id uuid, p_flow text, p_step_key text
) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  -- A customer's documents are asked with documents.read over the customer: the whole company, or
  -- own as the customer's owner. A project's step (J1's guard) is asked with its project, by whoever
  -- reads the project: projects.read for the whole company, or own on a project of theirs. A project
  -- named is always one of this company and this customer. One refusal for every reason, so it tells
  -- no project that exists from one that does not.
  -- `is true`: a call that names no company has no right to decide, and is refused like the rest.
  if not ((p_entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
           and (p_project_id is null
                or exists (select 1 from public.projects p
                            where p.id = p_project_id
                              and p.entity_id = p_entity_id
                              and p.account_id = p_account_id))
           and (app.has_perm('documents.read:entity')
                or (app.has_perm('documents.read:own')
                    and exists (select 1 from public.account_entities ae
                                 where ae.account_id = p_account_id
                                   and ae.entity_id = p_entity_id
                                   and ae.owner_id = app.user_id()))
                or (p_project_id is not null
                    and (app.has_perm('projects.read:entity')
                         or (app.has_perm('projects.read:own')
                             and app.project_is_mine(p_project_id)))))) is true) then
    raise exception 'documents_missing needs documents.read over the customer, or a project'
      using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select array_agg(r.requirement_key order by r.position, r.requirement_key)
      from public.document_requirements r
     where r.entity_id = p_entity_id
       and r.flow = p_flow
       and r.step_key = p_step_key
       and r.active
       and r.mandatory
       and not exists (
         select 1 from public.documents d
          where d.entity_id = p_entity_id
            and d.account_id = p_account_id
            and d.unfiled_at is null
            and d.requirement_key = r.requirement_key
            and d.kind = any (r.accepted_kinds)
            and (d.project_id is null or d.project_id = p_project_id))
       -- F3: the site photos taken with the project's survey, each while its file stands.
       and not (r.requirement_key = 'site_photos'
                and p_project_id is not null
                and exists (select 1 from public.survey_photos sp
                              join public.files f on f.id = sp.file_id
                             where sp.project_id = p_project_id
                               and sp.entity_id = p_entity_id
                               and sp.requirement_code = 'site_photos'
                               and sp.removed_at is null
                               and f.status not in ('pending', 'rejected')
                               and f.deleted_at is null))), '{}'::text[]);
end
$$;
