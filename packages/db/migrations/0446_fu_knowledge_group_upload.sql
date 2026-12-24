-- app.knowledge_group_upload(knowledge file): where the upload of a vault file of the whole group is
-- kept, so the file opens in every company, whichever company its upload was stored under. The
-- policies on `files` stay as they are: an upload's row is still read only in its own company.
-- Answers at most one row, and only for a person acting in at least one company, who holds the read
-- permission of the file's sensitivity (knowledge_files_read), of a vault file with no company that
-- is published: not archived, its upload through its checks and its bytes kept. Nothing says which
-- company the upload is stored under, except its key, which the server signs and never shows. A file
-- of one company answers nothing here; it is read under `files_knowledge_read`.
create function app.knowledge_group_upload(p_knowledge_file_id uuid)
  returns table (bucket text, key text, name text)
  language sql stable security definer set search_path = '' as $$
  select f.bucket, f.key, f.name
    from public.knowledge_files kf
    join public.files f on f.id = kf.file_id
   where kf.id = p_knowledge_file_id
     and kf.entity_id is null
     and kf.state <> 'archived'
     and f.purpose = 'knowledge' and f.status = 'ready' and f.deleted_at is null
     and app.request_is_person()
     and pg_catalog.cardinality(app.entity_ids()) > 0
     and ((kf.sensitivity = 'staff_ai_ok' and app.has_perm('knowledge.vault.read.staff:all'))
       or (kf.sensitivity = 'management' and app.has_perm('knowledge.vault.read.management:all'))
       or (kf.sensitivity = 'exec_only' and app.has_perm('knowledge.vault.read.exec:all')))
$$;
--> statement-breakpoint
revoke execute on function app.knowledge_group_upload(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.knowledge_group_upload(uuid) to app_user, app_reader;
