-- FN5 Expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07,
-- DATABASE §6.7, SECURITY §3.2): who reads and decides a claim past its draft, the rules every
-- decision keeps whatever writes it, the job cost entries of an approved claim, and the month's
-- reimbursement.
--
-- A claim leaves its draft to its approvers: the manager step (finance.expense.approve: for the
-- people the caller manages at team scope, for anyone in the company at entity scope), then the
-- Accounts step (finance.expense.verify) by someone else than the manager approver, or a
-- rejection with a reason at either; nobody decides their own claim. An approved claim is paid in
-- its month's reimbursement (finance.payment.write), once. F4's own-claims policies, its submit
-- rule, app.hr_manages(), employees_read and app.file_purpose_grant() stay as they are.

-- 1. A team approver's people: the employee's manager is the caller's own record, in post, in the
--    employee's company (HR1's rule for leave, here for finance.expense.approve:team). Answers no
--    one else.
create or replace function app.expense_manages(p_employee uuid)
  returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_employee is null or app.user_id() is null
     or not app.has_perm('finance.expense.approve:team') then
    return false;
  end if;
  return exists (select 1 from public.employees e
                   join public.employees m on m.id = e.manager_id and m.entity_id = e.entity_id
                  where e.id = p_employee
                    and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and m.user_id = app.user_id()
                    and m.active);
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_manages(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_manages(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. Reads past the draft, beside F4's own-claims policy (kept as it is): the company's deciders
--    and payers, and a team approver for the people they manage. Lines are read with their claim
--    (F4's expense_lines_read).
create policy expense_claims_approver_read on expense_claims for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and state <> 'draft'
  and ((select app.has_perm('finance.expense.approve:entity'))
       or (select app.has_perm('finance.expense.verify:entity'))
       or (select app.has_perm('finance.payment.write:entity'))
       or ((select app.has_perm('finance.expense.approve:team'))
           and app.expense_manages(employee_id))));
--> statement-breakpoint

-- 3. The deciders write a waiting claim's state, its stamps and the reason; the guard below holds
--    which move, by whom. The month's reimbursement is written by its definer alone.
create policy expense_claims_decide on expense_claims for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and state in ('submitted', 'manager_approved')
         and ((select app.has_perm('finance.expense.approve:entity'))
              or (select app.has_perm('finance.expense.verify:entity'))
              or ((select app.has_perm('finance.expense.approve:team'))
                  and app.expense_manages(employee_id))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and updated_by = (select app.user_id())
              and state in ('manager_approved', 'approved', 'rejected'));
--> statement-breakpoint
grant update (manager_approved_by, manager_approved_at, approved_by, approved_at, rejected_by,
              rejected_at, rejection_reason)
  on expense_claims to app_user;
--> statement-breakpoint
-- The limit a line had when its claim was submitted (F4's submit, under FN5's change).
grant update (policy_limit) on expense_lines to app_user;
--> statement-breakpoint

-- 4. app.expense_claims_guard(), from F4's text (0318) with its draft → submitted rule word for
--    word, and FN5's moves held for any write (H3's L2 lesson: each stamp only in its own step):
--    - nothing changes once rejected or reimbursed; past its draft a claim keeps its total and
--      submission;
--    - nobody decides their own claim;
--    - the manager step and a rejection with finance.expense.approve in its scope (the company, or
--      the people the caller manages), stamped by the caller, a rejection with its reason;
--    - the Accounts step with finance.expense.verify, never by the manager approver;
--    - reimbursed only with finance.payment.write and a run of the claim's company whose month
--      ended after the claim's approval.
--    Invoker rights: the claim's person is the caller's own employee record when it is theirs.
create or replace function app.expense_claims_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_lines integer;
  v_missing integer;
  v_sum numeric(14, 2);
  -- FN5
  v_actor uuid := app.user_id();
  v_step text;
begin
  -- FN5: a decided claim never changes, and past its draft a claim keeps what it was submitted with.
  if old.state in ('rejected', 'reimbursed') then
    raise exception 'a rejected or reimbursed expense claim never changes' using errcode = '42501';
  end if;
  if old.state <> 'draft'
     and (new.total, new.submitted_at) is distinct from (old.total, old.submitted_at) then
    raise exception 'a submitted expense claim keeps its total' using errcode = '42501';
  end if;
  -- FN5: the step this write takes, if any; each stamp is written only by its own step.
  v_step := case
    when old.state = 'submitted' and new.state = 'manager_approved' then 'manager'
    when old.state = 'manager_approved' and new.state = 'approved' then 'accounts'
    when old.state in ('submitted', 'manager_approved') and new.state = 'rejected' then 'reject'
    when old.state = 'approved' and new.state = 'reimbursed' then 'reimburse'
  end;
  if ((new.manager_approved_by, new.manager_approved_at)
        is distinct from (old.manager_approved_by, old.manager_approved_at)
      and v_step is distinct from 'manager')
     or ((new.approved_by, new.approved_at) is distinct from (old.approved_by, old.approved_at)
         and v_step is distinct from 'accounts')
     or ((new.rejected_by, new.rejected_at, new.rejection_reason)
           is distinct from (old.rejected_by, old.rejected_at, old.rejection_reason)
         and v_step is distinct from 'reject')
     or ((new.reimbursed_at, new.reimbursement_id)
           is distinct from (old.reimbursed_at, old.reimbursement_id)
         and v_step is distinct from 'reimburse') then
    raise exception 'each approval stamp is written by its own step' using errcode = '42501';
  end if;
  if v_step is not null then
    if v_actor is null
       or exists (select 1 from public.employees e
                   where e.id = old.employee_id and e.entity_id = old.entity_id
                     and e.user_id = v_actor) then
      raise exception 'nobody decides their own expense claim' using errcode = '42501';
    end if;
    if v_step in ('manager', 'reject')
       and not (app.has_perm('finance.expense.approve:entity')
                or (app.has_perm('finance.expense.approve:team')
                    and app.expense_manages(old.employee_id))) then
      raise exception 'the expense claim is outside the approver''s scope' using errcode = '42501';
    end if;
    if v_step = 'manager' and new.manager_approved_by is distinct from v_actor then
      raise exception 'the manager step is stamped by its approver' using errcode = '42501';
    end if;
    if v_step = 'accounts'
       and (not app.has_perm('finance.expense.verify:entity')
            or old.manager_approved_by = v_actor
            or new.approved_by is distinct from v_actor) then
      raise exception 'the Accounts step is another person''s, with finance.expense.verify'
        using errcode = '42501';
    end if;
    if v_step = 'reject' and new.rejected_by is distinct from v_actor then
      raise exception 'a rejection is stamped by its approver' using errcode = '42501';
    end if;
    if v_step = 'reimburse'
       and (not app.has_perm('finance.payment.write:entity')
            or not exists (select 1 from public.expense_reimbursements r
                            where r.id = new.reimbursement_id and r.entity_id = new.entity_id
                              and old.approved_at
                                  < ((r.month_end + 1)::timestamp at time zone 'Asia/Kolkata'))) then
      raise exception 'a claim is reimbursed only in its month''s run' using errcode = '42501';
    end if;
    return new;
  end if;
  -- F4 (0318), word for word.
  if new.state is not distinct from old.state then
    return new;
  end if;
  if old.state <> 'draft' or new.state <> 'submitted' then
    raise exception 'the expense claim cannot move that way' using errcode = '42501';
  end if;
  select count(*), count(*) filter (where l.receipt_file_id is null), coalesce(sum(l.amount), 0)
    into v_lines, v_missing, v_sum
    from public.expense_lines l
   where l.claim_id = new.id and l.entity_id = new.entity_id;
  if v_lines = 0 or v_missing > 0 then
    raise exception 'every line of a submitted claim has its receipt' using errcode = '23514';
  end if;
  if v_sum <> new.total then
    raise exception 'a submitted claim''s total is the sum of its lines' using errcode = '23514';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 5. The person behind each claim the caller reads, by the same rules as the two read policies:
--    their sign-in (the machine's claimant), their manager's record and their name, for the
--    approvers' lists and decisions; nothing for a claim the caller does not read. employees_read
--    stays as it is (it carries the phone).
create or replace function app.expense_claimants(p_claims uuid[])
  returns table (claim_id uuid, employee_id uuid, user_id uuid, manager_id uuid, name text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null then
    return;
  end if;
  return query
    select c.id, e.id, e.user_id, e.manager_id, e.name
      from public.expense_claims c
      join public.employees e on e.id = c.employee_id and e.entity_id = c.entity_id
     where c.id = any (coalesce(p_claims, '{}'::uuid[]))
       and c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (e.user_id = app.user_id()
            or app.has_perm('finance.expense.verify:all')
            or (c.state <> 'draft'
                and (app.has_perm('finance.expense.approve:entity')
                     or app.has_perm('finance.expense.verify:entity')
                     or app.has_perm('finance.payment.write:entity')
                     or (app.has_perm('finance.expense.approve:team')
                         and app.expense_manages(c.employee_id)))));
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_claimants(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_claimants(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 6. A receipt reaches whoever reads the line that names it (F4's files_read keeps the person's
--    own); app.file_purpose_grant() and files_purpose_check stay as they are.
create policy files_expense_receipt_approver_read on files for select to app_user, app_reader using (
  purpose = 'expense_receipt'
  and entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from expense_lines l
               where l.receipt_file_id = files.id and l.entity_id = files.entity_id));
--> statement-breakpoint

-- 7. job_cost_entries: restricted, as dispatch_costs is. Read in the company with
--    finance.cost.read, on both pools; no request role writes it; append-only for every role.
alter table job_cost_entries enable row level security;
--> statement-breakpoint
alter table job_cost_entries force row level security;
--> statement-breakpoint
create policy job_cost_entries_read on job_cost_entries for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.cost.read:entity')));
--> statement-breakpoint
create trigger job_cost_entries_append_only before update or delete on job_cost_entries
  for each row execute function app.raise_append_only();
--> statement-breakpoint
revoke all on job_cost_entries
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on job_cost_entries to app_user, app_reader;
--> statement-breakpoint

-- 8. An approved claim's job costs, in the Accounts step's transaction: one `expense` entry per
--    line with a project (a line with none is overhead, read from the approved lines themselves),
--    each line once whatever repeats or races. finance.expense.verify for the claim's company;
--    the claim approved. Answers how many entries it wrote, never an amount.
create or replace function app.expense_claim_cost_entries(p_claim uuid)
  returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_claim public.expense_claims;
  v_count integer;
begin
  if v_actor is null or not app.has_perm('finance.expense.verify:entity') then
    raise exception 'finance.expense.verify is required' using errcode = '42501';
  end if;
  select * into v_claim from public.expense_claims c
   where c.id = p_claim and c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_claim.state <> 'approved' then
    raise exception 'only an approved claim of the company is costed' using errcode = '42501';
  end if;
  insert into public.job_cost_entries (id, entity_id, project_id, type, amount, incurred_on,
                                       ref_type, ref_id, created_by)
  select app.uuid_v7(), l.entity_id, l.project_id, 'expense', l.amount, l.spent_on,
         'expense_line', l.id, v_actor
    from public.expense_lines l
   where l.claim_id = v_claim.id and l.entity_id = v_claim.entity_id and l.project_id is not null
   order by l.id
  on conflict (ref_type, ref_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_claim_cost_entries(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_claim_cost_entries(uuid) to app_user;
--> statement-breakpoint

-- 9. expense_reimbursements: read in the company with finance.payment.write, on both pools;
--    written by app.expense_reimburse_month() alone; never changed or removed.
alter table expense_reimbursements enable row level security;
--> statement-breakpoint
alter table expense_reimbursements force row level security;
--> statement-breakpoint
create policy expense_reimbursements_read on expense_reimbursements for select
  to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.payment.write:entity')));
--> statement-breakpoint
create trigger expense_reimbursements_append_only before update or delete on expense_reimbursements
  for each row execute function app.raise_append_only();
--> statement-breakpoint
revoke all on expense_reimbursements
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on expense_reimbursements to app_user, app_reader;
--> statement-breakpoint

-- 10. A company's month's reimbursement, in one transaction, with finance.payment.write for the
--     company, once the month is over in India: every claim approved before the next month began
--     and not yet paid, locked in id order, goes into one run and is marked reimbursed with it. A
--     month already paid answers the run's unique key (also when two runs race: the second waits
--     on the first's locks, then finds its run); a month with no claim records nothing and
--     answers no row. Answers the run and each claim it paid.
create or replace function app.expense_reimburse_month(p_entity smallint, p_month_end date)
  returns table (reimbursement_id uuid, claim_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_until timestamptz;
  v_ids uuid[] := '{}'::uuid[];
  v_total numeric(14, 2) := 0;
  v_run uuid := app.uuid_v7();
  v_row record;
begin
  if v_actor is null or not app.has_perm('finance.payment.write:entity') or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'finance.payment.write is required for the company' using errcode = '42501';
  end if;
  if p_month_end is null
     or p_month_end <> (date_trunc('month', p_month_end) + interval '1 month' - interval '1 day')::date then
    raise exception 'a reimbursement is for a month''s last day' using errcode = '22023';
  end if;
  v_until := (p_month_end + 1)::timestamp at time zone 'Asia/Kolkata';
  if v_until > now() then
    raise exception 'the month is not over in India' using errcode = '22023';
  end if;
  for v_row in
    select c.id, c.total from public.expense_claims c
     where c.entity_id = p_entity and c.state = 'approved' and c.approved_at < v_until
     order by c.id
     for update
  loop
    v_ids := v_ids || v_row.id;
    v_total := v_total + v_row.total;
  end loop;
  if exists (select 1 from public.expense_reimbursements r
              where r.entity_id = p_entity and r.month_end = p_month_end) then
    raise exception 'the month is already reimbursed' using errcode = '23505',
      constraint = 'expense_reimbursements_entity_month_unique';
  end if;
  if cardinality(v_ids) = 0 then
    return;
  end if;
  insert into public.expense_reimbursements (id, entity_id, month_end, claim_count, total,
                                             created_by)
  values (v_run, p_entity, p_month_end, cardinality(v_ids), v_total, v_actor);
  update public.expense_claims c
     set state = 'reimbursed', reimbursed_at = now(), reimbursement_id = v_run,
         updated_by = v_actor
   where c.id = any (v_ids);
  return query select v_run, u.id from unnest(v_ids) as u(id) order by u.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_reimburse_month(smallint, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_reimburse_month(smallint, date) to app_user;
