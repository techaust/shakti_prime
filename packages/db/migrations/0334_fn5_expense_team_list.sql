-- FN5 Expense approval (docs/03-roadmap-appendix/phase5.md §8.1): the employee records a team
-- approver manages, for their list of claims. With finance.expense.approve:team alone, the claims'
-- read policy asks app.expense_manages() of every claim of the company in the state listed; the
-- list instead names the people managed first, which the claims' employee index then serves.
-- Answers, for a holder of finance.expense.approve:team, the employees of the request's companies
-- whose manager is the caller's own record, in post; nothing to anyone else. Row security still
-- decides every claim read.
create or replace function app.expense_managed_employees()
  returns setof uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('finance.expense.approve:team') then
    return;
  end if;
  return query
    select e.id
      from public.employees m
      join public.employees e on e.manager_id = m.id and e.entity_id = m.entity_id
     where m.user_id = app.user_id()
       and m.active
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_managed_employees() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_managed_employees() to app_user, app_reader;
