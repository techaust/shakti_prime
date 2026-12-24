/** The roles the app signs in to the database as (docs/05-database.md §3). */
export const LOGIN_ROLES = [
  'app_user',
  'auth_service',
  'outbox_publisher',
  'app_reader',
  'webhook_receiver',
] as const;
