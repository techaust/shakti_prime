-- HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 point 10, DATABASE
-- §4.1): the check before a sheet is made says all that may still change it, so
-- app.salary_sheet_attendance(company, month_end) answers one kind of fact more:
--    - `leave_asked`: leave asked for on days of the month that nobody has answered, by its person
--      alone. Accounts reads no leave, so it is told that something waits, never which days, what
--      kind of leave or why.
-- The rest of the body, its caller check and its grants are as they were.
create or replace function app.salary_sheet_attendance(p_entity smallint, p_month_end date)
  returns table (kind text, id uuid, employee_id uuid, at timestamptz, event_type text,
                 needs_review boolean, decision text, on_date date, check_in_at timestamptz,
                 check_out_at timestamptz, decided_at timestamptz, from_date date, to_date date,
                 is_paid boolean)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := ((p_month_end + 1) - interval '1 month')::date;
  v_people uuid[];
begin
  perform app.salary_sheet_caller(p_entity);
  select coalesce(pg_catalog.array_agg(p.id), '{}'::uuid[]) into v_people
    from app.salary_sheet_month_people(p_entity, p_month_end) p
   where p.employed;
  return query
    select 'check_in'::text, ev.id, ev.employee_id, ev.occurred_at, ev.type, ev.needs_review,
           rv.decision, null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           null::date, null::date, null::boolean
      from public.attendance_events ev
      left join public.attendance_event_reviews rv on rv.event_id = ev.id
     where ev.employee_id = any (v_people) and ev.entity_id = p_entity
       and ev.occurred_at >= (v_first - 1)::timestamp at time zone 'Asia/Kolkata'
       and ev.occurred_at < (p_month_end + 3)::timestamp at time zone 'Asia/Kolkata'
    union all
    select case r.state when 'approved' then 'regularisation' else 'waiting' end, r.id,
           r.employee_id, null::timestamptz, null::text, null::boolean, null::text, r.on_date,
           case when r.state = 'approved' then r.check_in_at end,
           case when r.state = 'approved' then r.check_out_at end,
           case when r.state = 'approved' then r.decided_at end,
           null::date, null::date, null::boolean
      from public.regularisations r
     where r.employee_id = any (v_people) and r.entity_id = p_entity
       and r.on_date between v_first and p_month_end
       and (r.state = 'requested' or (r.state = 'approved' and r.decided_at is not null))
    union all
    select 'leave'::text, l.id, l.employee_id, null::timestamptz, null::text, null::boolean,
           null::text, null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           greatest(l.from_date, v_first), least(l.to_date, p_month_end), t.is_paid
      from public.leave_requests l
      join public.leave_types t on t.id = l.leave_type_id
     where l.employee_id = any (v_people) and l.entity_id = p_entity
       and l.state = 'approved'
       and l.from_date <= p_month_end and l.to_date >= v_first
    union all
    select 'leave_asked'::text, l.id, l.employee_id, null::timestamptz, null::text, null::boolean,
           null::text, null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           null::date, null::date, null::boolean
      from public.leave_requests l
     where l.employee_id = any (v_people) and l.entity_id = p_entity
       and l.state = 'requested'
       and l.from_date <= p_month_end and l.to_date >= v_first;
end
$$;
