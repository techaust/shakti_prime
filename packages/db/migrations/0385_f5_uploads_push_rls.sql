-- F5 Uploads, push, navigation and the version gate (docs/03-roadmap-appendix/phase4.md §9.2,
-- docs/runs/phase4/f5-uploads-push.md points 6 and 10): the field app's phones become push targets
-- for four kinds of notice, and every sign-out clears a phone's push token.
--
-- app_user still reads no push_token (0248's column grant is unchanged): the notify worker
-- (system:workers, notifications.send) reads a recipient's live phones through
-- app.notice_phone_targets() and forgets a token FCM says is gone through
-- app.forget_phone_push_tokens(), both definers behind app.require_notice_sender() as 0119's are.

-- 1. A signed-out phone keeps no push token. Every path that signs a phone out sets revoked_at:
--    the app's revoke, the web's field.device.revoke, a reused refresh token, each of F1's account
--    reasons and another person's sign-in on the installation (auth_service and app_user alike).
--    A trigger clears the token in the same statement, whoever signs it out, without a column
--    grant: a BEFORE trigger's change to NEW is not a column the statement names. The phone
--    targets' definer also ignores a revoked row, so this is the second guard.
create or replace function app.mobile_devices_clear_push_token() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.revoked_at is not null then
    new.push_token := null;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.mobile_devices_clear_push_token() from public, readonly_reporter;
--> statement-breakpoint
create trigger clear_push_token before insert or update on mobile_devices
  for each row execute function app.mobile_devices_clear_push_token();
--> statement-breakpoint
-- The phones signed out before this migration held their token; none is kept.
update mobile_devices set push_token = null where revoked_at is not null and push_token is not null;
--> statement-breakpoint

-- 2. app.notice_phone_targets(company, people): each recipient's live phones with a push token,
--    for the notify worker (notifications.send in the company): not signed out, the refresh
--    token not past its end, and the person one who may receive notices in the company. Answers
--    the person and the token, oldest sign-in first; nothing else of the phone.
create or replace function app.notice_phone_targets(p_entity smallint, p_users uuid[])
  returns table (user_id uuid, push_token text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select d.user_id, d.push_token
      from public.mobile_devices d
     where d.user_id = any (coalesce(p_users, '{}'::uuid[]))
       and d.revoked_at is null
       and d.refresh_expires_at > now()
       and d.push_token is not null
       and app.notice_recipient_ok(d.user_id, p_entity)
     order by d.user_id, d.signed_in_at, d.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_phone_targets(smallint, uuid[]) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_phone_targets(smallint, uuid[]) to app_user;
--> statement-breakpoint

-- 3. app.forget_phone_push_tokens(company, tokens): the tokens FCM answered as gone (unregistered,
--    or not a token) are cleared from the phones of the company's people, so no push goes to them
--    again; the phone stays signed in and sends its new token when it has one. Answers how many
--    phones it cleared.
create or replace function app.forget_phone_push_tokens(p_entity smallint, p_tokens text[])
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cleared integer;
begin
  perform app.require_notice_sender(p_entity);
  update public.mobile_devices d
     set push_token = null
   where d.push_token = any (coalesce(p_tokens, '{}'::text[]))
     and exists (select 1 from public.user_entity_roles uer
                  where uer.user_id = d.user_id and uer.entity_id = p_entity);
  get diagnostics v_cleared = row_count;
  return v_cleared;
end
$$;
--> statement-breakpoint
revoke execute on function app.forget_phone_push_tokens(smallint, text[]) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.forget_phone_push_tokens(smallint, text[]) to app_user;
--> statement-breakpoint

-- 4. app.notice_visit_people(company, visit): who a visit's notice is for (the notify worker,
--    notifications.send): its engineer, or each member of its crew, who may receive notices in the
--    company; with the visit's project, state and start as they stand now, so the worker tells a
--    confirmed visit at the time its event named and a cancelled one. Ids only.
create or replace function app.notice_visit_people(p_entity smallint, p_slot uuid)
  returns table (user_id uuid, project_id uuid, state text, starts_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select w.uid, s.project_id, s.state, s.starts_at
      from public.schedule_slots s
      join lateral (
        select s.engineer_id as uid where s.engineer_id is not null
        union
        select cm.person_id from public.crew_members cm
         where cm.crew_id = s.crew_id and cm.entity_id = s.entity_id) w on true
     where s.id = p_slot
       and s.entity_id = p_entity
       and app.notice_recipient_ok(w.uid, p_entity)
     order by w.uid;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_visit_people(smallint, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_visit_people(smallint, uuid) to app_user;
--> statement-breakpoint

-- 5. app.notice_qc_submitter(company, inspection): the person who submitted a turned-down quality
--    check, while they are on its project (project_assignments) and may receive notices in the
--    company; with the project. Nothing for an inspection that is not rejected. Ids only.
create or replace function app.notice_qc_submitter(p_entity smallint, p_inspection uuid)
  returns table (user_id uuid, project_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select q.submitted_by, q.project_id
      from public.qc_inspections q
     where q.id = p_inspection
       and q.entity_id = p_entity
       and q.state = 'rejected'
       and exists (select 1 from public.project_assignments pa
                    where pa.project_id = q.project_id and pa.person_id = q.submitted_by)
       and app.notice_recipient_ok(q.submitted_by, p_entity);
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_qc_submitter(smallint, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_qc_submitter(smallint, uuid) to app_user;
--> statement-breakpoint

-- 6. app.notice_dispatch_project_people(company, dispatch): the people on the live project of a
--    delivery's order (project_assignments; a cancelled project of the order is not told) who may
--    receive notices in the company, with the project; nothing for a collection, a transfer or an
--    order with no live project. Ids only.
create or replace function app.notice_dispatch_project_people(p_entity smallint, p_dispatch uuid)
  returns table (user_id uuid, project_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select pa.person_id, p.id
      from public.dispatches d
      join public.projects p
        on p.sales_order_id = d.sales_order_id and p.entity_id = d.entity_id
       and p.state <> 'cancelled'
      join public.project_assignments pa on pa.project_id = p.id
     where d.id = p_dispatch
       and d.entity_id = p_entity
       and d.kind = 'delivery'
       and app.notice_recipient_ok(pa.person_id, p_entity)
     order by pa.person_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_dispatch_project_people(smallint, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_dispatch_project_people(smallint, uuid) to app_user;
