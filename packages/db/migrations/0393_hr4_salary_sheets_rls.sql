-- HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1, question 9 (a), PRD
-- HR-04, DATABASE §6.8, SECURITY §3.2 and §8): the row security of salary_sheets, their lines and
-- salary_sheet_runs, the `salary_sheet` file purpose, and the definers through which a holder of
-- hr.export for the company reads a month's inputs and makes a version of its sheet.
--
-- The sheet's inputs are read only through HR4's definers, which answer only to a person holding
-- hr.export for the company: Accounts reads no attendance and no other person's incentive, and the
-- HR Admin reads no expense claim, so a holder's own reads would not reach every input. Each
-- definer answers what the sheet carries and nothing more: never a phone, a position, a distance, a
-- selfie, a site, a note, a reason, a claim's line, an order, a partner, a rate or a slab.
--
-- No request role writes any of the three tables: app.salary_sheet_issue() writes a version, its
-- lines and the runs it took in one transaction, and app.salary_sheet_attach_file() records the
-- version's file once. A version is never changed or removed.

-- 1. Append-only: nothing changes a line or a taken run, and a sheet changes only by its file being
--    recorded, once.
create trigger salary_sheet_lines_append_only before update or delete on salary_sheet_lines
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create trigger salary_sheet_runs_append_only before update or delete on salary_sheet_runs
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create or replace function app.salary_sheets_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.file_id is not null or new.file_id is null
     or (pg_catalog.to_jsonb(new) - 'file_id') is distinct from (pg_catalog.to_jsonb(old) - 'file_id') then
    raise exception 'a salary sheet changes only by its file being recorded, once'
      using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheets_guard() from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create trigger salary_sheets_guard before update or delete on salary_sheets
  for each row execute function app.salary_sheets_guard();
--> statement-breakpoint

-- 2. Row security, forced and failing closed on both pools: hr.export for the company (scope all)
--    reads the sheets, their lines and the runs they took; nobody else, no agent and not the
--    reporting role. Nobody but the definers below writes.
alter table salary_sheets enable row level security;
--> statement-breakpoint
alter table salary_sheets force row level security;
--> statement-breakpoint
create policy salary_sheets_read on salary_sheets for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.export:all')));
--> statement-breakpoint
alter table salary_sheet_lines enable row level security;
--> statement-breakpoint
alter table salary_sheet_lines force row level security;
--> statement-breakpoint
create policy salary_sheet_lines_read on salary_sheet_lines for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.export:all')));
--> statement-breakpoint
alter table salary_sheet_runs enable row level security;
--> statement-breakpoint
alter table salary_sheet_runs force row level security;
--> statement-breakpoint
create policy salary_sheet_runs_read on salary_sheet_runs for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.export:all')));
--> statement-breakpoint
revoke all on salary_sheets, salary_sheet_lines, salary_sheet_runs
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on salary_sheets, salary_sheet_lines, salary_sheet_runs to app_user, app_reader;
--> statement-breakpoint

