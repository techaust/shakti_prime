-- The guard of the payments runs as a trigger only: no role calls it.
revoke execute on function app.payments_append_only() from public, readonly_reporter, app_user;
