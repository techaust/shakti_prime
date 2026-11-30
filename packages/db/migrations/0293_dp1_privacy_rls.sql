-- DP1 privacy rights (docs/runs/phase7/dp1-privacy-rights.md, BLUEPRINT §7.5, SECURITY §5): row
-- security, grants, guards and definers for a person's rights requests (privacy_requests), the
-- privacy incident register (privacy_incidents) and each company's grievance contact
-- (privacy_contacts), and the `privacy_export` file an access request is answered by.
-- Each table belongs to one company. It is read with privacy.read for the company (the Executive,
-- and the General Manager for theirs) and written with privacy.write, which only the Executive role
-- may hold (app.role_may_hold, below). An access request's export is built by the platform's
-- workers alone (privacy.export.build, platform-only), which read the person's records through
-- one definer, only for a request an Executive asked an export of, and record the file on the
-- request through another; the file is read with privacy.read through its request until it
-- expires.

-- 1. The platform-only permissions, the latest list (TC2's) with the export's.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- DP1 the export of a person's records
               'privacy.export.build']::text[]
$$;
--> statement-breakpoint

-- 2. Who may hold a permission at all: the latest definition (0223) with privacy.write, the
--    Executive's alone (SECURITY §3.1), as every admin.* permission is.
create or replace function app.role_may_hold(p_role_key text, p_permission_key text) returns boolean
  language sql immutable set search_path = '' as $$
  select case
    when p_permission_key = any (app.platform_only_permissions()) then p_role_key like 'system:%'
    when p_permission_key = 'agents.note.write' then p_role_key like 'agent:%'
    when p_permission_key like 'admin.%' or p_permission_key = 'integrations.dlq.replay'
         or p_permission_key = 'privacy.write'
      then p_role_key = 'executive'
    when p_permission_key = 'finance.cost.read' then p_role_key in ('executive', 'accounts')
    when p_permission_key = 'procurement.rate.read'
      then p_role_key in ('executive', 'inventory_manager', 'accounts')
    else true
  end
$$;
--> statement-breakpoint

-- 3. updated_at
create trigger set_updated_at before update on privacy_requests
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on privacy_incidents
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on privacy_contacts
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 4. privacy_requests: by company; each permission test an initplan, run once per query. A
--    request is logged as received, with no step, export or erasure yet; a person changes only
--    the step columns and asks for an export (column grants); the export and the erasure are
--    recorded by their definers alone.
alter table privacy_requests enable row level security;
--> statement-breakpoint
alter table privacy_requests force row level security;
--> statement-breakpoint
create policy privacy_requests_read on privacy_requests for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.read:entity')));
--> statement-breakpoint
create policy privacy_requests_insert on privacy_requests for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.write:entity'))
  and state = 'received'
  and handled_by is null
  and export_requested_at is null
  and erased_at is null
  and created_by = (select app.user_id()));