-- 3. The file purposes: J11's latest definition (j11_handover_cmc_rls, main's latest) with
--    `salary_sheet`, which no request uploads and which hr.export reads; the BOS makes it and
--    app.salary_sheet_attach_file() records it. packages/domain/src/files/purposes.ts mirrors it
--    and a test compares the two.
create or replace function app.file_purpose_grant(p_purpose text, p_access text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_access
    when 'write' then case p_purpose
      when 'import' then 'imports.write:entity'
      when 'quote_pdf' then 'files.process:entity'
      when 'signed_quote' then 'sales.quote.send:own'
      when 'entity_logo' then 'admin.entities.write:all'
      when 'letterhead' then 'admin.entities.write:all'
      when 'print_proof' then 'files.process:entity'
      when 'knowledge' then 'knowledge.vault.write:all'
      when 'consent_evidence' then 'crm.account.write:own'
      when 'vendor_quote' then 'procurement.rate.read:entity'
      when 'label_sheet' then 'files.process:entity'
      when 'proforma_pdf' then 'files.process:entity'
      when 'purchase_order_pdf' then 'files.process:entity'
      when 'customer_document' then 'documents.write:own'
      when 'arrival_photo' then 'inventory.dispatch.arrive:own'
      when 'challan_pdf' then 'files.process:entity'
      when 'attendance_selfie' then 'hr.attendance.record:own'
      when 'expense_receipt' then 'finance.expense.submit:own'
      when 'qc_photo' then 'projects.write:own'
      when 'discom_pack_pdf' then 'files.process:entity'
      when 'survey_photo' then 'projects.write:own'
      when 'signature' then 'projects.write:own'
      when 'role_guide' then 'files.process:entity'
      when 'handover_kit_pdf' then 'files.process:entity'
    end
    when 'read' then case p_purpose
      when 'import' then 'imports.write'
      when 'quote_pdf' then 'crm.lead.read'
      when 'signed_quote' then 'crm.lead.read'
      when 'entity_logo' then 'company'
      when 'letterhead' then 'company'
      when 'print_proof' then 'admin.entities.write'
      when 'consent_evidence' then 'crm.account.write'
      when 'vendor_quote' then 'procurement.rate.read'
      when 'label_sheet' then 'inventory.stock.move'
      when 'proforma_pdf' then 'finance.read'
      when 'purchase_order_pdf' then 'procurement.rate.read'
      when 'arrival_photo' then 'inventory.stock.read'
      when 'challan_pdf' then 'inventory.stock.read'
      when 'attendance_selfie' then 'hr.attendance.record'
      when 'expense_receipt' then 'finance.expense.submit'
      when 'qc_photo' then 'projects.read'
      when 'survey_photo' then 'projects.read'
      when 'signature' then 'projects.read'
      when 'role_guide' then 'company'
      -- HR4: a month's sheet for the CA.
      when 'salary_sheet' then 'hr.export'
    end
  end
$$;
--> statement-breakpoint
-- A sheet's file holds every person's pay inputs: only a holder of hr.export for the company reads
-- it; not the file checks (files.process), which never handle it, nor anyone else.
create policy files_salary_sheet_only on files as restrictive for select to app_user, app_reader using (
  purpose <> 'salary_sheet'
  or (select app.has_perm('hr.export:all')));
--> statement-breakpoint

-- 4. Who may work a company's sheet: a person (not an agent, the platform or a voice session) in a
--    company of the request, holding hr.export. Called only inside the definers below (no request
--    role may call it).
create or replace function app.salary_sheet_caller(p_entity smallint) returns void
  language plpgsql stable set search_path = '' as $$
begin
  if app.user_id() is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or app.request_is_person() is not true
     or coalesce(pg_catalog.current_setting('app.voice_session_id', true), '') <> ''
     or not app.has_perm('hr.export:all') then
    raise exception 'hr.export for the company is required' using errcode = '42501';
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_caller(smallint)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 5. What a month's sheet counts, in one place, for the definers below alone (none is a definer and
--    no request role may execute one).
--    The runs a sheet of the month takes: those its month's earlier versions took (`taken`), and
--    every run of the company no sheet has taken whose month is on or before it.
create or replace function app.salary_sheet_month_runs(p_entity smallint, p_month_end date)
  returns table (reimbursement_id uuid, run_month_end date, taken boolean)
  language sql stable set search_path = '' as $$
  select r.id, r.month_end, true
    from public.salary_sheet_runs s
    join public.expense_reimbursements r on r.id = s.reimbursement_id and r.entity_id = s.entity_id
   where s.entity_id = p_entity and s.month_end = p_month_end
  union all
  select r.id, r.month_end, false
    from public.expense_reimbursements r
   where r.entity_id = p_entity and r.month_end <= p_month_end
     and not exists (select 1 from public.salary_sheet_runs s where s.reimbursement_id = r.id)
$$;
--> statement-breakpoint
--    The claims of those runs, each once (a claim is in one run): its person, the days it was
--    submitted and approved in India, and its total.
create or replace function app.salary_sheet_month_claims(p_entity smallint, p_month_end date)
  returns table (reimbursement_id uuid, run_month_end date, claim_id uuid, employee_id uuid,
                 submitted_on date, approved_on date, total numeric)
  language sql stable set search_path = '' as $$
  select r.reimbursement_id, r.run_month_end, c.id, c.employee_id,
         (c.submitted_at at time zone 'Asia/Kolkata')::date,
         (c.approved_at at time zone 'Asia/Kolkata')::date, c.total
    from app.salary_sheet_month_runs(p_entity, p_month_end) r
    join public.expense_claims c on c.reimbursement_id = r.reimbursement_id
                                and c.entity_id = p_entity
