import { appSchema, tableSchema } from '@nozbe/watermelondb';

/**
 * The field app's offline store (ADR 0012, docs/03-roadmap-appendix/phase4.md §7.4): one table per
 * collection the server sends, each record kept whole as the server's JSON (`record`, checked
 * against its contract as it arrives) with the few columns the screens look records up by, and the
 * outbox of commands made offline. A record's id is the server's; an outbox row's is a UUIDv7 made
 * on the phone, and each keeps whose command it is, so a shared phone sends each person's own. A
 * later slice adds its collection's table here with a schema migration.
 */
export const SYNC_TABLES = {
  projects: 'projects',
  projectMilestones: 'project_milestones',
  customerSites: 'customer_sites',
  reference: 'reference',
  outbox: 'outbox',
} as const;

const record = [
  { name: 'record', type: 'string' },
  { name: 'changed_at', type: 'string' },
] as const;

export const fieldSchema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: SYNC_TABLES.projects,
      columns: [...record, { name: 'state', type: 'string', isIndexed: true }],
    }),
    tableSchema({
      name: SYNC_TABLES.projectMilestones,
      columns: [...record, { name: 'project_id', type: 'string', isIndexed: true }],
    }),
    tableSchema({ name: SYNC_TABLES.customerSites, columns: [...record] }),
    tableSchema({
      name: SYNC_TABLES.reference,
      columns: [...record, { name: 'kind', type: 'string', isIndexed: true }],
    }),
    tableSchema({
      name: SYNC_TABLES.outbox,
      columns: [
        { name: 'seq', type: 'number', isIndexed: true },
        // Whose command it is (the email signed in when it was made): only they send or settle it.
        { name: 'owner', type: 'string', isIndexed: true },
        { name: 'record_id', type: 'string', isIndexed: true },
        { name: 'collection', type: 'string' },
        { name: 'name', type: 'string' },
        { name: 'input', type: 'string' },
        { name: 'idempotency_key', type: 'string' },
        { name: 'client_time', type: 'string' },
        // pending, conflict or rejected
        { name: 'status', type: 'string', isIndexed: true },
        { name: 'reason', type: 'string', isOptional: true },
        { name: 'server', type: 'string', isOptional: true },
        // The fields of an edit the server kept as it has them (`field_newer_on_server`), as JSON.
        { name: 'kept', type: 'string', isOptional: true },
        { name: 'attempts', type: 'number' },
      ],
    }),
  ],
});
