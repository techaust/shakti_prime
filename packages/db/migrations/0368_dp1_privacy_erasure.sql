-- DP1 the erasure of a person's records for their erasure request (docs/runs/phase7/
-- dp1-privacy-rights.md, point 4): the anonymisation path the retention job runs
-- (app.anonymise_stale_leads(), 0207), extended to the person's other records and without its
-- idleness checks, keeping what a law requires: a customer's quotes, orders, proformas and their
-- payments, projects, warranty claims and serials, with the customer's name, GSTIN and the sites
-- those name (the tax and financial records), the consents (the proof of consent and of its
-- withdrawal) and the audit trail (with the personal details in it removed); someone on the staff
-- keeps their staff record. What was erased and what was kept, with why, is recorded on the
-- request (erasure_json) for its answer. Irreversible.

-- One erasure request in hand of the company: erases its person, records what was kept and why on
-- the request, and answers the same record. privacy.write for the company (the Executive's alone);
-- the customer and the person are held (no skip: the erasure waits for a write in flight). A lead
-- names its customer and every person of it; a person of a customer names that customer when they
-- are its only person, and otherwise only themselves (their name, email and phones). The customer's
-- leads in every company are anonymised with it, as the retention job does (ADR 0008 shares the
-- customer across the companies).
create or replace function app.erase_privacy_subject(p_entity smallint, p_request uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_now timestamptz := pg_catalog.now();
  v_account uuid;
  v_accounts uuid[];
  v_person_only uuid[] := '{}';
  v_full uuid[] := '{}';
  v_kept_accounts uuid[] := '{}';
  v_leads uuid[];
  v_contacts uuid[];
  v_threads uuid[];
  v_phone_ids uuid[];
  v_subjects uuid[];
  v_kept_sites uuid[];
  v_orders uuid[];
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
    raise exception 'privacy request % not found', p_request
      using errcode = 'no_data_found';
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
        pg_catalog.jsonb_build_object('record', 'leave', 'count', v_n, 'reason', 'staff_records')));
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result
     where id = p_request;
    return v_result;
  end if;

  -- The customers the person names, and the people.
  if r.subject_kind = 'lead' then
    v_accounts := array(select o.account_id from public.opportunities o
                         where o.id = r.opportunity_id and o.entity_id = p_entity);
    v_full := v_accounts;
  else
    v_accounts := array(select ac.account_id from public.account_contacts ac
                         where ac.contact_id = r.contact_id order by 1);
    v_full := array(select a from pg_catalog.unnest(v_accounts) a
                     where not exists (select 1 from public.account_contacts ac
                                        where ac.account_id = a and ac.contact_id <> r.contact_id));
    v_person_only := array(select a from pg_catalog.unnest(v_accounts) a
                            where not (a = any (v_full)));
  end if;

  -- Hold the customers, their leads in every company and their people, in id order.
  perform 1 from public.accounts a where a.id = any (v_full) order by a.id for update;
  perform 1 from public.opportunities o where o.account_id = any (v_full) order by o.id for update;
  v_contacts := case
    when r.subject_kind = 'contact' then array[r.contact_id]
    else array(select ac.contact_id from public.account_contacts ac
                where ac.account_id = any (v_full) order by 1)
  end;
  perform 1 from public.contacts c where c.id = any (v_contacts) order by c.id for update;

  v_leads := array(select o.id from public.opportunities o where o.account_id = any (v_full));
  v_phone_ids := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
  -- The chats of the customers, and of the person's own numbers with any other customer.
  v_threads := array(select x.id from public.whatsapp_threads x
                      where x.account_id = any (v_full) or x.contact_phone_id = any (v_phone_ids));
  v_orders := array(select so.id from public.sales_orders so where so.account_id = any (v_full));
  -- A customer that a law keeps: it has a quote, an order, a project, a warranty claim, a loan or
  -- a serial with it. Its name, GSTIN and billing state stay, and so do the sites its documents
  -- name; everything else of it is erased.
  v_kept_accounts := array(
    select a from pg_catalog.unnest(v_full) a
     where exists (select 1 from public.quotes q where q.account_id = a)
        or exists (select 1 from public.sales_orders so where so.account_id = a)
        or exists (select 1 from public.projects pj where pj.account_id = a)
        or exists (select 1 from public.warranty_claims w where w.account_id = a)
        or exists (select 1 from public.customer_loans cl where cl.account_id = a)
        or exists (select 1 from public.serials s where s.account_id = a));
  v_kept_sites := array(
    select q.site_id from public.quotes q where q.account_id = any (v_kept_accounts) and q.site_id is not null
    union select so.site_id from public.sales_orders so where so.account_id = any (v_kept_accounts) and so.site_id is not null
    union select pj.site_id from public.projects pj where pj.account_id = any (v_kept_accounts) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w where w.account_id = any (v_kept_accounts) and w.site_id is not null);

  -- Name every subject for the append-only triggers' one exception, as the retention job does.
  v_subjects := v_leads || v_full || v_contacts || v_threads
    || array(select x.id from public.customer_sites x where x.account_id = any (v_full))
    || array(select x.id from public.account_entities x where x.account_id = any (v_full))
    || array(select x.id from public.tasks x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.calls x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.provider_calls x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full));
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  -- The customers' notes on the timeline, in every company.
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

  delete from public.contact_phones x where x.id = any (v_phone_ids);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('phones', v_n);

  update public.provider_calls x
     set provider_call_sid = null
   where x.opportunity_id = any (v_leads) and x.provider_call_sid is not null;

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
  -- A person who leaves a customer with others keeps that customer's other people as they are.
  delete from public.account_contacts ac
   where ac.contact_id = r.contact_id and ac.account_id = any (v_person_only);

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

  with made as (
    update public.import_rows ir
       set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
           updated_by = v_actor
     where (ir.created_type = 'opportunity' and ir.created_id = any (v_leads))
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full))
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
  -- details (the owner's decision of 13-10-2026, as the retention job).
  update public.audit_logs l
     set input_json = app.audit_blank(l.input_json),
         before_json = app.audit_blank(l.before_json),
         after_json = app.audit_blank(l.after_json)
   where (l.id, l.created_at) in (
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                'contact', 'site', 'account_entity', 'task',
                                                'call', 'sizing', 'consent', 'inbox_item'])
              and x.aggregate_id = any (array(select s::text from pg_catalog.unnest(v_subjects) s))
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
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l)));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_sites) > 0 then pg_catalog.jsonb_build_object(
      'record', 'sites', 'count', pg_catalog.cardinality(v_kept_sites), 'reason', 'tax_records') end,
    (select pg_catalog.jsonb_build_object('record', 'quotes', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.quotes q where q.account_id = any (v_kept_accounts) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'orders', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.sales_orders so where so.id = any (v_orders) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'proformas', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.proformas pf where pf.sales_order_id = any (v_orders) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'payments', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.payment_milestones pm where pm.sales_order_id = any (v_orders) having pg_catalog.count(*) > 0),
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

  v_result := pg_catalog.jsonb_build_object('erased', v_counts, 'kept', v_kept);
  update public.privacy_requests
     set erased_at = v_now, erasure_json = v_result
   where id = p_request;
  return v_result;
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_subject(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.erase_privacy_subject(smallint, uuid) to app_user;
