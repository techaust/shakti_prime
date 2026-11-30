-- DP1's second fix round (docs/runs/phase7/dp1-privacy-rights.md, re-check R1): the bytes of every
-- file an erasure deletes are removed, in whichever company holds the file.
-- 1. The erasure marks each file it deletes with its bytes due (`files.bytes_pending`, 0297) and
--    answers each with its company, so the worker deletes it in that company's own request, under
--    the files path's rules (`files.process`).
-- 2. The worker, and the hourly files sweep after it, list a company's files whose bytes are due
--    and clear the mark of those the store deleted; a key the store refused stays due for the
--    next run, as the privacy exports' sweep does.

-- 1. The erasure (0296's, but for the files' mark and the companies it answers).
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
      'files', '[]'::jsonb);
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result - 'files'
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
  -- the calls to their numbers or on the erased leads, in whichever company holds them. Marked
  -- deleted here with their bytes due (`bytes_pending`); the worker deletes the bytes in each
  -- file's own company, and the hourly files sweep takes any the store refused.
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
  update public.files f
     set deleted_at = v_now, bytes_pending = true, updated_by = v_actor
   where f.id = any (v_files);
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
    'files', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', f.id, 'entityId', f.entity_id) order by f.entity_id, f.id),
                              '[]'::jsonb)
                from public.files f where f.id = any (v_files)));
  update public.privacy_requests
     set erased_at = v_now, erasure_json = v_result - 'files'
   where id = p_request;
  return v_result;
end
$$;
--> statement-breakpoint

-- 2. The companies holding a file whose bytes are due (files.process:all, the hourly sweep).
create or replace function app.erased_file_entities() returns setof smallint
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:all') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  return query select distinct f.entity_id from public.files f where f.bytes_pending;
end
$$;
--> statement-breakpoint
revoke execute on function app.erased_file_entities() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.erased_file_entities() to app_user, app_reader;
--> statement-breakpoint

-- At most p_limit of the company's files whose bytes are due, oldest first, or only those named,
-- with every key the worker deletes. files.process for a company in the request.
create or replace function app.pending_erased_files(p_entity smallint, p_limit integer, p_files uuid[])
  returns table (file_id uuid, bucket text, key text, original_key text, content_type text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'a sweep takes 1 to 500 files' using errcode = '22023';
  end if;
  return query
    select f.id, f.bucket, f.key, f.scan_result ->> 'originalKey', f.content_type
      from public.files f
     where f.entity_id = p_entity and f.bytes_pending
       and (p_files is null or f.id = any (p_files))
     order by f.created_at, f.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.pending_erased_files(smallint, integer, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.pending_erased_files(smallint, integer, uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- Clears the mark of the named files of the company whose bytes the store deleted, and answers
-- each file cleared. files.process for a company in the request.
create or replace function app.erased_files_gone(p_entity smallint, p_files uuid[])
  returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if pg_catalog.cardinality(coalesce(p_files, '{}')) > 500 then
    raise exception 'at most 500 files at a time' using errcode = '22023';
  end if;
  return query
    with gone as (
      update public.files f
         set bytes_pending = false, updated_by = app.user_id()
       where f.id = any (coalesce(p_files, '{}')) and f.entity_id = p_entity and f.bytes_pending
      returning f.id
    )
    select g.id from gone g order by g.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.erased_files_gone(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.erased_files_gone(smallint, uuid[]) to app_user;
