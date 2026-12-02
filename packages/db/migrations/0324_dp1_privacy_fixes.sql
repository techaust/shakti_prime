-- DP1's fix round (docs/runs/phase7/dp1-privacy-rights.md, Review findings 1, 3, 4, 5, 7, 8, 9).
-- 1. The grievance contacts the public pages show are read with no principal, through a definer
--    that answers only the published columns, callable by both pools (finding 7).
-- 2. A sizing's inputs may be cleared by an erasure, and by nothing else (finding 5).
-- 3. A copy holds only what is about its person (finding 1), with the lead qualification answers,
--    sizings, payments, loans, serials and the person's WhatsApp files (finding 5).
-- 4. The erasure keeps a customer only for its tax and accounting records (finding 4), erases a
--    lead's people only where every customer of theirs is erased (finding 9), clears the
--    qualification answers, the sizings' inputs and the person's WhatsApp files (finding 5), and,
--    for one person of a customer with others, blanks the audit and import rows holding their name
--    or number and removes the recordings of calls to their numbers (finding 3). The files it
--    removes are marked deleted and answered, so the worker deletes their bytes.
-- 5. The sweep lists the copies due and marks deleted only those whose bytes the store deleted, so
--    a key the store refused is tried again at the next run (finding 8).

-- 1. The published grievance contacts.
drop function if exists app.privacy_grievance_contacts();
--> statement-breakpoint
-- An exception to the permission rule of DATABASE §4.1: the contact is published to everyone by
-- design, so it needs no principal; it answers only the live companies' brand names and the
-- contacts' name, email and phone.
create or replace function app.published_grievance_contacts()
  returns table (entity_id smallint, brand_name text, name text, email text, phone text)
  language sql stable security definer set search_path = '' as $$
  select c.entity_id, e.brand_name, c.name, c.email, c.phone
    from public.privacy_contacts c
    join public.entities e on e.id = c.entity_id and e.archived_at is null
   order by c.entity_id
$$;
--> statement-breakpoint
revoke execute on function app.published_grievance_contacts() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.published_grievance_contacts() to app_user, app_reader;
--> statement-breakpoint

-- 2. sizings stay append-only, but for the clearing of the inputs of a sizing named in
--    `app.lead_anonymise_scope` (which only the retention job and the erasure write).
create or replace function app.sizings_append_only() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and new.inputs_json = '{}'::jsonb
     and (pg_catalog.to_jsonb(new) - 'inputs_json') = (pg_catalog.to_jsonb(old) - 'inputs_json')
     and app.in_lead_anonymise_scope(old.id::text) then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint
revoke execute on function app.sizings_append_only() from public, readonly_reporter;
--> statement-breakpoint
drop trigger if exists sizings_append_only on sizings;
--> statement-breakpoint
create trigger sizings_append_only before update or delete on sizings
  for each row execute function app.sizings_append_only();
--> statement-breakpoint

