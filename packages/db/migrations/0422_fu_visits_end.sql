-- A project's end cancels its visits still to come (docs/03-roadmap-appendix/phase4.md §7.2), and a
-- visit booked at the same moment is never left behind.

-- 1. app.hold_visit_project(company, project): holds the project's row until the transaction ends,
--    against its end and its hold (both lock it for update) and never against another visit's
--    save, so the state a visit's command reads next stands until its visit is saved. For whoever
--    schedules visits in the company, the Orchestrator included: row security lets a caller lock
--    only a row they may change, and a scheduler need not write projects. Answers nothing.
create or replace function app.hold_visit_project(p_entity smallint, p_project uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  perform 1 from public.projects p
   where p.id = p_project and p.entity_id = p_entity
     for share;
end
$$;
--> statement-breakpoint
revoke execute on function app.hold_visit_project(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.hold_visit_project(smallint, uuid) to app_user;
--> statement-breakpoint

-- 2. app.cancel_visits_of_ended_project(company, project): cancels the project's visits proposed or
--    confirmed that start after its end and after now, with the reason its state gives
--    (`project_cancelled`, `project_completed`), and answers each as it stood before. For whoever
--    ended it, in the same transaction: a person with projects.write for the company, or the
--    platform (projects.draft) for a project cancelled with its order. A project still going on is
--    refused. A visit whose time has come stays, so it can still be recorded done.
create or replace function app.cancel_visits_of_ended_project(p_entity smallint, p_project uuid)
  returns table (slot_id uuid, state_before text, starts_at timestamptz, confirmed_at timestamptz,
                 confirmed_by uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_person boolean := app.request_is_person() and app.has_perm('projects.write:entity');
  v_project public.projects;
  v_at timestamptz;
begin
  if app.user_id() is null or not (v_person or app.has_perm('projects.draft:entity')) then
    raise exception 'projects.write for the company, by a person, or projects.draft is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into v_project from public.projects p
   where p.id = p_project and p.entity_id = p_entity
     for update;
  if v_project.id is null then
    raise exception 'the project is outside the request' using errcode = '42501';
  end if;
  if v_project.state not in ('completed', 'cancelled')
     or (not v_person
         and (v_project.state <> 'cancelled'
              or not exists (select 1 from public.sales_orders so
                              where so.id = v_project.sales_order_id and so.state = 'cancelled'))) then
    raise exception 'the project has not ended'
      using errcode = 'check_violation', constraint = 'project_not_ended';
  end if;
  v_at := greatest(v_project.state_changed_at, pg_catalog.now());
  -- Held first, so a visit a person is changing at this moment is read as they left it.
  perform 1 from public.schedule_slots s
   where s.project_id = v_project.id and s.entity_id = v_project.entity_id
   order by s.id
     for update;
  return query
    with due as (
      select s.id, s.state, s.starts_at, s.confirmed_at, s.confirmed_by
        from public.schedule_slots s
       where s.project_id = v_project.id and s.entity_id = v_project.entity_id
         and s.state in ('proposed', 'confirmed') and s.starts_at > v_at
    ), cancelled as (
      update public.schedule_slots s
         set state = 'cancelled', state_changed_at = v_at,
             cancel_reason = 'project_' || v_project.state,
             confirmed_at = null, confirmed_by = null, updated_by = app.user_id()
        from due d
       where s.id = d.id
      returning s.id
    )
    select d.id, d.state, d.starts_at, d.confirmed_at, d.confirmed_by
      from due d
      join cancelled c on c.id = d.id
     order by d.starts_at, d.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.cancel_visits_of_ended_project(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.cancel_visits_of_ended_project(smallint, uuid) to app_user;
--> statement-breakpoint

-- 3. The visits' guard, with that cancellation let through; every other line, its grants and its
--    trigger stay as they are.
create or replace function app.schedule_slots_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- The end of a project cancels its visits still to come (app.cancel_visits_of_ended_project()):
    -- whoever may end it, for the reason its state gives, and nothing else of the visit changes.
    if new.state = 'cancelled' and old.state in ('proposed', 'confirmed')
       and ((app.request_is_person() and app.has_perm('projects.write:entity'))
            or app.has_perm('projects.draft:entity'))
       and exists (select 1 from public.projects p
                    where p.id = old.project_id and p.entity_id = old.entity_id
                      and p.state in ('completed', 'cancelled')
                      and new.cancel_reason = 'project_' || p.state
                      and old.starts_at > p.state_changed_at)
       and new.confirmed_at is null and new.confirmed_by is null
       and (new.id, new.entity_id, new.project_id, new.milestone_id, new.subsidy_stage,
            new.engineer_id, new.crew_id, new.starts_at, new.ends_at, new.travel_min,
            new.proposed_by, new.done_at, new.done_by, new.done_note, new.override_reason,
            new.created_at, new.created_by)
           is not distinct from
           (old.id, old.entity_id, old.project_id, old.milestone_id, old.subsidy_stage,
            old.engineer_id, old.crew_id, old.starts_at, old.ends_at, old.travel_min,
            old.proposed_by, old.done_at, old.done_by, old.done_note, old.override_reason,
            old.created_at, old.created_by) then
      return new;
    end if;
    if not app.request_is_person() then
      raise exception 'only a person changes a visit; an agent only proposes'
        using errcode = 'insufficient_privilege';
    end if;
    if new.state = 'confirmed' and old.state <> 'confirmed'
       and new.confirmed_by is distinct from app.user_id() then
      raise exception 'a visit is confirmed by the person confirming it'
        using errcode = 'insufficient_privilege';
    end if;
    if not app.has_perm('projects.schedule.write:entity') then
      if old.state <> 'confirmed' or new.state <> 'done'
         or new.done_by is distinct from app.user_id()
         or (new.entity_id, new.project_id, new.milestone_id, new.subsidy_stage, new.engineer_id,
             new.crew_id,
             new.starts_at, new.ends_at, new.travel_min, new.proposed_by, new.confirmed_at,
             new.confirmed_by, new.cancel_reason, new.override_reason)
            is distinct from
            (old.entity_id, old.project_id, old.milestone_id, old.subsidy_stage, old.engineer_id,
             old.crew_id,
             old.starts_at, old.ends_at, old.travel_min, old.proposed_by, old.confirmed_at,
             old.confirmed_by, old.cancel_reason, old.override_reason) then
        raise exception 'the person on a visit only records it done'
          using errcode = 'insufficient_privilege';
      end if;
      return new;
    end if;
  end if;
  if tg_op = 'INSERT'
     or (new.project_id, new.milestone_id, new.subsidy_stage)
        is distinct from (old.project_id, old.milestone_id, old.subsidy_stage) then
    if new.milestone_id is not null
       and not exists (select 1 from public.project_milestones m
                        where m.id = new.milestone_id and m.project_id = new.project_id) then
      raise exception 'the step is of another project'
        using errcode = 'check_violation', constraint = 'schedule_slot_milestone_outside';
    end if;
    if new.subsidy_stage is not null
       and not exists (select 1 from public.subsidy_applications a
                        where a.project_id = new.project_id and a.entity_id = new.entity_id) then
      raise exception 'only a PM Surya Ghar project has stages to visit'
        using errcode = 'check_violation', constraint = 'schedule_slot_stage_outside';
    end if;
  end if;
  if new.engineer_id is not null
     and (tg_op = 'INSERT' or new.engineer_id is distinct from old.engineer_id)
     and not exists (select 1 from public.user_entity_roles r
                      where r.user_id = new.engineer_id and r.entity_id = new.entity_id) then
    raise exception 'the engineer is not of the company'
      using errcode = 'check_violation', constraint = 'schedule_slot_person_outside';
  end if;
  if new.crew_id is not null
     and (tg_op = 'INSERT' or new.crew_id is distinct from old.crew_id)
     and exists (select 1 from public.crews c
                  where c.id = new.crew_id and c.archived_at is not null) then
    raise exception 'the crew is archived'
      using errcode = 'check_violation', constraint = 'schedule_slot_crew_archived';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 4. The customer's pick, with the project held before the last look at it; every other line and its
--    grants stay as they are.
create or replace function app.visit_offer_choose(p_offer uuid, p_slot uuid, p_travel_min integer,
                                                  p_expected text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_offer public.visit_offers;
  v_batch uuid;
begin
  if v_actor is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  select o.batch_id into v_batch from public.visit_offers o
   where o.id = p_offer and o.thread_id = app.agent_thread_id()
     and o.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_batch is null then
    raise exception 'the offer is not of the chat'
      using errcode = 'check_violation', constraint = 'visit_offer_missing';
  end if;
  -- Every time of the offer, so two picks of different places wait for each other.
  perform 1 from public.visit_offers o where o.batch_id = v_batch order by o.id for update;
  select * into v_offer from public.visit_offers o where o.id = p_offer;
  if exists (select 1 from public.visit_offers o
              where o.batch_id = v_batch and o.chosen_at is not null) then
    raise exception 'the offer was already picked'
      using errcode = 'check_violation', constraint = 'visit_offer_taken';
  end if;
  if v_offer.expires_at <= pg_catalog.now() or v_offer.starts_at <= pg_catalog.now() then
    raise exception 'the offer has lapsed'
      using errcode = 'check_violation', constraint = 'visit_offer_lapsed';
  end if;
  if v_offer.action_id is null
     or p_expected is null or p_expected = ''
     or not exists (select 1 from public.whatsapp_messages m
                     where m.thread_id = v_offer.thread_id and m.entity_id = v_offer.entity_id
                       and m.direction = 'outbound'
                       and m.drafted_by_agent_action_id = v_offer.action_id
                       and m.status not in ('failed', 'refused')
                       and pg_catalog.strpos(m.body_masked, p_expected) > 0) then
    raise exception 'the offer was not sent to the customer'
      using errcode = 'check_violation', constraint = 'visit_offer_unsent';
  end if;
  -- Held as the visit commands hold it (app.hold_visit_project()), so a project ending at the same
  -- moment either ends first, and the pick is refused here, or waits and cancels this visit.
  perform 1 from public.projects p
   where p.id = v_offer.project_id and p.entity_id = v_offer.entity_id
     for share;
  if not app.visit_project_open(v_offer.project_id, v_offer.milestone_id) then
    raise exception 'the project no longer waits for this visit'
      using errcode = 'check_violation', constraint = 'visit_offer_project_closed';
  end if;
  insert into public.schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id,
                                     starts_at, ends_at, travel_min, state, state_changed_at,
                                     proposed_by, created_by)
  values (p_slot, v_offer.entity_id, v_offer.project_id, v_offer.milestone_id,
          v_offer.engineer_id, null, v_offer.starts_at, v_offer.ends_at, p_travel_min,
          'proposed', pg_catalog.now(), v_actor, v_actor);
  update public.visit_offers set chosen_at = pg_catalog.now(), slot_id = p_slot
   where id = v_offer.id;
  return p_slot;
end
$$;
