-- A vault file of the whole group opens for whoever may read it, whichever company its upload was
-- stored under. `files_knowledge_read` asked first that the upload be of a company of the request, so
-- a reader of another company saw the group's file in Knowledge and could not open it. The upload is
-- now read through `app.vault_upload_readable()` alone, which already asks for the vault file's own
-- company (or the group) and the read permission of its sensitivity; a file of one company is always
-- uploaded in that company (`knowledge_files_insert`), so nothing else is read by this. The person
-- who uploaded it and may write the vault still reads it only in a company of the request.
alter policy files_knowledge_read on files using (
  purpose = 'knowledge'
  and ((entity_id = any ((select app.entity_ids())::int[])
      and created_by = (select app.user_id())
      and (select app.has_perm('knowledge.vault.write:all')))
    or app.vault_upload_readable(id)));
