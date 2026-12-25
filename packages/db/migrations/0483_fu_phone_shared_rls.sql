-- fu-phone-empty, the review's findings 1 and 2 (docs/07-security.md §2, Mobile): a phone two people
-- used. The request roles cannot read an installation's id, so two narrow definers answer what the
-- office must know of the other person's sign-in on it, and nothing more: whom to open, when the
-- caller reads that person's phones anyway, and that a phone was emptied with a colleague's sign-in.

-- 1. Whether the caller reads a person's phones by field.device.revoke, as mobile_devices_read has
--    it: at scope all anybody's, at company scope those of a person who works in a company of the
--    request. Called by the two below alone.
create or replace function app.reads_phones_of(p_user uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    app.has_perm('field.device.revoke:all')
    or (app.has_perm('field.device.revoke:entity')
        and exists (select 1 from public.user_entity_roles uer
                     where uer.user_id = p_user
                       and uer.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))),
    false)
$$;
--> statement-breakpoint
revoke execute on function app.reads_phones_of(uuid) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. Who signed in on a phone's installation last, when somebody did since the phone's own person:
--    one row with their id, or with null when the caller does not read that person's phones. No row
--    when nobody did, and for a phone the caller does not read. Never a name, a company or a time.
create or replace function app.phone_last_person(p_phone uuid) returns table (user_id uuid)
  language sql stable security definer set search_path = '' as $$
  select case when app.reads_phones_of(o.user_id) then o.user_id end
    from public.mobile_devices d
    join public.mobile_devices o on o.device_id = d.device_id and o.user_id <> d.user_id
   where d.id = p_phone
     and app.reads_phones_of(d.user_id)
     and (o.revoked_at is null or o.signed_in_at > d.signed_in_at)
   order by (o.revoked_at is null) desc, o.signed_in_at desc, o.id desc
   limit 1
$$;
--> statement-breakpoint
revoke execute on function app.phone_last_person(uuid) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.phone_last_person(uuid) to app_user;
--> statement-breakpoint

-- 3. Which of a person's phones said they were empty under a colleague's sign-in: their ids alone.
--    Nothing for a person whose phones the caller does not read.
create or replace function app.phones_emptied_with_another(p_user uuid) returns setof uuid
  language sql stable security definer set search_path = '' as $$
  select d.id
    from public.mobile_devices d
   where d.user_id = p_user
     and app.reads_phones_of(p_user)
     and d.emptied_at is null
     and exists (select 1 from public.mobile_devices o
                  where o.device_id = d.device_id and o.user_id <> d.user_id
                    and o.emptied_at is not null)
$$;
--> statement-breakpoint
revoke execute on function app.phones_emptied_with_another(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.phones_emptied_with_another(uuid) to app_user, app_reader;
