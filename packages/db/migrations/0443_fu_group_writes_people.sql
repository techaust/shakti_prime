-- Team members offers a change to a person only where every company they work in is in the request,
-- which only this read-only definer can tell: the list is read on the reader pool, so it may ask it.
grant execute on function app.user_roles_outside_request(uuid) to app_reader;
