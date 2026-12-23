-- A claim turned down lets its receipts go (PRD FIN-07, DATABASE §6.7): the person may claim them
-- again on a new claim, through the commands that make any claim, and never has to photograph a
-- bill twice. The claim turned down keeps its lines and receipts, to be read.
--
-- A receipt is never on two claims that can both be paid: `expense_lines_receipt_unique` holds each
-- receipt to one line that has not let it go, and a line lets go only when its claim is turned
-- down, which is final and never paid (app.expense_claims_guard()).

-- 1. The move to `rejected` marks the claim's lines, in the same transaction, whoever writes it.
--    Definer rights: an approver writes no expense line, and has no other way to.
create or replace function app.expense_receipts_release() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  update public.expense_lines l
     set receipt_released = true, updated_at = pg_catalog.now(), updated_by = new.updated_by
   where l.claim_id = new.id and l.entity_id = new.entity_id;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.expense_receipts_release() from public, readonly_reporter;
--> statement-breakpoint
create trigger expense_receipts_release after update of state on expense_claims
  for each row when (new.state = 'rejected' and old.state <> 'rejected')
  execute function app.expense_receipts_release();
--> statement-breakpoint

-- 2. Nobody writes the mark by hand: a new line never carries it (F4's policy word for word, and
--    this rule), and app_user has no update grant on the column.
alter policy expense_lines_insert on expense_lines with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and not receipt_released
  and app.expense_draft_is_mine(claim_id, entity_id)
  and app.expense_line_refs_ok(entity_id, receipt_file_id, project_id));
--> statement-breakpoint

-- 3. The claims turned down before this rule.
update expense_lines l set receipt_released = true
  from expense_claims c
 where c.id = l.claim_id and c.entity_id = l.entity_id and c.state = 'rejected';
