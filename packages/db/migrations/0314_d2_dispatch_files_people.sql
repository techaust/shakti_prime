-- D2 fix round (review finding 1): the dispatch files are a person's. The policy of 0291 asked
-- app.request_is_person(), which the app_reader pool may not execute and which needs the
-- principal's row; like the policies of 0057 and 0125, it now reads the request's role and voice
-- session instead: an agent (`agent:%`, as agent:sizing, which holds inventory.stock.read and no
-- customer grant) and a voice session never read a challan's PDF, which names the customer and
-- the site, nor an arrival photo. The render worker (`system:workers`, files.process) still reads
-- what it stores.
drop policy files_dispatch_people on files;
--> statement-breakpoint
create policy files_dispatch_people on files as restrictive for select to app_user, app_reader using (
  purpose not in ('challan_pdf', 'arrival_photo')
  or (select app.has_perm('files.process:entity'))
  or ((select coalesce(pg_catalog.current_setting('app.role', true), '') not like 'agent:%')
      and (select coalesce(pg_catalog.current_setting('app.role', true), '') not like 'system:%')
      and (select coalesce(pg_catalog.current_setting('app.voice_session_id', true), '') = '')));
