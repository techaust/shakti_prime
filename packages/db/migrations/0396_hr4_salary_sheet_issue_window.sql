-- HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1), the review's fixes:
-- app.salary_sheet_issue() as HR4's earlier migration made it, with two changes.
--  * M1: the month's reimbursement runs are read once as one set. The function locks
--    expense_reimbursements in share mode after its advisory lock, so a run FN5 commits while a
--    version is being made cannot be taken by the version without its claims on a line.
--  * L4: a month is closed for its sheet only once every HR2 day window of its last day has ended,
--    from the 2nd of the next month in India, as salarySheetMonthClosed() holds in the domain.
create or replace function app.salary_sheet_issue(p_entity smallint, p_month_end date,
                                                  p_seen integer, p_reason text, p_lines jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_first date;
  v_current integer;
  v_sheet uuid := app.uuid_v7();
  v_count integer;
  v_people integer;
begin
  perform app.salary_sheet_caller(p_entity);
  if p_month_end is null or extract(day from p_month_end + 1) <> 1 then
    raise exception 'a month is named by its last day' using errcode = 'check_violation';
  end if;
  -- Closed once every HR2 day window of its last day has ended: from the 2nd of the next month in
  -- India (salarySheetMonthClosed() in packages/domain/src/hr/salary-sheet.ts).
  if p_month_end + 1 >= (pg_catalog.now() at time zone 'Asia/Kolkata')::date then
    raise exception 'the month''s last day is still open in India'
      using errcode = 'check_violation', constraint = 'salary_sheet_month_open';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' then
    raise exception 'the lines are a list' using errcode = 'check_violation';
  end if;
  v_first := ((p_month_end + 1) - interval '1 month')::date;
  -- One maker of a company's sheets at a time, so its runs and versions are read as they stand.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.salary_sheet_issue'), p_entity);
  -- One set of runs for the whole version: waits for a reimbursement run being made (FN5's
  -- app.expense_reimburse_month()) to commit, then holds new runs back until this version commits,
  -- so the people check, the money check and the runs taken all read the same runs. The issue only
  -- reads the claims, so it cannot deadlock with a run being made.
  lock table public.expense_reimbursements in share mode;
  select coalesce(max(s.version), 0) into v_current
    from public.salary_sheets s where s.entity_id = p_entity and s.month_end = p_month_end;
  if v_current <> coalesce(p_seen, -1) then
    raise exception 'a version of the month was made since'
      using errcode = '40001', constraint = 'salary_sheet_changed';
  end if;
  if exists (select 1 from app.salary_sheet_month_incentives(p_entity, p_month_end) i
              where not exists (select 1 from public.employees e
                                 where e.user_id = i.user_id and e.entity_id = p_entity)) then
    raise exception 'a payee of the month is not on the staff list'
      using errcode = 'check_violation', constraint = 'salary_sheet_payee_not_on_staff';
  end if;

  -- Exactly point 3's people, each once.
  select pg_catalog.jsonb_array_length(p_lines) into v_count;
  select count(*) into v_people from app.salary_sheet_month_people(p_entity, p_month_end);
  if v_count <> v_people
     or v_count <> (select count(distinct (x ->> 'employeeId'))
                      from pg_catalog.jsonb_array_elements(p_lines) x)
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_lines) x
                 where (x ->> 'employeeId') is null
                    or not exists (select 1
                                     from app.salary_sheet_month_people(p_entity, p_month_end) p
                                    where p.id::text = x ->> 'employeeId')) then
    raise exception 'the lines name the month''s people, each once'
      using errcode = '40001', constraint = 'salary_sheet_people_differ';
  end if;

  -- Each line's money equals the ledgers' for that person.
  if exists (
    with l as (
      select x.* from pg_catalog.jsonb_to_recordset(p_lines) as x(
        "employeeId" uuid, "incentiveAmount" numeric, "claimCount" integer,
        "reimbursedAmount" numeric)
    )
    select 1
      from l
      left join (select e.id as employee_id, i.amount
                   from app.salary_sheet_month_incentives(p_entity, p_month_end) i
                   join public.employees e on e.user_id = i.user_id and e.entity_id = p_entity) i
        on i.employee_id = l."employeeId"
      left join (select c.employee_id, count(*)::integer as n, sum(c.total) as total
                   from app.salary_sheet_month_claims(p_entity, p_month_end) c
                  group by c.employee_id) c
        on c.employee_id = l."employeeId"
     where l."incentiveAmount" is distinct from coalesce(i.amount, 0)
        or l."claimCount" is distinct from coalesce(c.n, 0)
        or l."reimbursedAmount" is distinct from coalesce(c.total, 0)) then
    raise exception 'a line''s money differs from the ledgers'
      using errcode = '40001', constraint = 'salary_sheet_money_differs';
  end if;

  insert into public.salary_sheets (id, entity_id, month_end, version, reason, people_count,
                                    created_by)
  values (v_sheet, p_entity, p_month_end, v_current + 1,
          case when v_current = 0 then null else p_reason end, v_count, app.user_id());
  insert into public.salary_sheet_lines
    (id, entity_id, sheet_id, employee_id, name, office, joined_on, left_on, has_shift, employed,
     scheduled_days, days_present, late_days, half_days, absent_days, paid_leave_days,
     unpaid_leave_days, holidays, weekly_off_days, undecided_days, day_off_worked_days,
     extra_minutes, incentive_amount, claim_count, reimbursed_amount)
  select app.uuid_v7(), p_entity, v_sheet, p.id, p.name, p.office,
         case when p.joined_on between v_first and p_month_end then p.joined_on end,
         case when p.left_on between v_first and p_month_end then p.left_on end,
         p.shift_id is not null, p.employed,
         l."scheduledDays", l."daysPresent", l."lateDays", l."halfDays", l."absentDays",
         l."paidLeaveDays", l."unpaidLeaveDays", l."holidays", l."weeklyOffDays",
         l."undecidedDays", l."dayOffWorkedDays", l."extraMinutes", l."incentiveAmount",
         l."claimCount", l."reimbursedAmount"
    from pg_catalog.jsonb_to_recordset(p_lines) as l(
      "employeeId" uuid, "scheduledDays" numeric, "daysPresent" numeric, "lateDays" numeric,
      "halfDays" numeric, "absentDays" numeric, "paidLeaveDays" numeric,
      "unpaidLeaveDays" numeric, "holidays" numeric, "weeklyOffDays" numeric,
      "undecidedDays" numeric, "dayOffWorkedDays" numeric, "extraMinutes" integer,
      "incentiveAmount" numeric, "claimCount" integer, "reimbursedAmount" numeric)
    join app.salary_sheet_month_people(p_entity, p_month_end) p on p.id = l."employeeId";
  insert into public.salary_sheet_runs (id, entity_id, month_end, reimbursement_id, sheet_id)
  select app.uuid_v7(), p_entity, p_month_end, r.reimbursement_id, v_sheet
    from app.salary_sheet_month_runs(p_entity, p_month_end) r
   where not r.taken;
  return v_sheet;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_issue(smallint, date, integer, text, jsonb)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_issue(smallint, date, integer, text, jsonb) to app_user;