-- 3. The records of the person a case is about, for its export of the file named (0293's
--    definer, narrowed). For someone of a customer: their own name, email, phones and consents;
--    the chats on their numbers and the calls to them, with the files they sent; the timeline
--    entries naming them; and the customer-level records (the customer, its sites and leads, their
--    timeline, calls, tasks, qualification answers and sizings, its quotes, orders, payments,
--    loans, projects, warranty claims and products) only of the customers they are the only person
--    of. For a lead: the lead's own records (its site, timeline, calls, tasks, qualification
--    answers, sizings, quotes, orders and their payments, loans and projects, its chats and the
--    files sent on them), its customer, and the customer's person when it has only one. For
--    someone on the staff: their staff record and leave. Never a cost, a margin, a supplier's
--    rate, a bank detail or a lead source's cost model.
create or replace function app.privacy_export_records(p_entity smallint, p_request uuid, p_file uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_accounts uuid[];
  v_contacts uuid[];
  v_phones uuid[];
  v_leads uuid[];
  v_orders uuid[];
  v_threads uuid[];
  v_sites uuid[];
  v_calls uuid[];
  v_customer_wide boolean;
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
    v_leads := array[r.opportunity_id];
    -- The customer's person, when it has only one.
    v_contacts := array(select ac.contact_id from public.account_contacts ac
                         where ac.account_id = any (v_accounts)
                           and (select pg_catalog.count(*) from public.account_contacts x
                                 where x.account_id = ac.account_id) = 1);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    v_sites := array(select o.site_id from public.opportunities o
                      where o.id = r.opportunity_id and o.site_id is not null);
    -- The lead's chats with its person, or with no one named; never another person's.
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity and th.opportunity_id = r.opportunity_id
                          and (th.contact_phone_id is null or th.contact_phone_id = any (v_phones)));
    v_customer_wide := false;
  else
    v_contacts := array[r.contact_id];
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = r.contact_id);
    -- The customers of the company the person is the only person of.
    v_accounts := array(select ac.account_id from public.account_contacts ac
                          join public.account_entities ae
                            on ae.account_id = ac.account_id and ae.entity_id = p_entity
                         where ac.contact_id = r.contact_id
                           and not exists (select 1 from public.account_contacts x
                                            where x.account_id = ac.account_id
                                              and x.contact_id <> r.contact_id));
    v_leads := array(select o.id from public.opportunities o
                      where o.entity_id = p_entity and o.account_id = any (v_accounts));
    v_sites := array(select s.id from public.customer_sites s where s.account_id = any (v_accounts));
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity
                          and (th.contact_phone_id = any (v_phones) or th.account_id = any (v_accounts)));
    v_customer_wide := true;
  end if;
  v_orders := array(select so.id from public.sales_orders so
                     where so.entity_id = p_entity and so.opportunity_id = any (v_leads));
  -- The calls: those of the leads but to another person's number, and those to the person's.
  v_calls := array(select k.id from public.calls k
                    where k.entity_id = p_entity and k.opportunity_id = any (v_leads)
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.contact_phone_id is not null
                                         and not (pc.contact_phone_id = any (v_phones)))
                   union
                   select pc.call_id from public.provider_calls pc
                    where pc.entity_id = p_entity and pc.call_id is not null
                      and pc.contact_phone_id = any (v_phones));
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'name', c.name, 'email', c.email, 'language', c.preferred_language,
                 'addedAt', c.created_at) order by c.created_at, c.id), '[]'::jsonb)
                 from public.contacts c where c.id = any (v_contacts)),
    'phones', (select coalesce(jsonb_agg(jsonb_build_object(
                 'person', c.name, 'phone', p.e164, 'primary', p.is_primary,
                 'whatsapp', p.is_whatsapp, 'dnd', p.is_dnd) order by p.created_at, p.id), '[]'::jsonb)
                 from public.contact_phones p join public.contacts c on c.id = p.contact_id
                where p.id = any (v_phones)),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', a.name, 'type', a.type, 'gstin', a.gstin, 'addedAt', a.created_at)
                    order by a.created_at, a.id), '[]'::jsonb)
                    from public.accounts a where a.id = any (v_accounts)),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object(
                'type', s.type, 'address', s.address, 'village', s.village, 'tehsil', s.tehsil,
                'district', s.district, 'stateCode', s.state_code, 'pin', s.pin,
                'latitude', s.lat, 'longitude', s.lng) order by s.created_at, s.id), '[]'::jsonb)
                from public.customer_sites s where s.id = any (v_sites)),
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
    'qualifications', (select coalesce(jsonb_agg(jsonb_build_object(
                         'pumpDepthFt', q.pump_depth_ft, 'requiredHp', q.required_hp,
                         'monthlyBill', q.monthly_bill_rupees, 'roofAreaSqFt', q.roof_area_sq_ft,
                         'sanctionedLoadKw', q.sanctioned_load_kw,
                         'consumerNo', q.discom_consumer_no) order by q.created_at), '[]'::jsonb)
                         from public.lead_qualifications q
                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'sizings', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', z.kind, 'inputs', z.inputs_json::text, 'withinLimits', z.in_bounds,
                  'at', z.created_at) order by z.created_at, z.id), '[]'::jsonb)
                  from public.sizings z
                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                   'type', t.type, 'note', t.body, 'at', t.created_at)
                   order by t.created_at, t.id), '[]'::jsonb)
                   from public.activities t
                  where t.entity_id = p_entity
                    and (t.opportunity_id = any (v_leads)
                         or (v_customer_wide and t.account_id = any (v_accounts))
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
                    -- An entry naming another person is theirs.
                    and (t.payload_json ->> 'contactId' is null
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object(
                'direction', k.direction, 'outcome', d.label, 'startedAt', k.started_at,
                'seconds', k.duration_s) order by k.started_at, k.id), '[]'::jsonb)
                from public.calls k
                left join public.call_dispositions d on d.id = k.disposition_id
               where k.id = any (v_calls)),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', t.kind, 'title', t.title, 'dueAt', t.due_at, 'state', t.state)
                order by t.created_at, t.id), '[]'::jsonb)
                from public.tasks t
               where t.entity_id = p_entity
                 and (t.opportunity_id = any (v_leads)
                      or (v_customer_wide and t.account_id = any (v_accounts)))),
    'quotes', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', q.quote_no, 'state', q.state, 'total', q.grand_total,
                 'createdAt', q.created_at, 'validUntil', q.valid_until)
                 order by q.created_at, q.id), '[]'::jsonb)
                 from public.quotes q
                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', so.so_no, 'state', so.state, 'total', so.grand_total,
                 'createdAt', so.created_at) order by so.created_at, so.id), '[]'::jsonb)
                 from public.sales_orders so where so.id = any (v_orders)),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'order', so.so_no, 'label', pm.label, 'amount', pm.amount,
                   'paid', pm.paid_amount, 'state', pm.state, 'dueOn', pm.due_on)
                   order by so.created_at, pm.seq), '[]'::jsonb)
                   from public.payment_milestones pm
                   join public.sales_orders so on so.id = pm.sales_order_id
                  where pm.sales_order_id = any (v_orders)),
    'loans', (select coalesce(jsonb_agg(jsonb_build_object(
                'lender', cl.lender_name, 'amount', cl.amount, 'state', cl.state,
                'sanctioned', cl.sanctioned_amount, 'createdAt', cl.created_at)
                order by cl.created_at, cl.id), '[]'::jsonb)
                from public.customer_loans cl
               where cl.entity_id = p_entity and cl.sales_order_id = any (v_orders)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                   'direction', m.direction, 'kind', m.kind, 'text', m.body_masked,
                   'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                   from public.whatsapp_messages m
                  where m.thread_id = any (v_threads) and m.entity_id = p_entity),
    'media', (select coalesce(jsonb_agg(jsonb_build_object(
                'at', m.created_at, 'key', f.key, 'contentType', f.content_type)
                order by m.created_at, m.id), '[]'::jsonb)
                from public.whatsapp_messages m
                join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
               where m.thread_id = any (v_threads) and m.entity_id = p_entity
                 and m.direction = 'inbound' and f.status = 'ready' and f.deleted_at is null),
    'warranty_claims', (select coalesce(jsonb_agg(jsonb_build_object(
                          'number', w.claim_no, 'state', w.state, 'fault', w.reported_fault,
                          'createdAt', w.created_at) order by w.created_at, w.id), '[]'::jsonb)
                          from public.warranty_claims w
                         where v_customer_wide and w.entity_id = p_entity
                           and w.account_id = any (v_accounts)),
    'serials', (select coalesce(jsonb_agg(jsonb_build_object(
                  'product', i.name, 'serialNo', s.serial_no, 'deliveredAt', s.delivered_at,
                  'warrantyUntil', s.warranty_until) order by s.delivered_at, s.id), '[]'::jsonb)
                  from public.serials s join public.items i on i.id = s.item_id
                 where v_customer_wide and s.entity_id = p_entity and s.account_id = any (v_accounts)),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'number', pj.project_no, 'state', pj.state, 'segment', pj.segment,
                   'createdAt', pj.created_at, 'handedOverAt', pj.handed_over_at)
                   order by pj.created_at, pj.id), '[]'::jsonb)
                   from public.projects pj
                  where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders)));
