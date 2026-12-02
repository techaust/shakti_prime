-- J10 review fixes (docs/03-roadmap-appendix/phase4.md §8.3): a DISCOM pack and its PDF name the
-- customer, the site's address and map location and the consumer number, so both are read only by
-- a person (app.request_is_person(): never an agent, the platform or a voice session) who reads
-- the project and holds the customer read (crm.account.read, at any scope), as the pack's own
-- screen shows them. agent:orchestrator holds projects.read with no customer grant, and
-- agent:chief holds both: neither reads a pack or its PDF. The render worker still reads what it
-- stores through files_read (files.process), and prints through app.discom_pack_for_print().
-- Each policy is 0342's with the two lines added.
--
-- The policies run on app_reader too, which could not yet execute app.request_is_person() (an
-- invoker function, reading only principals, which app_reader selects).
grant execute on function app.request_is_person() to app_reader;
--> statement-breakpoint
drop policy discom_packs_read on discom_packs;
--> statement-breakpoint
create policy discom_packs_read on discom_packs for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.request_is_person())
  and (select app.has_perm('crm.account.read:own'))
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
drop policy files_discom_pack_read on files;
--> statement-breakpoint
create policy files_discom_pack_read on files for select to app_user, app_reader using (
  purpose = 'discom_pack_pdf'
  and entity_id = any ((select app.entity_ids())::int[])
  and (select app.request_is_person())
  and (select app.has_perm('crm.account.read:own'))
  and exists (select 1 from discom_packs k
               where k.file_id = files.id and k.entity_id = files.entity_id));
