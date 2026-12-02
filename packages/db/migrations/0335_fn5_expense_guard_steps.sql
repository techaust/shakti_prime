-- FN5 Expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07,
-- SECURITY §3.2): app.expense_claims_guard() redefined from FN5's text before it, after review.
-- - Paying is not deciding: the own-claim rule holds for the manager step, the Accounts step and a
--   rejection, never for the month's reimbursement. A claim reaches a run only after two other
--   people approved it, and a run pays the whole month, the payer's own approved claim with the
--   rest. The reimbursement keeps its other rules: finance.payment.write, a run of the claim's
--   company whose month ended after the approval, and only from approved.
-- - Each decision stamp is bounded: never before the step it follows (the submission, then the
--   manager step), never after the database clock with a small allowance for the application's
--   clock, so a hand-written stamp neither moves a claim into an earlier month's run nor keeps it
--   out of every run.
-- F4's draft → submitted rule stays word for word.
create or replace function app.expense_claims_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_lines integer;
  v_missing integer;
  v_sum numeric(14, 2);
  -- FN5
  v_actor uuid := app.user_id();
  v_step text;
  v_stamp timestamptz;
  v_after timestamptz;
  -- FN5: how far a stamp may run ahead of the database clock (the application's clock stamps it).
  v_allowance constant interval := interval '2 minutes';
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
    if v_actor is null then
      raise exception 'an expense claim moves only for a signed-in person' using errcode = '42501';
    end if;
    -- FN5: the decisions are never the claimant's; the month's payment is not a decision.
    if v_step in ('manager', 'accounts', 'reject')
       and exists (select 1 from public.employees e
                    where e.id = old.employee_id and e.entity_id = old.entity_id
                      and e.user_id = v_actor) then
      raise exception 'nobody decides their own expense claim' using errcode = '42501';
    end if;
    -- FN5: each step's stamp, after the step it follows and not ahead of the database clock.
    v_stamp := case v_step
      when 'manager' then new.manager_approved_at
      when 'accounts' then new.approved_at
      when 'reject' then new.rejected_at
      when 'reimburse' then new.reimbursed_at
    end;
    v_after := case v_step
      when 'manager' then old.submitted_at
      when 'accounts' then old.manager_approved_at
      when 'reject' then coalesce(old.manager_approved_at, old.submitted_at)
      when 'reimburse' then old.approved_at
    end;
    if (v_stamp >= v_after and v_stamp <= now() + v_allowance) is not true then
      raise exception 'a step is stamped after the step before it, and not ahead of the clock'
        using errcode = '42501';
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
  -- F4's, word for word.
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
