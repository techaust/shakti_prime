-- HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 point 12): where the
-- list of a company's months begins.

-- app.salary_sheet_first_month(company): the day the company's earliest person on its staff list
--    joined, from which HR › Salary sheet for the CA lists the months; nothing else of anyone.
create or replace function app.salary_sheet_first_month(p_entity smallint) returns date
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.salary_sheet_caller(p_entity);
  return (select min(e.joined_on) from public.employees e where e.entity_id = p_entity);
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_first_month(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_first_month(smallint) to app_user, app_reader;