--> statement-breakpoint
create policy privacy_requests_update on privacy_requests for update to app_user
  using (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity')))
  with check (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity'))
    and updated_by = (select app.user_id()));
--> statement-breakpoint
revoke all on privacy_requests
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on privacy_requests to app_user;
--> statement-breakpoint
grant update (state, state_changed_at, handled_by, answer, refused_reason, closed_at,
              export_requested_at, export_requested_file_id, updated_at, updated_by)
  on privacy_requests to app_user;
--> statement-breakpoint
grant select on privacy_requests to app_reader;
--> statement-breakpoint

-- 5. Each update is one step of the privacy_request machine, or, while the request is in hand, the
--    export or the erasure, whoever writes: an answered or refused request is final; the state
--    moves only along the machine's transitions, with privacy.write; a step changes only its own
--    columns; an erasure, once recorded, stands. The table's checks keep an export to an access
--    request and an erasure to an erasure request.
create or replace function app.privacy_requests_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_allowed text[];
  v_changed text[];
begin
  if old.state in ('answered', 'refused') then
    raise exception 'privacy request % is %', old.id, old.state
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  case
    when old.state = 'received' and new.state = 'in_progress' then
      v_allowed := array['handled_by'];
    when old.state = 'in_progress' and new.state = 'answered' then
      v_allowed := array['handled_by', 'answer', 'closed_at'];
    when old.state in ('received', 'in_progress') and new.state = 'refused' then
      v_allowed := array['handled_by', 'refused_reason', 'closed_at'];
    when old.state = 'in_progress' and new.state = 'in_progress' then
      v_allowed := array['export_requested_at', 'export_requested_file_id', 'export_file_id',
                         'export_expires_at', 'export_counts', 'erased_at', 'erasure_json'];
    else
      raise exception 'privacy request % cannot go from % to %', old.id, old.state, new.state
        using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end case;
  if new.state is distinct from old.state and not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required for a step of privacy request %', old.id
      using errcode = 'insufficient_privilege';
  end if;
  v_changed := array_remove(array[
    case when new.kind is distinct from old.kind then 'kind' end,
    case when new.subject_kind is distinct from old.subject_kind then 'subject_kind' end,
    case when new.opportunity_id is distinct from old.opportunity_id then 'opportunity_id' end,
    case when new.contact_id is distinct from old.contact_id then 'contact_id' end,
    case when new.employee_id is distinct from old.employee_id then 'employee_id' end,
    case when new.details is distinct from old.details then 'details' end,
    case when new.received_on is distinct from old.received_on then 'received_on' end,
    case when new.due_on is distinct from old.due_on then 'due_on' end,
    case when new.handled_by is distinct from old.handled_by then 'handled_by' end,
    case when new.answer is distinct from old.answer then 'answer' end,
    case when new.refused_reason is distinct from old.refused_reason then 'refused_reason' end,
    case when new.closed_at is distinct from old.closed_at then 'closed_at' end,
    case when new.export_requested_at is distinct from old.export_requested_at
         then 'export_requested_at' end,
    case when new.export_requested_file_id is distinct from old.export_requested_file_id
         then 'export_requested_file_id' end,
    case when new.export_file_id is distinct from old.export_file_id then 'export_file_id' end,
    case when new.export_expires_at is distinct from old.export_expires_at
         then 'export_expires_at' end,
    case when new.export_counts is distinct from old.export_counts then 'export_counts' end,
    case when new.erased_at is distinct from old.erased_at then 'erased_at' end,
    case when new.erasure_json is distinct from old.erasure_json then 'erasure_json' end
  ], null);
  if not (v_changed <@ v_allowed) then
    raise exception 'privacy request %: the step to % changes only its own columns', old.id, new.state
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  if old.erased_at is not null
     and (new.erased_at is distinct from old.erased_at
          or new.erasure_json is distinct from old.erasure_json) then
    raise exception 'privacy request %: an erasure stands once recorded', old.id
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger privacy_requests_guard before update on privacy_requests
  for each row execute function app.privacy_requests_guard();
--> statement-breakpoint

-- 6. privacy_incidents: by company, as the requests. A person records an incident, when the Board
--    and the people affected were told (each once), each step of the response (appended) and its
--    close; a closed incident is final.
alter table privacy_incidents enable row level security;
--> statement-breakpoint
alter table privacy_incidents force row level security;
--> statement-breakpoint
create policy privacy_incidents_read on privacy_incidents for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.read:entity')));
--> statement-breakpoint
create policy privacy_incidents_insert on privacy_incidents for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.write:entity'))
  and closed_at is null
  and created_by = (select app.user_id()));
--> statement-breakpoint
create policy privacy_incidents_update on privacy_incidents for update to app_user
  using (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity')))
  with check (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity'))
    and updated_by = (select app.user_id()));
--> statement-breakpoint
revoke all on privacy_incidents
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on privacy_incidents to app_user;
--> statement-breakpoint
grant update (board_notified_at, people_notified_at, steps_json, closed_at, updated_at, updated_by)
  on privacy_incidents to app_user;
--> statement-breakpoint
grant select on privacy_incidents to app_reader;
--> statement-breakpoint
create or replace function app.privacy_incidents_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_old_len integer := jsonb_array_length(old.steps_json);
begin
  if old.closed_at is not null then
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
--> statement-breakpoint
create trigger privacy_incidents_guard before update on privacy_incidents
  for each row execute function app.privacy_incidents_guard();
--> statement-breakpoint

-- 7. privacy_contacts: the company's grievance officer, read with privacy.read and set with
--    privacy.write for the company. The privacy notice and the landing page read every company's
--    through app.privacy_grievance_contacts() below, since the client publishes it.
alter table privacy_contacts enable row level security;
--> statement-breakpoint
alter table privacy_contacts force row level security;
--> statement-breakpoint
create policy privacy_contacts_read on privacy_contacts for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.read:entity')));
--> statement-breakpoint
create policy privacy_contacts_insert on privacy_contacts for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.write:entity'))
  and created_by = (select app.user_id()));