end
$$;
--> statement-breakpoint

-- 4. The erasure (0294's definer, corrected; see the header).
create or replace function app.erase_privacy_subject(p_entity smallint, p_request uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_now timestamptz := pg_catalog.now();
  v_accounts uuid[];
  v_person_only uuid[] := '{}';
  v_full uuid[] := '{}';
  v_kept_accounts uuid[] := '{}';
  v_leads uuid[];
  v_contacts uuid[];
  v_unlink uuid[] := '{}';
  v_threads uuid[];
  v_phone_ids uuid[];
  v_numbers text[];
  v_name text;
  v_subjects uuid[];
  v_kept_sites uuid[];
  v_kept_orders uuid[];
  v_orders uuid[];
  v_kept_quotes uuid[];
  v_person_calls uuid[];
  v_files uuid[];
  v_counts jsonb := '{}'::jsonb;
  v_kept jsonb := '[]'::jsonb;
  v_n integer;
  v_result jsonb;
begin
  if v_actor is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity
     for update;
  if not found then
    raise exception 'privacy request % not found', p_request using errcode = 'no_data_found';
  end if;
  if r.kind <> 'erasure' or r.state <> 'in_progress' or r.erased_at is not null then
    raise exception 'privacy request % cannot be erased now', p_request
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;

  -- Someone on the staff: their staff record and leave are kept as employment records.
  if r.subject_kind = 'employee' then
    select pg_catalog.count(*) into v_n from public.leave_requests l
     where l.employee_id = r.employee_id and l.entity_id = p_entity;
    v_result := pg_catalog.jsonb_build_object(
      'erased', '{}'::jsonb,
      'kept', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('record', 'staff_record', 'count', 1, 'reason', 'staff_records'),
        pg_catalog.jsonb_build_object('record', 'leave', 'count', v_n, 'reason', 'staff_records')),
      'fileIds', '[]'::jsonb);
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result - 'fileIds'
     where id = p_request;
    return v_result;
  end if;

  -- The customers erased whole, and the people erased.
  if r.subject_kind = 'lead' then
    v_full := array(select o.account_id from public.opportunities o
                     where o.id = r.opportunity_id and o.entity_id = p_entity);
    -- A person of the customer is erased only when every customer of theirs is erased; the
    -- others are kept and leave the erased customer (finding 9).
    v_contacts := array(select ac.contact_id from public.account_contacts ac
                         where ac.account_id = any (v_full)
                           and not exists (select 1 from public.account_contacts x
                                            where x.contact_id = ac.contact_id
                                              and not (x.account_id = any (v_full)))
                         order by 1);
    v_unlink := array(select ac.contact_id from public.account_contacts ac
                       where ac.account_id = any (v_full) and not (ac.contact_id = any (v_contacts)));
  else
    v_accounts := array(select ac.account_id from public.account_contacts ac
                         where ac.contact_id = r.contact_id order by 1);
    v_full := array(select a from pg_catalog.unnest(v_accounts) a
                     where not exists (select 1 from public.account_contacts ac
                                        where ac.account_id = a and ac.contact_id <> r.contact_id));
    v_person_only := array(select a from pg_catalog.unnest(v_accounts) a
                            where not (a = any (v_full)));
    v_contacts := array[r.contact_id];
  end if;

  -- Hold the customers, their leads in every company and the people, in id order.
  perform 1 from public.accounts a
   where a.id = any (v_full) or a.id = any (v_person_only) order by a.id for update;
  perform 1 from public.opportunities o where o.account_id = any (v_full) order by o.id for update;
  perform 1 from public.contacts c where c.id = any (v_contacts) order by c.id for update;

  v_leads := array(select o.id from public.opportunities o where o.account_id = any (v_full));
  v_phone_ids := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
  v_numbers := array(select p.e164 from public.contact_phones p where p.id = any (v_phone_ids));
  select c.name into v_name from public.contacts c where c.id = r.contact_id;
  v_threads := array(select x.id from public.whatsapp_threads x
                      where x.account_id = any (v_full) or x.contact_phone_id = any (v_phone_ids));
  -- The calls to the erased people's numbers, whatever lead they were on.
  v_person_calls := array(select pc.id from public.provider_calls pc
                           where pc.contact_phone_id = any (v_phone_ids));
  v_orders := array(select so.id from public.sales_orders so where so.account_id = any (v_full));
  -- What the law keeps a customer for: an order invoiced or dispatched (or with a proforma or a
  -- payment), a project, a warranty claim, a loan or a product with a serial number of it. A quote
  -- that never became such an order keeps nothing (finding 4).
  v_kept_orders := array(select so.id from public.sales_orders so
                          where so.id = any (v_orders)
                            and (so.state in ('partially_dispatched', 'dispatched', 'invoiced', 'closed')
                                 or exists (select 1 from public.proformas pf where pf.sales_order_id = so.id)
                                 or exists (select 1 from public.payment_milestones pm
                                             where pm.sales_order_id = so.id and pm.paid_amount > 0)));
  v_kept_accounts := array(
    select a from pg_catalog.unnest(v_full) a
     where exists (select 1 from public.sales_orders so
                    where so.account_id = a and so.id = any (v_kept_orders))
        or exists (select 1 from public.projects pj where pj.account_id = a)
        or exists (select 1 from public.warranty_claims w where w.account_id = a)
        or exists (select 1 from public.customer_loans cl where cl.account_id = a)
        or exists (select 1 from public.serials s where s.account_id = a));
  v_kept_quotes := array(select so.quote_id from public.sales_orders so
                          where so.id = any (v_kept_orders) and so.quote_id is not null);
  v_kept_sites := array(
    select so.site_id from public.sales_orders so
     where so.id = any (v_kept_orders) and so.site_id is not null
    union select pj.site_id from public.projects pj
     where pj.account_id = any (v_kept_accounts) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w
     where w.account_id = any (v_kept_accounts) and w.site_id is not null);

  -- The files erased with the person: the copies of quotes the law does not keep (they print the
  -- name and address), the WhatsApp files the person sent, and the recordings and transcripts of
  -- the calls to their numbers or on the erased leads. Marked deleted here; the worker deletes
  -- their bytes.
  v_files := array(
    select q.pdf_file_id from public.quotes q
     where q.account_id = any (v_full) and q.pdf_file_id is not null
       and not (q.id = any (v_kept_quotes))
    union select q.signed_file_id from public.quotes q
     where q.account_id = any (v_full) and q.signed_file_id is not null
       and not (q.id = any (v_kept_quotes))
    union select m.file_id from public.whatsapp_messages m
     where m.thread_id = any (v_threads) and m.direction = 'inbound' and m.file_id is not null
    union select pc.recording_file_id from public.provider_calls pc
     where (pc.id = any (v_person_calls) or pc.opportunity_id = any (v_leads))
       and pc.recording_file_id is not null
    union select pc.transcript_file_id from public.provider_calls pc
     where (pc.id = any (v_person_calls) or pc.opportunity_id = any (v_leads))
       and pc.transcript_file_id is not null);
  v_files := array(select f.id from public.files f
                    where f.id = any (v_files) and f.deleted_at is null order by f.id);
  update public.files f set deleted_at = v_now, updated_by = v_actor where f.id = any (v_files);
  v_counts := v_counts || pg_catalog.jsonb_build_object('files', pg_catalog.cardinality(v_files));

  -- Name every subject for the append-only triggers' one exception, as the retention job does;
  -- for one person of a customer with others, that customer and its leads too, so the audit rows
  -- about them that hold the person's name may be blanked.
  v_subjects := v_leads || v_full || v_contacts || v_threads || v_person_only
    || array(select o.id from public.opportunities o where o.account_id = any (v_person_only))
    || array(select x.id from public.customer_sites x where x.account_id = any (v_full))
    || array(select x.id from public.account_entities x where x.account_id = any (v_full))
    || array(select x.id from public.tasks x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.calls x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.provider_calls x
              where x.opportunity_id = any (v_leads) or x.id = any (v_person_calls))
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full));
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  delete from public.activities x where x.account_id = any (v_full) and x.type = 'note';
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('notes', v_n);

  delete from public.copilot_notes x where x.opportunity_id = any (v_leads);

  update public.agent_actions x
     set input_json = x.input_json - array['note', 'title'],
         decided_input_json = x.decided_input_json - array['note', 'title']
   where x.input_json ->> 'opportunityId' = any (array(select l::text from pg_catalog.unnest(v_leads) l))
     and (x.input_json ?| array['note', 'title']
          or coalesce(x.decided_input_json ?| array['note', 'title'], false));

  update public.inbox_items x
     set note = null, updated_by = v_actor
   where (x.subject_id = any (v_leads) or x.subject_id = any (v_full))
     and x.note is not null;

  update public.tasks x
     set title = null, updated_by = v_actor
   where (x.opportunity_id = any (v_leads) or x.account_id = any (v_full)) and x.title is not null;

  -- The qualification answers (the electricity consumer number and the bill) and the sizings'
  -- inputs of the erased leads (finding 5).
  update public.lead_qualifications q
     set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
   where q.opportunity_id = any (v_leads)
     and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('qualifications', v_n);
  update public.sizings z set inputs_json = '{}'::jsonb
   where z.opportunity_id = any (v_leads) and z.inputs_json <> '{}'::jsonb;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sizings', v_n);

  delete from public.contact_phones x where x.id = any (v_phone_ids);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('phones', v_n);

  update public.provider_calls x
     set provider_call_sid = null
   where (x.opportunity_id = any (v_leads) or x.id = any (v_person_calls))
     and x.provider_call_sid is not null;

  update public.whatsapp_threads x
     set wa_id = null, needs_reply = false, updated_by = v_actor
   where x.id = any (v_threads);
  update public.whatsapp_messages x
     set body_masked = null, button_payload = null
   where x.thread_id = any (v_threads) and x.direction = 'inbound'
     and (x.body_masked is not null or x.button_payload is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('messages', v_n);

  update public.contacts x
     set name = '', email = null,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_contacts);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('people', v_n);
  -- The person leaves the customers that keep other people, and a lead's people with another
  -- customer are kept and leave the erased one.
  delete from public.account_contacts ac
   where (ac.contact_id = r.contact_id and ac.account_id = any (v_person_only))
      or (ac.contact_id = any (v_unlink) and ac.account_id = any (v_full));

  update public.customer_sites x
     set address = null, village = null, pin = null, lat = null, lng = null,
         technical_json = '{}'::jsonb,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.account_id = any (v_full) and not (x.id = any (v_kept_sites));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sites', v_n);

  update public.accounts x
     set name = '', gstin = null, anonymised_at = v_now,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_full) and not (x.id = any (v_kept_accounts));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('customers', v_n);

  update public.opportunities x
     set campaign_json = '{}'::jsonb, anonymised_at = coalesce(x.anonymised_at, v_now),
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_leads);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('leads', v_n);

  -- The import rows that made the leads or the customers erased; for one person of a customer
  -- with others, that customer's rows that hold their name or number (finding 3).
  with made as (
    update public.import_rows ir
       set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
           updated_by = v_actor
     where (ir.created_type = 'opportunity' and ir.created_id = any (v_leads))
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full))
        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_person_only))
             or (ir.created_type = 'opportunity'
                 and ir.created_id in (select o.id from public.opportunities o
                                         where o.account_id = any (v_person_only))))
            and ((v_name is not null and pg_catalog.length(v_name) >= 3
                  and ir.raw_json::text ilike '%' || v_name || '%')
                 or exists (select 1 from pg_catalog.unnest(v_numbers) n
                             where pg_catalog.regexp_replace(ir.raw_json::text, '\D', '', 'g')
                                   like '%' || pg_catalog.right(n, 10) || '%')))
    returning ir.job_id, ir.row_no
  )
  update public.import_rows s
     set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
         updated_by = v_actor
    from made
   where s.job_id = made.job_id
     and s.state = 'skipped'
     and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

  -- The audit rows about any of the subjects keep who did what and when, without the personal
  -- details (the owner's decision of 13-10-2026, as the retention job); for one person of a
  -- customer with others, the rows about that customer and its leads that hold the person's name
  -- or number (finding 3).
  update public.audit_logs l
     set input_json = app.audit_blank(l.input_json),
         before_json = app.audit_blank(l.before_json),
         after_json = app.audit_blank(l.after_json)
   where (l.id, l.created_at) in (
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                'contact', 'site', 'account_entity', 'task',
                                                'call', 'sizing', 'consent', 'inbox_item'])
              and x.aggregate_id
                  = any (array(select s::text from pg_catalog.unnest(v_leads || v_full || v_contacts) s))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'accountId'
              and x.input_json ->> 'accountId' = any (array(select a::text from pg_catalog.unnest(v_full) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'opportunityId'
              and x.input_json ->> 'opportunityId'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'existingAccountId'
              and x.input_json ->> 'existingAccountId' = any (array(select a::text from pg_catalog.unnest(v_full) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'proposal'
              and x.input_json #>> '{proposal,input,opportunityId}'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x
            where pg_catalog.cardinality(v_person_only) > 0
              and (x.aggregate_id = any (array(select a::text from pg_catalog.unnest(v_person_only) a))
                   or x.aggregate_id in (select o.id::text from public.opportunities o
                                          where o.account_id = any (v_person_only))
                   or x.input_json ->> 'accountId'
                      = any (array(select a::text from pg_catalog.unnest(v_person_only) a))
                   or x.input_json ->> 'existingAccountId'
                      = any (array(select a::text from pg_catalog.unnest(v_person_only) a)))
              and ((v_name is not null and pg_catalog.length(v_name) >= 3
                    and (x.input_json::text ilike '%' || v_name || '%'
                         or x.after_json::text ilike '%' || v_name || '%'
                         or x.before_json::text ilike '%' || v_name || '%'))
                   or exists (select 1 from pg_catalog.unnest(v_numbers) n
                               where pg_catalog.regexp_replace(x.input_json::text, '\D', '', 'g')
                                     like '%' || pg_catalog.right(n, 10) || '%')));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_sites) > 0 then pg_catalog.jsonb_build_object(
      'record', 'sites', 'count', pg_catalog.cardinality(v_kept_sites), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_orders) > 0 then pg_catalog.jsonb_build_object(
      'record', 'orders', 'count', pg_catalog.cardinality(v_kept_orders), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_quotes) > 0 then pg_catalog.jsonb_build_object(
      'record', 'quotes', 'count', pg_catalog.cardinality(v_kept_quotes), 'reason', 'tax_records') end,
    (select pg_catalog.jsonb_build_object('record', 'proformas', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.proformas pf where pf.sales_order_id = any (v_orders) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'payments', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.payment_milestones pm
      where pm.sales_order_id = any (v_orders) and pm.paid_amount > 0 having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'loans', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.customer_loans cl where cl.account_id = any (v_kept_accounts) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'projects', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.projects pj where pj.account_id = any (v_kept_accounts) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'warranty_claims', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.warranty_claims w where w.account_id = any (v_kept_accounts) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'serials', 'count', pg_catalog.count(*), 'reason', 'stock_ledger')
       from public.serials s where s.account_id = any (v_kept_accounts) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'consents', 'count', pg_catalog.count(*), 'reason', 'consent_proof')
       from public.consents k where k.contact_id = any (v_contacts) having pg_catalog.count(*) > 0),
    pg_catalog.jsonb_build_object('record', 'audit_trail', 'count', 1, 'reason', 'audit_trail')
  ], null))::jsonb;

  v_result := pg_catalog.jsonb_build_object('erased', v_counts, 'kept', v_kept,
                                            'fileIds', pg_catalog.to_jsonb(v_files));
  update public.privacy_requests
     set erased_at = v_now, erasure_json = v_result - 'fileIds'
   where id = p_request;
  return v_result;
