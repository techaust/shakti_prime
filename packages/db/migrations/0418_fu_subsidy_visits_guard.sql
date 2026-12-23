-- A PM Surya Ghar project's visit names a stage of its subsidy flow in place of a step
-- (docs/03-roadmap-appendix/phase4.md §7.2). The visits' guard, as J5 wrote it, with the stage held
-- as the step is: only a project with a subsidy flow has one, and the person on a visit never
-- changes it. Its grants and its trigger stay as they are; no update of the stage is granted.
create or replace function app.schedule_slots_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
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