--> statement-breakpoint
create policy privacy_contacts_update on privacy_contacts for update to app_user
  using (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity')))
  with check (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('privacy.write:entity'))
    and updated_by = (select app.user_id()));
--> statement-breakpoint
revoke all on privacy_contacts
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on privacy_contacts to app_user;
--> statement-breakpoint
grant update (name, email, phone, updated_at, updated_by) on privacy_contacts to app_user;
--> statement-breakpoint
grant select on privacy_contacts to app_reader;
--> statement-breakpoint

-- The grievance contacts the client published, of every live company, for the public privacy
-- notice and landing page: an exception to the permission rule of DATABASE §4.1, since the
-- contact is published to everyone by design. It answers only the company's brand name and the
-- contact, and needs a request context.
create or replace function app.privacy_grievance_contacts()
  returns table (entity_id smallint, brand_name text, name text, email text, phone text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null then
    raise exception 'a request context is required' using errcode = '42501';
  end if;
  return query
    select c.entity_id, e.brand_name, c.name, c.email, c.phone
      from public.privacy_contacts c
      join public.entities e on e.id = c.entity_id and e.archived_at is null
     order by c.entity_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_grievance_contacts() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_grievance_contacts() to app_user, app_reader;
--> statement-breakpoint

-- 8. The `privacy_export` file: its purpose's grant, the latest definition (U2's) with the export
--    written by the workers alone; read only through its request (the policy below), so the
--    general read rule names nothing for it.
create or replace function app.file_purpose_grant(p_purpose text, p_access text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_access
    when 'write' then case p_purpose
      when 'import' then 'imports.write:entity'
      when 'quote_pdf' then 'files.process:entity'
      when 'signed_quote' then 'sales.quote.send:own'
      when 'entity_logo' then 'admin.entities.write:all'
      when 'letterhead' then 'admin.entities.write:all'
      when 'print_proof' then 'files.process:entity'
      when 'knowledge' then 'knowledge.vault.write:all'
      when 'consent_evidence' then 'crm.account.write:own'
      when 'vendor_quote' then 'procurement.rate.read:entity'
      when 'label_sheet' then 'files.process:entity'
      when 'proforma_pdf' then 'files.process:entity'
      when 'purchase_order_pdf' then 'files.process:entity'
      when 'privacy_export' then 'privacy.export.build:entity'
    end
    when 'read' then case p_purpose
      when 'import' then 'imports.write'
      when 'quote_pdf' then 'crm.lead.read'
      when 'signed_quote' then 'crm.lead.read'
      when 'entity_logo' then 'company'
      when 'letterhead' then 'company'
      when 'print_proof' then 'admin.entities.write'
      when 'consent_evidence' then 'crm.account.write'
      when 'vendor_quote' then 'procurement.rate.read'
      when 'label_sheet' then 'inventory.stock.move'
      when 'proforma_pdf' then 'finance.read'
      when 'purchase_order_pdf' then 'procurement.rate.read'
    end
  end
$$;
--> statement-breakpoint
-- A person's export is read with privacy.read for the company while the request it answers names
-- it and it has not expired; once expired, or replaced by a newer one, no person opens it.
create policy files_privacy_export_read on files for select to app_user, app_reader using (
  purpose = 'privacy_export'
  and entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('privacy.read:entity'))
  and exists (select 1 from privacy_requests r
               where r.export_file_id = files.id and r.entity_id = files.entity_id
                 and r.export_expires_at > now()));
--> statement-breakpoint

-- 9. The export's definers. Each checks privacy.export.build for a company in the request.
create or replace function app.require_privacy_export_build(p_entity smallint) returns void
  language plpgsql stable set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.export.build:entity') then
    raise exception 'privacy.export.build is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.require_privacy_export_build(smallint) from public, readonly_reporter;
--> statement-breakpoint