end
$$;
--> statement-breakpoint

-- 5. The sweep: the copies due, and the marking of those whose bytes the store deleted.
drop function if exists app.expire_privacy_exports(smallint, integer);
--> statement-breakpoint
create or replace function app.due_privacy_exports(p_entity smallint, p_limit integer)
  returns table (file_id uuid, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_privacy_export_build(p_entity);
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'a sweep takes 1 to 500 exports' using errcode = '22023';
  end if;
  return query
    select f.id, f.key
      from public.files f
     where f.entity_id = p_entity and f.purpose = 'privacy_export' and f.deleted_at is null
       and not exists (select 1 from public.privacy_requests r
                        where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now())
     order by f.created_at, f.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.due_privacy_exports(smallint, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.due_privacy_exports(smallint, integer) to app_user, app_reader;
--> statement-breakpoint
-- Marks deleted the named exports of the company still due (their bytes are gone), and answers
-- each with the case it answered (null when none names it).
create or replace function app.expire_privacy_exports(p_entity smallint, p_files uuid[])
  returns table (file_id uuid, request_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_privacy_export_build(p_entity);
  if pg_catalog.cardinality(coalesce(p_files, '{}')) > 500 then
    raise exception 'a sweep takes at most 500 exports' using errcode = '22023';
  end if;
  return query
    with gone as (
      update public.files f
         set deleted_at = pg_catalog.now(), updated_by = app.user_id()
       where f.id = any (coalesce(p_files, '{}')) and f.entity_id = p_entity
         and f.purpose = 'privacy_export' and f.deleted_at is null
         and not exists (select 1 from public.privacy_requests r
                          where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now())
      returning f.id
    )
    select g.id, (select r.id from public.privacy_requests r where r.export_file_id = g.id)
      from gone g
     order by g.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.expire_privacy_exports(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expire_privacy_exports(smallint, uuid[]) to app_user;
