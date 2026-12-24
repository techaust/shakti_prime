/** Every schema the app makes (docs/05-database.md §10); a test holds it to the backup's list. */
export const APP_SCHEMAS = [
  'public',
  'app',
  'audit_archive',
  'audit_partitions',
  'crm_partitions',
  'messaging_partitions',
  'drizzle',
] as const;