$$;
--> statement-breakpoint
--    Each staff payee's incentives of the month in India: the releases less the withdrawals made in
--    it (HR3: a movement counts in its own month), never a partner's.
create or replace function app.salary_sheet_month_incentives(p_entity smallint, p_month_end date)
  returns table (user_id uuid, amount numeric)
  language sql stable set search_path = '' as $$
  select a.user_id,
         sum(case a.kind when 'release' then a.amount else -a.amount end)
    from public.incentive_accruals a
   where a.entity_id = p_entity
     and a.kind in ('release', 'withdraw')
     and a.user_id is not null
     and a.created_at >= ((p_month_end + 1) - interval '1 month')::timestamp at time zone 'Asia/Kolkata'
     and a.created_at < (p_month_end + 1)::timestamp at time zone 'Asia/Kolkata'
   group by a.user_id
$$;
--> statement-breakpoint
--    Who is on the sheet, each once: everyone on the company's staff list employed on at least one
--    day of the month, active or not, and anyone on it with money in the month who was not.
create or replace function app.salary_sheet_month_people(p_entity smallint, p_month_end date)
  returns table (id uuid, name text, office text, shift_id uuid, joined_on date, left_on date,
                 user_id uuid, employed boolean)
  language sql stable set search_path = '' as $$
  with month as (
    select ((p_month_end + 1) - interval '1 month')::date as first_day
  )
  select e.id, e.name, e.office, e.shift_id, e.joined_on, e.left_on, e.user_id,
         e.joined_on <= p_month_end and (e.left_on is null or e.left_on >= m.first_day)
    from public.employees e
   cross join month m
   where e.entity_id = p_entity
     and ((e.joined_on <= p_month_end and (e.left_on is null or e.left_on >= m.first_day))
          or e.user_id in (select i.user_id
                             from app.salary_sheet_month_incentives(p_entity, p_month_end) i)
          or e.id in (select c.employee_id
                        from app.salary_sheet_month_claims(p_entity, p_month_end) c))
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_month_runs(smallint, date),
  app.salary_sheet_month_claims(smallint, date),
  app.salary_sheet_month_incentives(smallint, date),
  app.salary_sheet_month_people(smallint, date)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 6. app.salary_sheet_people(company, month_end): point 3's people, by name then id, with what the
