-- J5 review fixes (docs/03-roadmap-appendix/phase4.md §7.2):
-- M1. Crews, crew members and time away are written by a person only, as the visits are after
--     their proposal: the Orchestrator holds projects.schedule.write to propose visits, never to
--     change a crew or record anyone's time away. Each write policy asks app.request_is_person(),
--     and each guard refuses an agent's or the platform's write, a removal included. A write with
--     no request context (the table owner's fixtures and seeds) is left to the policies, which
--     refuse every request role without one.
-- M2. app.schedule_busy() shows another company's time away by its time and company alone, never
--     its kind, as it shows another company's visit without its site.

-- M1: the six write policies.
drop policy crews_insert on crews;
--> statement-breakpoint
create policy crews_insert on crews for insert to app_user with check (
  (select app.has_perm('projects.schedule.write:entity'))
  and (select app.request_is_person())
  and entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id()));
--> statement-breakpoint
drop policy crews_update on crews;
--> statement-breakpoint
create policy crews_update on crews for update to app_user
  using ((select app.has_perm('projects.schedule.write:entity'))
         and (select app.request_is_person())
         and entity_id = any ((select app.entity_ids())::int[]))
  with check ((select app.has_perm('projects.schedule.write:entity'))
              and (select app.request_is_person())
              and entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint
drop policy crew_members_insert on crew_members;
--> statement-breakpoint
create policy crew_members_insert on crew_members for insert to app_user with check (
  (select app.has_perm('projects.schedule.write:entity'))
  and (select app.request_is_person())
  and entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and exists (select 1 from crews c
               where c.id = crew_members.crew_id and c.entity_id = crew_members.entity_id));
--> statement-breakpoint
drop policy crew_members_delete on crew_members;
--> statement-breakpoint
create policy crew_members_delete on crew_members for delete to app_user using (
  (select app.has_perm('projects.schedule.write:entity'))
  and (select app.request_is_person())
  and entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint
drop policy unavailability_insert on unavailability;
--> statement-breakpoint
create policy unavailability_insert on unavailability for insert to app_user with check (
  (select app.has_perm('projects.schedule.write:entity'))
  and (select app.request_is_person())
  and entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id()));
--> statement-breakpoint
drop policy unavailability_delete on unavailability;
--> statement-breakpoint
create policy unavailability_delete on unavailability for delete to app_user using (
  (select app.has_perm('projects.schedule.write:entity'))
  and (select app.request_is_person())
  and entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint

-- M1: the guards, on every write of the three tables. 0261's people-of-the-company checks kept.
create or replace function app.crews_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person changes a crew' using errcode = 'insufficient_privilege';
  end if;
  if (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id)
     and not exists (select 1 from public.user_entity_roles r
                      where r.user_id = new.lead_id and r.entity_id = new.entity_id) then
    raise exception 'a crew is led by a person of its company'
      using errcode = 'check_violation', constraint = 'crew_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.crews_guard() from public, readonly_reporter;
--> statement-breakpoint
drop trigger crews_guard on crews;
--> statement-breakpoint
create trigger crews_guard before insert or update on crews
  for each row execute function app.crews_guard();
--> statement-breakpoint
create or replace function app.crew_members_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person changes a crew' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if not exists (select 1 from public.user_entity_roles r
                  where r.user_id = new.person_id and r.entity_id = new.entity_id) then
    raise exception 'a crew is made of people of its company'
      using errcode = 'check_violation', constraint = 'crew_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.crew_members_guard() from public, readonly_reporter;
--> statement-breakpoint
drop trigger crew_members_guard on crew_members;
--> statement-breakpoint
create trigger crew_members_guard before insert or delete on crew_members
  for each row execute function app.crew_members_guard();
--> statement-breakpoint
create or replace function app.unavailability_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records time away' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if not exists (select 1 from public.user_entity_roles r
                  where r.user_id = new.person_id and r.entity_id = new.entity_id) then
    raise exception 'the person is not of the company'
      using errcode = 'check_violation', constraint = 'unavailability_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.unavailability_guard() from public, readonly_reporter;
--> statement-breakpoint
drop trigger unavailability_guard on unavailability;
--> statement-breakpoint
create trigger unavailability_guard before insert or delete on unavailability
  for each row execute function app.unavailability_guard();
--> statement-breakpoint

-- M2: 0261's body, with another company's time away answered without its kind. Same result type,
--     so replaced in place; its grants stand.
create or replace function app.schedule_busy(p_people uuid[], p_from timestamptz, p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, entity_id smallint,
                 starts_at timestamptz, ends_at timestamptz, lat numeric, lng numeric,
                 away_kind text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')) then
    raise exception 'projects.schedule.write or projects.read for the company is required'
      using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days'
     or coalesce(pg_catalog.cardinality(p_people), 0) > 200 then
    raise exception 'at most 15 days and 200 people' using errcode = '22023';
  end if;
  return query
    with people as (
      select distinct x.id
        from pg_catalog.unnest(p_people) as x(id)
       where exists (select 1 from public.user_entity_roles r
                      where r.user_id = x.id and r.entity_id = any (v_entities))
    ), slots as (
      select pp.id as person, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.schedule_slots s on s.engineer_id = pp.id
       where s.engineer_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
      union all
      select pp.id, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.crew_members cm on cm.person_id = pp.id
        join public.schedule_slots s on s.crew_id = cm.crew_id
       where s.crew_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
    )
    select sl.person, 'slot'::text, sl.id, sl.entity_id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) then cs.lat end,
           case when sl.entity_id = any (v_entities) then cs.lng end,
           null::text
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.entity_id, u.starts_at, u.ends_at, null::numeric,
           null::numeric, case when u.entity_id = any (v_entities) then u.kind end
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from;
end
$$;
