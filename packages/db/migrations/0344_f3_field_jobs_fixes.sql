-- F3's fix round (docs/runs/phase4/f3-field-jobs.md, Review of 02-12-2026).
--
-- 1. A field photo is usable once its upload completed and its checks have not refused it, F4's
--    rule (0318's insert policies, `assertOwnUpload()`): `files.status not in ('pending',
--    'rejected')`. The phone sends each command right after its photo's `complete`, while the
--    file's checks may still be running (`scanning`), so a rule asking for `ready` refused every
--    photo, signature and arrival sent from the field app. The same rule for the two insert
--    policies, app.dispatch_arrive() and (in the code) the commands.
alter policy survey_photos_insert on survey_photos with check (
  entity_id = any ((select app.entity_ids())::int[])
  and added_by = (select app.user_id())
  and removed_at is null
  and exists (select 1 from surveys s
               where s.id = survey_photos.survey_id
                 and s.project_id = survey_photos.project_id
                 and s.state = 'open')
  and exists (select 1 from projects p
               where p.id = survey_photos.project_id
                 and p.state = 'active'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id))))
  and exists (select 1 from files f
               where f.id = survey_photos.file_id
                 and f.entity_id = survey_photos.entity_id
                 and f.purpose = 'survey_photo'
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null
                 and f.created_by = (select app.user_id())));
--> statement-breakpoint
alter policy project_signatures_insert on project_signatures with check (
  entity_id = any ((select app.entity_ids())::int[])
  and recorded_by = (select app.user_id())
  and exists (select 1 from projects p
                join project_milestones m on m.project_id = p.id
               where p.id = project_signatures.project_id
                 and p.entity_id = project_signatures.entity_id
                 and p.state = 'active'
                 and m.id = project_signatures.milestone_id
                 and m.key = 'handover'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id))))
  and exists (select 1 from files f
               where f.id = project_signatures.file_id
                 and f.entity_id = project_signatures.entity_id
                 and f.purpose = 'signature'
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null
                 and f.created_by = (select app.user_id())));
--> statement-breakpoint

--    app.dispatch_arrive() as 0342 has it, with the photo's rule above: the caller's own arrival
--    photo of the company whose upload completed and was not refused. D2's app.dispatch_deliver()
--    (the office's) is unchanged.
create or replace function app.dispatch_arrive(p_id uuid, p_photo uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('inventory.dispatch.arrive:own') then
    raise exception 'inventory.dispatch.arrive is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if not app.has_perm('inventory.dispatch.arrive:entity')
     and not exists (select 1 from public.projects p
                      where p.sales_order_id = v_d.sales_order_id
                        and p.entity_id = v_d.entity_id
                        and p.state <> 'cancelled'
                        and app.project_is_mine(p.id)) then
    perform app.stock_refuse('dispatch_missing');
  end if;
  if v_d.kind <> 'delivery' then
    perform app.stock_refuse('dispatch_arrive_delivery_only');
  end if;
  if v_d.state <> 'in_transit' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if p_photo is null
     or not exists (select 1 from public.files f
                     where f.id = p_photo and f.entity_id = v_d.entity_id
                       and f.purpose = 'arrival_photo'
                       and f.status not in ('pending', 'rejected')
                       and f.deleted_at is null and f.created_by = v_actor) then
    perform app.stock_refuse('arrival_photo_missing');
  end if;
  return app.dispatch_deliver_apply(v_d, p_photo, v_actor);
end
$$;
--> statement-breakpoint

-- 2. J3's completeness check (0293's app.documents_missing(), with 0342's `site_photos` clause):
--    a survey photo counts as a site photo only while its file stands, so one whose checks later
--    refused it (or whose bytes were removed) no longer meets the requirement. Every other line as
--    0293 has it.
create or replace function app.documents_missing(
  p_entity_id smallint, p_account_id uuid, p_project_id uuid, p_flow text, p_step_key text
) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  -- A project's step (J1's guard) is asked with its project; a customer's documents with
  -- documents.read over the customer: the whole company, or own as the customer's owner.
  if not (p_entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
          and (app.has_perm('documents.read:entity')
               or (app.has_perm('documents.read:own')
                   and exists (select 1 from public.account_entities ae
                                where ae.account_id = p_account_id
                                  and ae.entity_id = p_entity_id
                                  and ae.owner_id = app.user_id()))
               or (p_project_id is not null
                   and (app.has_perm('projects.read:own') or app.has_perm('projects.write:own'))))) then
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
--> statement-breakpoint

-- 3. app.slot_assign_people(slot) as 0342 has it, answering the project's whole set of people
--    before and after (`{ before, after }`, each sorted; null for a visit not confirmed) rather
--    than only those added, so the audit row of a confirmed or moved visit records the set as
--    J1's assign does.
drop function app.slot_assign_people(uuid);
--> statement-breakpoint
create function app.slot_assign_people(p_slot uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_slot public.schedule_slots;
  v_before uuid[];
  v_added uuid[];
begin
  if v_actor is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  select * into v_slot from public.schedule_slots s
   where s.id = p_slot and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_slot.state <> 'confirmed' then
    return null;
  end if;
  select coalesce(pg_catalog.array_agg(pa.person_id order by pa.person_id), '{}'::uuid[])
    into v_before
    from public.project_assignments pa
   where pa.project_id = v_slot.project_id;
  with people as (
    select v_slot.engineer_id as person_id where v_slot.engineer_id is not null
    union
    select cm.person_id from public.crew_members cm where cm.crew_id = v_slot.crew_id
  ), added as (
    insert into public.project_assignments (id, entity_id, project_id, person_id, created_by)
    select app.uuid_v7(), v_slot.entity_id, v_slot.project_id, x.person_id, v_actor
      from people x
     order by x.person_id
    on conflict (project_id, person_id) do nothing
    returning person_id
  )
  select coalesce(pg_catalog.array_agg(a.person_id order by a.person_id), '{}'::uuid[]) into v_added
    from added a;
  return pg_catalog.jsonb_build_object(
    'before', pg_catalog.to_jsonb(v_before),
    'after', (select coalesce(pg_catalog.jsonb_agg(x.p order by x.p), '[]'::jsonb)
                from (select pg_catalog.unnest(v_before || v_added) as p) x));
end
$$;
--> statement-breakpoint
revoke execute on function app.slot_assign_people(uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.slot_assign_people(uuid) to app_user;
