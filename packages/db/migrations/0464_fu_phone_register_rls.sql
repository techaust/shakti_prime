-- fu-phone-empty, the register of privacy incidents (docs/07-security.md §2, Mobile, and §5): a lost
-- phone being emptied is told to the people who keep the register, and an incident recorded for it
-- says by itself when the phone said it was empty.

-- 1. Who that notice is for: the active people whose role in the company holds privacy.write (the
--    Executives), but the one who gave the order; only while the order stands and the phone's
--    person works in the company. It answers whose phone it is, who asked and when, which name the
--    notice and make it one an order.
create or replace function app.notice_emptied_phone_people(p_entity smallint, p_phone uuid)
  returns table (user_id uuid, person_id uuid, asked_by uuid, asked_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select distinct uer.user_id, d.user_id, d.empty_asked_by, d.empty_asked_at
      from public.mobile_devices d
      join public.user_entity_roles uer on uer.entity_id = p_entity
      join public.role_permissions rp on rp.role_id = uer.role_id
     where d.id = p_phone
       and d.empty_asked_at is not null
       and exists (select 1 from public.user_entity_roles own
                    where own.user_id = d.user_id and own.entity_id = p_entity)
       and rp.permission_key = 'privacy.write'
       and uer.user_id <> d.empty_asked_by
       and app.notice_recipient_ok(uer.user_id, p_entity)
     order by uer.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_emptied_phone_people(smallint, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_emptied_phone_people(smallint, uuid) to app_user;
--> statement-breakpoint

-- 2. An incident about a phone, as it is recorded: the phone's person works in the incident's
--    company, and the phone's own word that it is empty comes along when it was said before. The
--    phone's row is held (for share), so a phone that says it at this moment is seen here, or sees
--    the incident in 3. The insert policy already holds privacy.write for the company; the link and
--    the time are in no update grant.
create or replace function app.privacy_incidents_phone() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  new.phone_emptied_at := null;
  if new.mobile_device_id is null then
    return new;
  end if;
  select d.user_id, d.emptied_at into v_user, new.phone_emptied_at
    from public.mobile_devices d where d.id = new.mobile_device_id for share;
  if not exists (select 1 from public.user_entity_roles uer
                  where uer.user_id = v_user and uer.entity_id = new.entity_id) then
    raise exception 'the person of the phone works in another company'
      using errcode = '23514', constraint = 'privacy_incidents_phone_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_incidents_phone() from public, readonly_reporter;
--> statement-breakpoint
create trigger privacy_incidents_phone before insert on privacy_incidents
  for each row execute function app.privacy_incidents_phone();
--> statement-breakpoint

-- 3. The phone says it is empty (the auth module writes that, once): every incident of this order
--    gets the time, a closed one too, since the register keeps what became of the phone. An
--    incident closed before the order was given belongs to an earlier loss of the same phone.
create or replace function app.mobile_devices_emptied_incidents() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  update public.privacy_incidents i
     set phone_emptied_at = new.emptied_at
   where i.mobile_device_id = new.id
     and i.phone_emptied_at is null
     and (i.closed_at is null or i.created_at >= new.empty_asked_at);
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.mobile_devices_emptied_incidents() from public, readonly_reporter;
--> statement-breakpoint
create trigger emptied_incidents after update on mobile_devices
  for each row
  when (old.emptied_at is null and new.emptied_at is not null)
  execute function app.mobile_devices_emptied_incidents();
--> statement-breakpoint

-- 4. A closed incident is final but for that time, written once. The rest of the guard is as it was.
create or replace function app.privacy_incidents_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_old_len integer := jsonb_array_length(old.steps_json);
begin
  if old.closed_at is not null then
    if old.phone_emptied_at is null and new.phone_emptied_at is not null
       and (to_jsonb(new) - 'phone_emptied_at') = (to_jsonb(old) - 'phone_emptied_at') then
      return new;
    end if;
    raise exception 'privacy incident % is closed', old.id
      using errcode = 'check_violation', constraint = 'privacy_incident_closed';
  end if;
  if (old.board_notified_at is not null
      and new.board_notified_at is distinct from old.board_notified_at)
     or (old.people_notified_at is not null
         and new.people_notified_at is distinct from old.people_notified_at) then
    raise exception 'privacy incident %: when someone was told stands once recorded', old.id
      using errcode = 'check_violation', constraint = 'privacy_incident_notified';
  end if;
  -- The response's steps are only ever added to.
  if jsonb_array_length(new.steps_json) < v_old_len
     or (v_old_len > 0
         and (select jsonb_agg(s.step order by s.n)
                from jsonb_array_elements(new.steps_json) with ordinality as s(step, n)
               where s.n <= v_old_len) is distinct from old.steps_json) then
    raise exception 'privacy incident %: its steps are only added to', old.id
      using errcode = 'check_violation', constraint = 'privacy_incident_steps';
  end if;
  return new;
end
$$;
