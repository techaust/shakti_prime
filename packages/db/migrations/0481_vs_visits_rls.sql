-- The visit schedule's fix round (docs/runs/phase7/vs-visits.md, the review of 25-12-2026):
-- 1. who can go on no visit any more; 2. the assistant offers only people who can; 3. whether the
-- customer hears of a visit booked or moved, asked before it is saved; 4. who changed a booked visit
-- last; 5. the people whose visit became somebody else's, or theirs with their crew; 6. the visits
-- that leave approved later falls on.

-- 1. app.people_not_going(company, people): of the people named, those who go on no visit of the
--    company, and why: `left` (they hold no role there, or their sign-in was closed because they
--    left), or `no_sign_in` (invited and not in yet, or stopped for now). For whoever books its
--    visits, reads its projects or gives them people. It says the ids it was given, and nothing else
--    of anybody.
create function app.people_not_going(p_entity smallint, p_people uuid[])
  returns table (person_id uuid, why text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')
             or app.has_perm('projects.write:entity')) then
    raise exception 'projects.schedule.write, projects.read or projects.write for the company is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_people), 0) > 5000 then
    raise exception 'at most 5000 people' using errcode = '22023';
  end if;
  return query
    select distinct x.id,
           case when exists (select 1 from public.users u
                              where u.id = x.id and u.status in ('invited', 'suspended'))
                 and exists (select 1 from public.user_entity_roles r
                              where r.user_id = x.id and r.entity_id = p_entity)
                then 'no_sign_in' else 'left' end
      from pg_catalog.unnest(p_people) as x(id)
     where not app.notice_recipient_ok(x.id, p_entity)
     order by x.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.people_not_going(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.people_not_going(smallint, uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 2. app.visit_offer_busy(), as it stands, with only the engineers who can go: the assistant offered
--    a customer the free times of somebody who had left.
create or replace function app.visit_offer_busy(p_project uuid, p_from timestamptz,
                                                p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, starts_at timestamptz,
                 ends_at timestamptz, distance_km double precision)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_entity smallint;
  v_lat double precision;
  v_lng double precision;
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days' then
    raise exception 'at most 15 days' using errcode = '22023';
  end if;
  select p.entity_id, cs.lat::double precision, cs.lng::double precision
    into v_entity, v_lat, v_lng
    from app.agent_thread_binding() b
    join public.projects p on p.entity_id = b.entity_id and p.account_id = b.account_id
    left join public.customer_sites cs on cs.id = p.site_id
   where p.id = p_project and p.state = 'active' and b.account_id is not null;
  if v_entity is null then
    raise exception 'the project is not the chat''s customer''s' using errcode = '42501';
  end if;
  return query
    with people as (
      select distinct r.user_id as id
        from public.user_entity_roles r
        join public.roles ro on ro.id = r.role_id
       where r.entity_id = v_entity and ro.key = 'field_engineer'
         and app.notice_recipient_ok(r.user_id, v_entity)
       limit 200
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
    select pp.id, 'engineer'::text, null::uuid, null::timestamptz, null::timestamptz,
           null::double precision
      from people pp
    union all
    -- The great-circle distance, as distanceKm() reckons it, from the project's site; unknown for
    -- another company's visit, or a site without coordinates.
    select sl.person, 'slot'::text, sl.id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) and v_lat is not null and cs.lat is not null
                then 2 * 6371 * asin(least(1, sqrt(
                       power(sin(radians(cs.lat::double precision - v_lat) / 2), 2)
                       + cos(radians(v_lat)) * cos(radians(cs.lat::double precision))
                         * power(sin(radians(cs.lng::double precision - v_lng) / 2), 2))))
           end
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.starts_at, u.ends_at, null::double precision
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from;
end
$$;
--> statement-breakpoint

-- 3. app.visit_booked_check(company, project): what the queue would answer to a visit of the project
--    booked or moved now ('queued', or why the customer would not be told), as
--    app.visit_cancel_check() answers for one cancelled. For a person who books the company's
--    visits. One word, with no number, no name and no time. Null for a project of another company.
create function app.visit_booked_check(p_entity smallint, p_project uuid)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_template public.whatsapp_templates;
  v_outcome text;
begin
  if app.user_id() is null or not app.request_is_person()
     or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write for the company, by a person, is required'
      using errcode = '42501';
  end if;
  select p.account_id into v_account
    from public.projects p
   where p.id = p_project and p.entity_id = p_entity
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_account is null then
    return null;
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_booked');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  select r.outcome into v_outcome
    from app.whatsapp_customer_chat(p_entity, v_account, null, false) r;
  return v_outcome;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_booked_check(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_booked_check(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. app.visit_booked_by(company, visit, start): who booked or moved a confirmed visit last, while it
--    still stands for that start: whom the worker asks to call a customer WhatsApp did not tell.
--    Nothing for a visit moved, cancelled or done since, whose own event speaks.
create function app.visit_booked_by(p_entity smallint, p_slot uuid, p_starts timestamptz)
  returns table (changed_by uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select coalesce(s.updated_by, s.confirmed_by)
      from public.schedule_slots s
     where s.id = p_slot and s.entity_id = p_entity
       and s.state = 'confirmed' and s.starts_at = p_starts;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_booked_by(smallint, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_booked_by(smallint, uuid, timestamptz) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.notice_visit_change_people(company, visit, left, joined, start, event): of the people a
--    confirmed visit was taken from, those who are not on it now; of those who joined it, those who
--    are while it stands confirmed for that start, but whoever was told of the visit since that
--    event: its booking, when it was handled only then, tells everybody on it. Only people of the
--    company who may get a notice.
create function app.notice_visit_change_people(p_entity smallint, p_slot uuid, p_left uuid[],
                                               p_joined uuid[], p_starts timestamptz,
                                               p_event uuid)
  returns table (user_id uuid, project_id uuid, goes boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    with visit as (
      select s.project_id, s.engineer_id, s.crew_id, s.entity_id,
             s.state = 'confirmed' and s.starts_at = p_starts as stands
        from public.schedule_slots s
       where s.id = p_slot and s.entity_id = p_entity
    ), named as (
      select x.id, false as goes from pg_catalog.unnest(p_left) as x(id)
      union
      select x.id, true from pg_catalog.unnest(p_joined) as x(id)
    ), told as (
      select n.id, n.goes, v.project_id, v.stands,
             v.engineer_id is not distinct from n.id
             or exists (select 1 from public.crew_members cm
                         where cm.crew_id = v.crew_id and cm.entity_id = v.entity_id
                           and cm.person_id = n.id) as on_it
        from named n cross join visit v)
    select t.id, t.project_id, t.goes
      from told t
     where t.goes = t.on_it and (t.stands or not t.goes)
       and app.notice_recipient_ok(t.id, p_entity)
       and not (t.goes and exists (
             select 1
               from public.outbox_events o
               join public.notifications n on n.user_id = t.id and n.created_at >= o.created_at
              where o.id = p_event and n.type = 'visit_assigned'
                and pg_catalog.starts_with(n.dedupe_key, 'visit_assigned:' || p_slot::text || ':')))
     order by t.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_visit_change_people(smallint, uuid, uuid[], uuid[], timestamptz, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_visit_change_people(smallint, uuid, uuid[], uuid[], timestamptz, uuid) to app_user;
--> statement-breakpoint

-- 6. app.visits_of_leave(company, times away): the company's visits still to come, kept or confirmed,
--    of the person of each approved leave named, by name or in their crew, that it falls on. For
--    the platform's worker that writes the leave (projects.unavailability.process). Another
--    company's visits are not among them: the leave is this company's.
create function app.visits_of_leave(p_entity smallint, p_away uuid[])
  returns table (away_id uuid, slot_id uuid, project_id uuid, starts_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('projects.unavailability.process:entity') then
    raise exception 'projects.unavailability.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select u.id, s.id, s.project_id, s.starts_at
      from public.unavailability u
      join public.schedule_slots s on s.entity_id = u.entity_id
     where u.id = any (p_away) and u.entity_id = p_entity and u.leave_request_id is not null
       and s.state in ('proposed', 'confirmed') and s.starts_at > pg_catalog.now()
       and s.starts_at < u.ends_at and s.ends_at > u.starts_at
       and (s.engineer_id = u.person_id
            or exists (select 1 from public.crew_members cm
                        where cm.crew_id = s.crew_id and cm.entity_id = s.entity_id
                          and cm.person_id = u.person_id))
     order by s.starts_at, s.id, u.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visits_of_leave(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visits_of_leave(smallint, uuid[]) to app_user;
