-- The 6-hourly backup's login, `app_backup` (docs/05-database.md §3 and §10), on the schema of
-- whatsapp_messages' partitions, `messaging_partitions` (made by the WhatsApp migration after the
-- backup role's): what the backup role's migration grants on the BOS's other schemas, so
-- `pg_dump` copies every message with its keys. Without it a copy holds `whatsapp_messages` empty
-- while `whatsapp_message_keys` keeps its rows, and the copy cannot be restored.
grant usage on schema messaging_partitions
  to app_backup;
--> statement-breakpoint
grant select on all tables in schema messaging_partitions
  to app_backup;
--> statement-breakpoint
grant select on all sequences in schema messaging_partitions
  to app_backup;
--> statement-breakpoint
alter default privileges in schema messaging_partitions
  grant select on tables to app_backup;
--> statement-breakpoint
alter default privileges in schema messaging_partitions
  grant select on sequences to app_backup;