--    sheet shows of each, their sign-in and the shift their days are judged against; never a phone
--    or a manager.
create or replace function app.salary_sheet_people(p_entity smallint, p_month_end date)
  returns table (id uuid, name text, office text, shift_id uuid, joined_on date, left_on date,
                 user_id uuid, employed boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.salary_sheet_caller(p_entity);
  return query
    select p.id, p.name, p.office, p.shift_id, p.joined_on, p.left_on, p.user_id, p.employed
      from app.salary_sheet_month_people(p_entity, p_month_end) p
     order by pg_catalog.lower(p.name), p.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_people(smallint, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_people(smallint, date) to app_user, app_reader;
--> statement-breakpoint

-- 7. app.salary_sheet_attendance(company, month_end): for the people employed in the month, only
--    what HR2's classifier needs, one row per fact by `kind`:
--    - `check_in`: each check-in's time and type, whether it needed review and the decision on it,
--      from the day before the month to two days after it (the reach of HR2's day windows);
--    - `regularisation`: each approved request's day, times and when it was decided;
--    - `waiting`: each request of the month still waiting, by its day alone;
--    - `leave`: each approved leave span's days within the month, and whether its type is paid.
--    Never a position, distance, selfie, site, note or reason.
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
       and l.from_date <= p_month_end and l.to_date >= v_first;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_attendance(smallint, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_attendance(smallint, date) to app_user, app_reader;
--> statement-breakpoint

-- 8. app.salary_sheet_money(company, month_end): the month's money, one row per fact by `kind`:
--    - `incentive`: each staff payee's releases less withdrawals of the month, with their record on
--      the company's staff list, or, for a payee not on it, their sign-in name alone, so HR can add
--      them first;
--    - `claim`: each claim of the runs the sheet takes (point 6), with its run, its person, the days
--      it was submitted and approved, and its total. Never a claim's line or reason.
create or replace function app.salary_sheet_money(p_entity smallint, p_month_end date)
  returns table (kind text, employee_id uuid, user_id uuid, name text, amount numeric,
                 reimbursement_id uuid, run_month_end date, claim_id uuid, submitted_on date,
                 approved_on date)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.salary_sheet_caller(p_entity);
  return query
    select 'incentive'::text, e.id, i.user_id, case when e.id is null then u.name end, i.amount,
           null::uuid, null::date, null::uuid, null::date, null::date
      from app.salary_sheet_month_incentives(p_entity, p_month_end) i
      join public.users u on u.id = i.user_id
      left join public.employees e on e.user_id = i.user_id and e.entity_id = p_entity
    union all
    select 'claim'::text, c.employee_id, null::uuid, null::text, c.total, c.reimbursement_id,
           c.run_month_end, c.claim_id, c.submitted_on, c.approved_on
      from app.salary_sheet_month_claims(p_entity, p_month_end) c;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_money(smallint, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_money(smallint, date) to app_user, app_reader;
--> statement-breakpoint

-- 9. app.salary_sheet_issue(company, month_end, seen_version, reason, lines): the next version of a
--    company's sheet for a month over in India, in one transaction. Refuses a month not over, a
--    version made since the caller's (`seen_version`, 0 for none), a released incentive of someone
--    not on the staff list, and lines that do not name exactly point 3's people, each once, or
--    whose money differs from the ledgers: the database checks the money, whatever the caller
--    sends. The attendance figures are the caller's (HR2's classifier, which the database cannot
--    run). Takes the month's runs, writes the sheet, its lines and the runs it took newly, and
--    answers the sheet's id. Two makers of one company's sheets wait for each other.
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
  if p_month_end >= (pg_catalog.now() at time zone 'Asia/Kolkata')::date then
    raise exception 'the month has not ended in India'
      using errcode = 'check_violation', constraint = 'salary_sheet_month_open';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' then
    raise exception 'the lines are a list' using errcode = 'check_violation';
  end if;
  v_first := ((p_month_end + 1) - interval '1 month')::date;
  -- One maker of a company's sheets at a time, so its runs and versions are read as they stand.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.salary_sheet_issue'), p_entity);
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
--> statement-breakpoint

-- 10. app.salary_sheet_attach_file(sheet, file, bucket, key, name, size, sha256): records the
--     workbook the BOS made of a version and stored under its key
--     (`<company>/salary_sheet/<file id>.xlsx`, as uploadKey() makes it), as a `ready` file, and
--     sets the version's file_id once. The same file again answers false and changes nothing; any
--     other file for a version that has one is refused.
create or replace function app.salary_sheet_attach_file(p_sheet uuid, p_file uuid, p_bucket text,
                                                        p_key text, p_name text, p_size integer,
                                                        p_sha256 text)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.salary_sheets;
  f public.files;
begin
  select * into s from public.salary_sheets x where x.id = p_sheet;
  if not found then
    raise exception 'hr.export for the company is required' using errcode = '42501';
  end if;
  perform app.salary_sheet_caller(s.entity_id);
  select * into s from public.salary_sheets x where x.id = p_sheet for update;
  if p_file is null
     or p_key is distinct from s.entity_id::text || '/salary_sheet/' || p_file::text || '.xlsx' then
    raise exception 'a sheet''s file is stored under its own key'
      using errcode = 'check_violation', constraint = 'salary_sheet_file_key';
  end if;
  if s.file_id is not null then
    select * into f from public.files x where x.id = s.file_id;
    if s.file_id = p_file and f.bucket = p_bucket and f.size = p_size and f.sha256 = p_sha256 then
      return false;
    end if;
    raise exception 'the version''s file is recorded already'
      using errcode = '23505', constraint = 'salary_sheet_file_recorded';
  end if;
  insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                            status, scan_result, created_by)
  values (p_file, s.entity_id, 'salary_sheet', p_bucket, p_key, p_name,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', p_size, p_sha256,
          'ready', '{"scanner": "none", "sanitising": "made"}'::jsonb, app.user_id());
  update public.salary_sheets set file_id = p_file where id = p_sheet;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_attach_file(uuid, uuid, text, text, text, integer, text)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_attach_file(uuid, uuid, text, text, text, integer, text)
  to app_user;
