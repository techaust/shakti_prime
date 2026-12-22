-- HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 points 4, 5 and 7):
-- the claims a version of a month's sheet takes, for its "Reimbursed claims" worksheet, and no
-- request role ever inserting a `salary_sheet` file.

-- 1. app.salary_sheet_claims(sheet): each claim of the reimbursement runs a version takes, once:
--    the runs its month's sheets took up to and including it (every later version of a month keeps
--    the runs of the earlier ones). The person's name is the version's own line's, as frozen; the
--    claim's submitted and approved days in India, its run's month and its total. Never a claim's
--    line, category, receipt or reason. A claim is never changed once its run paid it (FN5's
--    guard), so a version's claims read the same every time and its file can be made again.
create or replace function app.salary_sheet_claims(p_sheet uuid)
  returns table (claim_id uuid, employee_id uuid, name text, submitted_on date, approved_on date,
                 run_month_end date, total numeric)
  language plpgsql stable security definer set search_path = '' as $$
declare
  s public.salary_sheets;
begin
  select * into s from public.salary_sheets x where x.id = p_sheet;
  if not found then
    raise exception 'hr.export for the company is required' using errcode = '42501';
  end if;
  perform app.salary_sheet_caller(s.entity_id);
  return query
    select c.id, c.employee_id, l.name,
           (c.submitted_at at time zone 'Asia/Kolkata')::date,
           (c.approved_at at time zone 'Asia/Kolkata')::date,
           r.month_end, c.total
      from public.salary_sheet_runs t
      join public.salary_sheets taken on taken.id = t.sheet_id and taken.entity_id = t.entity_id
      join public.expense_reimbursements r on r.id = t.reimbursement_id and r.entity_id = t.entity_id
      join public.expense_claims c on c.reimbursement_id = r.id and c.entity_id = r.entity_id
      join public.salary_sheet_lines l on l.sheet_id = s.id and l.entity_id = s.entity_id
                                      and l.employee_id = c.employee_id
     where t.entity_id = s.entity_id
       and t.month_end = s.month_end
       and taken.version <= s.version
     order by pg_catalog.lower(l.name), l.employee_id, c.submitted_at, c.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_claims(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_claims(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. A sheet's file is recorded only by app.salary_sheet_attach_file(): no request role inserts a
--    `salary_sheet` file, not even the file checks (files.process), which may insert files of every
--    other purpose the platform makes.
create policy files_salary_sheet_no_insert on files as restrictive for insert to app_user
  with check (purpose <> 'salary_sheet');