-- The records of the person an access request is about, for its export of the file named: null
-- unless the request is an access request in hand whose latest export asked for that file. The
-- person's customer records (their people, phones, sites and consents; ADR 0008 shares them across
-- the companies) and what this company holds of them (leads, timeline notes, calls, tasks, quotes,
-- orders, WhatsApp messages, warranty claims, projects); or, for someone on the staff, their staff
-- record and leave. Only the columns the export lists, never a cost, a margin, a supplier's rate,
-- a bank detail or a lead source's cost model; the worker masks phones, identity numbers and free
-- text before anything is written (packages/domain/src/privacy/export.ts).
create or replace function app.privacy_export_records(p_entity smallint, p_request uuid, p_file uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_accounts uuid[];
  v_contacts uuid[];
  v_leads uuid[];
begin
  perform app.require_privacy_export_build(p_entity);
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state <> 'in_progress'
     or r.export_requested_file_id is distinct from p_file then
    return null;
  end if;
  if r.subject_kind = 'employee' then
    return jsonb_build_object(
      'employee', (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', e.name, 'phone', e.phone, 'office', e.office,
                     'joinedOn', e.joined_on, 'leftOn', e.left_on)), '[]'::jsonb)
                     from public.employees e
                    where e.id = r.employee_id and e.entity_id = p_entity),
      'leave', (select coalesce(jsonb_agg(jsonb_build_object(
                  'type', lt.name, 'fromDate', l.from_date, 'toDate', l.to_date, 'days', l.days,
                  'state', l.state, 'note', l.note, 'decisionNote', l.decision_note,
                  'askedAt', l.created_at) order by l.from_date, l.id), '[]'::jsonb)
                  from public.leave_requests l
                  join public.leave_types lt on lt.id = l.leave_type_id
                 where l.employee_id = r.employee_id and l.entity_id = p_entity));
  end if;
  if r.subject_kind = 'lead' then
    v_accounts := array(select o.account_id from public.opportunities o
                         where o.id = r.opportunity_id and o.entity_id = p_entity);
    v_contacts := array(select ac.contact_id from public.account_contacts ac
                         where ac.account_id = any (v_accounts));
  else
    v_contacts := array[r.contact_id];
    v_accounts := array(select ac.account_id from public.account_contacts ac
                          join public.account_entities ae
                            on ae.account_id = ac.account_id and ae.entity_id = p_entity
                         where ac.contact_id = r.contact_id);
  end if;
  v_leads := array(select o.id from public.opportunities o
                    where o.entity_id = p_entity and o.account_id = any (v_accounts));
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'name', c.name, 'email', c.email, 'language', c.preferred_language,
                 'addedAt', c.created_at) order by c.created_at, c.id), '[]'::jsonb)
                 from public.contacts c where c.id = any (v_contacts)),
    'phones', (select coalesce(jsonb_agg(jsonb_build_object(
                 'person', c.name, 'phone', p.e164, 'primary', p.is_primary,
                 'whatsapp', p.is_whatsapp, 'dnd', p.is_dnd) order by p.created_at, p.id), '[]'::jsonb)
                 from public.contact_phones p join public.contacts c on c.id = p.contact_id
                where p.contact_id = any (v_contacts)),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', a.name, 'type', a.type, 'gstin', a.gstin, 'addedAt', a.created_at)
                    order by a.created_at, a.id), '[]'::jsonb)
                    from public.accounts a where a.id = any (v_accounts)),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object(
                'type', s.type, 'address', s.address, 'village', s.village, 'tehsil', s.tehsil,
                'district', s.district, 'stateCode', s.state_code, 'pin', s.pin,
                'latitude', s.lat, 'longitude', s.lng) order by s.created_at, s.id), '[]'::jsonb)
                from public.customer_sites s where s.account_id = any (v_accounts)),
    'consents', (select coalesce(jsonb_agg(jsonb_build_object(
                   'person', c.name, 'channel', k.channel, 'purpose', k.purpose,
                   'source', k.source, 'textVersion', k.text_version, 'givenAt', k.given_at,
                   'withdrawnAt', k.withdrawn_at) order by k.created_at, k.id), '[]'::jsonb)
                   from public.consents k join public.contacts c on c.id = k.contact_id
                  where k.contact_id = any (v_contacts)),
    'leads', (select coalesce(jsonb_agg(jsonb_build_object(
                'stage', st.name, 'state', o.state, 'source', ls.name,
                'createdAt', o.created_at, 'qualifiedAt', o.qualified_at,
                'anonymisedAt', o.anonymised_at) order by o.created_at, o.id), '[]'::jsonb)
                from public.opportunities o
                join public.pipeline_stages st on st.id = o.stage_id
                left join public.lead_sources ls on ls.id = o.source_id
               where o.id = any (v_leads)),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                   'type', t.type, 'note', t.body, 'at', t.created_at)
                   order by t.created_at, t.id), '[]'::jsonb)
                   from public.activities t
                  where t.entity_id = p_entity
                    and (t.account_id = any (v_accounts) or t.opportunity_id = any (v_leads))),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object(
                'direction', k.direction, 'outcome', d.label, 'startedAt', k.started_at,
                'seconds', k.duration_s) order by k.started_at, k.id), '[]'::jsonb)
                from public.calls k
                left join public.call_dispositions d on d.id = k.disposition_id
               where k.entity_id = p_entity and k.opportunity_id = any (v_leads)),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', t.kind, 'title', t.title, 'dueAt', t.due_at, 'state', t.state)
                order by t.created_at, t.id), '[]'::jsonb)
                from public.tasks t
               where t.entity_id = p_entity
                 and (t.account_id = any (v_accounts) or t.opportunity_id = any (v_leads))),
    'quotes', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', q.quote_no, 'state', q.state, 'total', q.grand_total,
                 'createdAt', q.created_at, 'validUntil', q.valid_until)
                 order by q.created_at, q.id), '[]'::jsonb)
                 from public.quotes q
                where q.entity_id = p_entity and q.account_id = any (v_accounts)),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', so.so_no, 'state', so.state, 'total', so.grand_total,
                 'createdAt', so.created_at) order by so.created_at, so.id), '[]'::jsonb)
                 from public.sales_orders so
                where so.entity_id = p_entity and so.account_id = any (v_accounts)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                   'direction', m.direction, 'kind', m.kind, 'text', m.body_masked,
                   'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                   from public.whatsapp_threads th
                   join public.whatsapp_messages m
                     on m.thread_id = th.id and m.entity_id = th.entity_id
                  where th.entity_id = p_entity and th.account_id = any (v_accounts)),
    'warranty_claims', (select coalesce(jsonb_agg(jsonb_build_object(
                          'number', w.claim_no, 'state', w.state, 'fault', w.reported_fault,
                          'createdAt', w.created_at) order by w.created_at, w.id), '[]'::jsonb)
                          from public.warranty_claims w
                         where w.entity_id = p_entity and w.account_id = any (v_accounts)),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'number', pj.project_no, 'state', pj.state, 'segment', pj.segment,
                   'createdAt', pj.created_at, 'handedOverAt', pj.handed_over_at)
                   order by pj.created_at, pj.id), '[]'::jsonb)
                   from public.projects pj
                  where pj.entity_id = p_entity and pj.account_id = any (v_accounts)));
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_export_records(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_export_records(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- Records a built export on its request: the file (a ready `privacy_export` of the company, under
-- its own key), when it expires and the rows of each part. False, changing nothing, when the
-- request no longer wants that file: answered or refused, or an export asked for again since; a
-- newer file replaces an older one.
create or replace function app.attach_privacy_export(
  p_entity smallint,
  p_request uuid,
  p_file uuid,
  p_expires_at timestamptz,
  p_counts jsonb
) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
begin
  perform app.require_privacy_export_build(p_entity);
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = p_entity
                    and f.purpose = 'privacy_export' and f.status = 'ready'
                    and f.deleted_at is null
                    and f.key = p_entity::text || '/privacy_export/' || p_file::text || '.zip') then
    raise exception 'the export file is not a ready export of the company'
      using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_counts) is distinct from 'object' then
    raise exception 'the export counts are an object' using errcode = 'check_violation';
  end if;
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity
     for update;
  if not found or r.kind <> 'access' or r.state <> 'in_progress'
     or r.export_requested_file_id is distinct from p_file then
    return false;
  end if;
  update public.privacy_requests
     set export_file_id = p_file, export_expires_at = p_expires_at, export_counts = p_counts
   where id = p_request;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_privacy_export(smallint, uuid, uuid, timestamptz, jsonb)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_privacy_export(smallint, uuid, uuid, timestamptz, jsonb)
  to app_user;
