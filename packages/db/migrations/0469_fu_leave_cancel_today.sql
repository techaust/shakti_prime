-- Leave under way, after the check of its fixes (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE
-- §4.1, SECURITY §3.2): whoever books visits is told approved leave from today on by every read,
-- also of leave that began before today. The person reads their own time away as it stands, and HR
-- and the approvers read the leave itself.

-- 1. When people are busy, the latest body with one bound more: a window that ends before today is
--    told of no approved leave, so asking day by day does not find when leave under way began.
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
    select pp.id, 'away'::text, u.id, u.entity_id,
           case when u.leave_request_id is null then u.starts_at
                else greatest(u.starts_at, app.start_of_today()) end,
           u.ends_at, null::numeric,
           null::numeric, case when u.entity_id = any (v_entities) then u.kind end
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from
       and (u.leave_request_id is null
            or (u.ends_at > app.start_of_today() and p_to > app.start_of_today()));
end
$$;
--> statement-breakpoint

-- 2. Approved leave a visit about to be saved meets, the latest body with the same bound.
create or replace function app.leave_meeting_visit(p_entity smallint, p_people uuid[], p_from timestamptz,
                                        p_to timestamptz)
  returns table (person_id uuid, away_kind text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (v_entities)) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '12 hours'
     or coalesce(pg_catalog.cardinality(p_people), 0) > 200 then
    raise exception 'one visit and at most 200 people' using errcode = '22023';
  end if;
  return query
    select distinct on (e.user_id) e.user_id,
           case when r.entity_id = any (v_entities) then 'leave' end
      from public.employees e
      join public.leave_requests r on r.employee_id = e.id and r.entity_id = e.entity_id
     where e.user_id = any (p_people) and r.state = 'approved'
       and exists (select 1 from public.user_entity_roles uer
                    where uer.user_id = e.user_id and uer.entity_id = p_entity)
       and r.from_date::timestamp at time zone 'Asia/Kolkata' < p_to
       and (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
             > greatest(p_from, app.start_of_today())
       and p_to > app.start_of_today()
       and not exists (select 1 from public.unavailability u
                        where u.leave_request_id = r.id and u.person_id = e.user_id
                          and u.starts_at < p_to and u.ends_at > p_from)
     order by e.user_id, (r.entity_id = any (v_entities)) desc;
end
$$;
--> statement-breakpoint

-- 3. Who reads time away: the person all of their own; the company's schedulers what was recorded by
--    hand and approved leave that starts today or later. A row holds the day its leave began, so one
--    that began before today is told to them by the function below alone.
drop policy unavailability_read on unavailability;
--> statement-breakpoint
create policy unavailability_read on unavailability for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (((select app.has_perm('projects.schedule.write:entity'))
        and (leave_request_id is null or starts_at >= (select app.start_of_today())))
       or person_id = (select app.user_id())));
--> statement-breakpoint

-- 4. The approved leave of a company under way since before today, for its schedulers' list of time
--    away: each as if it began today. One stretch lasts at most 90 days (unavailability_time_check),
--    which bounds the probe.
create function app.leave_under_way(p_entity smallint)
  returns table (away_id uuid, person_id uuid, starts_at timestamptz, ends_at timestamptz,
                 created_by uuid, created_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select u.id, u.person_id, app.start_of_today(), u.ends_at, u.created_by, u.created_at
      from public.unavailability u
     where u.entity_id = p_entity and u.leave_request_id is not null
       and u.starts_at >= app.start_of_today() - interval '90 days'
       and u.starts_at < app.start_of_today() and u.ends_at > app.start_of_today()
     order by u.ends_at, u.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.leave_under_way(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.leave_under_way(smallint) to app_user, app_reader;
