-- fu-phone-empty (docs/07-security.md §2, Mobile): the office signs a phone reported lost out and
-- has the app remove everything it keeps, the work not yet sent included. The order is a pair of
-- columns on the phone's row. app_user writes the order and takes it back, and nothing more; when
-- the phone was told, when it said it was done and what went are the auth module's (auth_service),
-- which holds update on the whole row since F1.

-- 1. Grants. The order's state holds no secret: the request roles read it as the other columns of
--    Phones (row security keeps the rows to those they may see).
grant select (empty_asked_at, empty_asked_by, empty_told_at, emptied_at, emptied_changes,
              emptied_photos)
  on mobile_devices to app_user, app_reader;
--> statement-breakpoint
grant update (empty_asked_at, empty_asked_by) on mobile_devices to app_user;
--> statement-breakpoint

-- 2. The guard. Three update policies reach a phone's row (mobile_devices_revoke, _sign_out_own and
--    _account_change), and only the first is about field.device.revoke, so the order's rules stand
--    here, for whoever writes:
--    - an order, and taking it back, only by a holder of field.device.revoke whom the revoke policy
--      lets reach the person: their grant at all in a request for every active company, or, at either
--      scope, a person who holds a role in a company of the request. An order names its giver;
--    - no order on a phone someone else has signed in on since: their work would go with it, so it
--      is given from their own row. app_user cannot read the installation's id, so this is found
--      here, with the reason as the constraint's name;
--    - an order stands until it is carried out: given once, and taken back only while the phone has
--      not been told, for it may already be empty; when it was told is kept as first written;
--    - the row of an emptied phone never changes again.
--    The row is locked before a BEFORE trigger runs, and each statement here reads what has been
--    committed by then: a sign-in on the installation locks every row of it first, so whichever of
--    the two comes second sees the other.
create or replace function app.mobile_devices_guard_empty() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if old.emptied_at is not null then
    raise exception 'the phone has been emptied'
      using errcode = '23514', constraint = 'mobile_devices_emptied_final';
  end if;

  if (new.empty_asked_at, new.empty_asked_by)
       is distinct from (old.empty_asked_at, old.empty_asked_by) then
    if not coalesce(
         (app.has_perm('field.device.revoke:all') and app.request_covers_group())
         or ((app.has_perm('field.device.revoke:all') or app.has_perm('field.device.revoke:entity'))
             and exists (select 1 from public.user_entity_roles uer
                          where uer.user_id = new.user_id
                            and uer.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))),
         false) then
      raise exception 'field.device.revoke for a company of the person is required'
        using errcode = '42501', constraint = 'mobile_devices_empty_outside';
    end if;
    if new.empty_asked_at is not null and new.empty_asked_by is distinct from app.user_id() then
      raise exception 'an order names who gives it' using errcode = '42501';
    end if;
    if old.empty_told_at is not null
       or (old.empty_asked_at is not null and new.empty_asked_at is not null) then
      raise exception 'an order stands on the phone'
        using errcode = '23514', constraint = 'mobile_devices_empty_stands';
    end if;
    if new.empty_asked_at is not null
       and exists (select 1 from public.mobile_devices o
                    where o.device_id = new.device_id and o.user_id <> new.user_id
                      and (o.revoked_at is null or o.signed_in_at > new.signed_in_at)) then
      raise exception 'someone else has signed in on the phone since'
        using errcode = '23514', constraint = 'mobile_devices_used_by_another';
    end if;
  end if;

  if old.empty_told_at is not null and new.empty_told_at is distinct from old.empty_told_at then
    raise exception 'when the phone was told is kept'
      using errcode = '23514', constraint = 'mobile_devices_empty_stands';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.mobile_devices_guard_empty() from public, readonly_reporter;
--> statement-breakpoint
-- A sync writes this row at every call and touches none of the order's columns: the function runs
-- only where one of them has a part.
create trigger guard_empty before update on mobile_devices
  for each row
  when (old.emptied_at is not null
        or old.empty_told_at is distinct from new.empty_told_at
        or old.empty_asked_at is distinct from new.empty_asked_at
        or old.empty_asked_by is distinct from new.empty_asked_by)
  execute function app.mobile_devices_guard_empty();
