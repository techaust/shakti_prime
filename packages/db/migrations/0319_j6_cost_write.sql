-- J6 the owner's answer to question 1 (29-11-2026, option (a); docs/03-roadmap-appendix/phase4.md
-- §7.3): a project's cost lines are written with projects.cost.write for the company, the right to
-- add and reverse a project's charges and nothing else on a project, held by the Executive and
-- Accounts. A cost line is still read and written only with finance.cost.read for the company, of a
-- project the caller reads, by a person as themselves; projects.write no longer decides it.
drop policy project_cost_lines_insert on project_cost_lines;
--> statement-breakpoint
create policy project_cost_lines_insert on project_cost_lines for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and (select app.has_perm('finance.cost.read:entity'))
  and (select app.has_perm('projects.cost.write:entity'))
  and exists (select 1 from projects p
               where p.id = project_cost_lines.project_id
                 and p.entity_id = project_cost_lines.entity_id));
