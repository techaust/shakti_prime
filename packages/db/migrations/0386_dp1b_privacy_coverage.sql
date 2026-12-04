-- DP1b: the privacy coverage (docs/runs/phase7/dp1b-privacy-coverage.md). Every table holding a
-- person's data is classified in `PRIVACY_COVERAGE` (packages/contracts/src/privacy/coverage.ts);
-- the erasure and the copy are extended to match.
-- 1. The erasure's modules, one helper definer each, called by `app.erase_privacy_subject()` in a
--    fixed order with its arrays: the projects (surveys, photos, signatures, the handover and
--    its maintenance terms, papers, visits, subsidy, inspections and job costs), the dispatches, the money records (reminders, the
--    reconciliation with Tally, a dealer's credit and a partner's commissions) and the people
--    (the notices, the earlier cases, and a staff member's kept records). Each answers what it
--    erased by kind, what it keeps with its reason, the files it erased and the ids whose audit
--    rows are blanked. Only the tables' owner runs them (inside the erasure), never a request role.
-- 2. The erasure (0372's definer) calls them, and answers each kept staff record with its count.
-- 3. The copy (0370's definer) gains the parts of those modules, a payment's and a reminder's
--    rows, and a staff member's attendance, expense claims, incentives and help-page feedback.

-- 1a. The projects. A customer erased whole (no kept order, project, claim, loan or serial) loses
--     its papers and their files; the papers sent on the erased chats that were never filed, and
--     the visit times offered there and not chosen, are erased. Everything of a kept customer's
--     projects is kept, each kind named.
create or replace function app.erase_privacy_projects(
  p_entity smallint, p_full uuid[], p_kept_accounts uuid[], p_leads uuid[], p_threads uuid[],
  p_orders uuid[]
) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_erased_whole uuid[];
  v_projects uuid[];
  v_documents uuid[];
  v_files uuid[];
  v_audit text[];
  v_counts jsonb := '{}'::jsonb;
  v_kept jsonb;
  v_n integer;
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  v_erased_whole := array(select a from pg_catalog.unnest(p_full) a
                           where not (a = any (p_kept_accounts)));
  v_projects := array(select pj.id from public.projects pj where pj.account_id = any (p_full));
  v_documents := array(select d.id from public.documents d where d.account_id = any (v_erased_whole));

  -- The ids whose audit rows hold the person's papers, answers, places or name.
  v_audit := array(
    select x.id::text from public.surveys x where x.project_id = any (v_projects)
    union all select x.id::text from public.survey_photos x where x.project_id = any (v_projects)
    union all select x.id::text from public.project_signatures x where x.project_id = any (v_projects)
    union all select x.id::text from public.documents x where x.account_id = any (p_full)
    union all select x.id::text from public.document_requests x where x.account_id = any (p_full)
    union all select x.id::text from public.document_intakes x
               where x.account_id = any (p_full) or x.thread_id = any (p_threads)
    union all select x.id::text from public.visit_offers x where x.thread_id = any (p_threads)
    union all select x.id::text from public.subsidy_applications x where x.project_id = any (v_projects)
    union all select x.id::text from public.subsidy_gates x where x.project_id = any (v_projects)
    union all select x.id::text from public.discom_packs x where x.project_id = any (v_projects));

  -- The files erased: the papers of a customer erased whole, filed or not (an upload for the
  -- customer that was never filed still names them), and the copies of the papers sent that were
  -- never filed (their WhatsApp source is erased with the chat's media).
  v_files := array(
    select d.file_id from public.documents d where d.id = any (v_documents)
    union select f.id from public.files f
     where f.purpose = 'customer_document' and f.account_id = any (v_erased_whole)
       and f.deleted_at is null
    union select i.masked_file_id from public.identity_documents i
     where i.document_id = any (v_documents)
    union select i.masked_file_id from public.document_intakes i
     where i.thread_id = any (p_threads) and i.state <> 'ready' and i.masked_file_id is not null
    union select i.source_file_id from public.document_intakes i
     where i.thread_id = any (p_threads) and i.state <> 'ready');

  delete from public.document_intakes i
   where i.thread_id = any (p_threads) and i.state <> 'ready';
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('intakes', v_n);

  delete from public.document_intakes i where i.document_id = any (v_documents);
  delete from public.identity_documents i where i.document_id = any (v_documents);
  delete from public.documents d where d.id = any (v_documents);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('documents', v_n);

  delete from public.visit_offers v where v.thread_id = any (p_threads) and v.chosen_at is null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('visit_offers', v_n);

  v_kept := array_to_json(array_remove(array[
    -- A record of a project under a subsidy scheme is kept for the scheme; any other is kept with
    -- the project, for the tax records.
    (select pg_catalog.jsonb_build_object('record', 'surveys', 'count', pg_catalog.count(*), 'reason', 'government_records')
       from public.surveys x join public.projects pj on pj.id = x.project_id
      where x.project_id = any (v_projects) and pj.scheme <> 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'surveys', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.surveys x join public.projects pj on pj.id = x.project_id
      where x.project_id = any (v_projects) and pj.scheme = 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'site_photos', 'count', pg_catalog.count(*), 'reason', 'government_records')
       from public.survey_photos x join public.projects pj on pj.id = x.project_id
      where x.project_id = any (v_projects) and pj.scheme <> 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'site_photos', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.survey_photos x join public.projects pj on pj.id = x.project_id
      where x.project_id = any (v_projects) and pj.scheme = 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'signatures', 'count', pg_catalog.count(*), 'reason', 'handover_proof')
       from public.project_signatures x where x.project_id = any (v_projects) having pg_catalog.count(*) > 0),
    -- J11: the project's handover and its maintenance contract terms, kept as proof of the handover.
    (select pg_catalog.jsonb_build_object('record', 'handover', 'count', pg_catalog.sum(n), 'reason', 'handover_proof')
       from (select pg_catalog.count(*) as n from public.project_handovers x where x.project_id = any (v_projects)
             union all
             select pg_catalog.count(*) from public.cmc_register x where x.project_id = any (v_projects)) c
     having pg_catalog.sum(n) > 0),
    (select pg_catalog.jsonb_build_object('record', 'documents', 'count', pg_catalog.count(*), 'reason', 'government_records')
       from (select x.project_id from public.documents x where x.account_id = any (p_full)
             union all
             select x.project_id from public.document_requests x where x.account_id = any (p_full)) x
       left join public.projects pj on pj.id = x.project_id
      where coalesce(pj.scheme, 'none') <> 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'documents', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from (select x.project_id from public.documents x where x.account_id = any (p_full)
             union all
             select x.project_id from public.document_requests x where x.account_id = any (p_full)) x
       left join public.projects pj on pj.id = x.project_id
      where coalesce(pj.scheme, 'none') = 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'visits', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.schedule_slots x where x.project_id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'subsidy', 'count', pg_catalog.count(*), 'reason', 'government_records')
       from public.subsidy_applications x where x.project_id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'inspections', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.qc_inspections x where x.project_id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'job_costs', 'count', pg_catalog.sum(n), 'reason', 'job_costs')
       from (select pg_catalog.count(*) as n from public.project_cost_lines x where x.project_id = any (v_projects)
             union all
             select pg_catalog.count(*) from public.job_cost_entries x where x.project_id = any (v_projects)
             union all
             select pg_catalog.count(*) from public.job_budgets x where x.sales_order_id = any (p_orders)) c
     having pg_catalog.sum(n) > 0)
  ], null))::jsonb;

  return pg_catalog.jsonb_build_object(
    'erased', v_counts, 'kept', v_kept,
    'files', coalesce(pg_catalog.to_jsonb(array(select f from pg_catalog.unnest(v_files) f where f is not null)), '[]'::jsonb),
    'audit', pg_catalog.to_jsonb(v_audit));
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_projects(smallint, uuid[], uuid[], uuid[], uuid[], uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 1b. The dispatches of the customer's orders, with their challans and e-way bills, are kept.
create or replace function app.erase_privacy_logistics(p_entity smallint, p_orders uuid[])
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'erased', '{}'::jsonb,
    'kept', array_to_json(array_remove(array[
      (select pg_catalog.jsonb_build_object('record', 'dispatches', 'count', pg_catalog.count(*), 'reason', 'tax_records')
         from public.dispatches x where x.sales_order_id = any (p_orders) having pg_catalog.count(*) > 0)
    ], null))::jsonb,
    'files', '[]'::jsonb, 'audit', '[]'::jsonb);
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_logistics(smallint, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 1c. The money records: the payment reminders sent, the links of Tally's vouchers to the orders
--     and the vouchers and ledger they name, a dealer's credit terms and balance, and a referral
--     partner's terms and commissions are kept.
create or replace function app.erase_privacy_finance(p_entity smallint, p_full uuid[], p_orders uuid[])
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'erased', '{}'::jsonb,
    'kept', array_to_json(array_remove(array[
      (select pg_catalog.jsonb_build_object('record', 'payment_reminders', 'count', pg_catalog.count(*), 'reason', 'payments')
         from public.payment_reminders x where x.account_id = any (p_full) having pg_catalog.count(*) > 0),
      (select pg_catalog.jsonb_build_object('record', 'reconciliation', 'count', pg_catalog.count(*), 'reason', 'reconciliation')
         from public.reconciliation_links x where x.sales_order_id = any (p_orders) having pg_catalog.count(*) > 0),
      (select pg_catalog.jsonb_build_object('record', 'accounts', 'count', pg_catalog.sum(n), 'reason', 'tax_records')
         from (select pg_catalog.count(*) as n from public.tally_vouchers v
                where v.id in (select l.tally_voucher_id from public.reconciliation_links l
                                where l.sales_order_id = any (p_orders))
               union all
               select pg_catalog.count(*) from public.tally_ledgers g
                where g.gstin in (select a.gstin from public.accounts a
                                   where a.id = any (p_full) and a.gstin is not null)) c
       having pg_catalog.sum(n) > 0),
      (select pg_catalog.jsonb_build_object('record', 'credit', 'count', pg_catalog.sum(n), 'reason', 'payments')
         from (select pg_catalog.count(*) as n from public.dealer_terms x where x.account_id = any (p_full)
               union all
               select pg_catalog.count(*) from public.dealer_outstanding x where x.account_id = any (p_full)) c
       having pg_catalog.sum(n) > 0),
      (select pg_catalog.jsonb_build_object('record', 'commissions', 'count', pg_catalog.sum(n), 'reason', 'pay_records')
         from (select pg_catalog.count(*) as n from public.referral_partners x where x.account_id = any (p_full)
               union all
               select pg_catalog.count(*) from public.commission_rules x where x.partner_id = any (p_full)
               union all
               select pg_catalog.count(*) from public.commission_accruals x where x.partner_id = any (p_full)
               union all
               select pg_catalog.count(*) from public.incentive_accruals x where x.partner_id = any (p_full)) c
       having pg_catalog.sum(n) > 0)
    ], null))::jsonb,
    'files', '[]'::jsonb, 'audit', '[]'::jsonb);
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_finance(smallint, uuid[], uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 1d. The people. For a customer's side: the notices about an erased lead, chat, task or inbox
--     item, or about a customer erased whole, are deleted, and the person's earlier cases are kept.
--     For someone on the staff (p_employee): nothing is erased, and each kept staff record is
--     named with its count (DP1's assumption 8).
create or replace function app.erase_privacy_people(
  p_entity smallint, p_request uuid, p_employee uuid, p_full uuid[], p_kept_accounts uuid[],
  p_leads uuid[], p_contacts uuid[], p_threads uuid[]
) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid;
  v_erased_whole uuid[];
  v_subjects text[];
  v_n integer;
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_employee is not null then
    select e.user_id into v_user from public.employees e
     where e.id = p_employee and e.entity_id = p_entity;
    return pg_catalog.jsonb_build_object(
      'erased', '{}'::jsonb,
      'kept', array_to_json(array_remove(array[
        pg_catalog.jsonb_build_object('record', 'staff_record', 'count', 1, 'reason', 'staff_records'),
        (select pg_catalog.jsonb_build_object('record', 'leave', 'count', pg_catalog.count(*), 'reason', 'staff_records')
           from public.leave_requests x where x.employee_id = p_employee and x.entity_id = p_entity
         having pg_catalog.count(*) > 0),
        (select pg_catalog.jsonb_build_object('record', 'attendance', 'count', pg_catalog.sum(n), 'reason', 'staff_records')
           from (select pg_catalog.count(*) as n from public.attendance_events x
                  where x.employee_id = p_employee and x.entity_id = p_entity
                 union all
                 select pg_catalog.count(*) from public.regularisations x
                  where x.employee_id = p_employee and x.entity_id = p_entity
                 union all
                 select pg_catalog.count(*) from public.unavailability x
                  where v_user is not null and x.person_id = v_user and x.entity_id = p_entity) c
         having pg_catalog.sum(n) > 0),
        (select pg_catalog.jsonb_build_object('record', 'expenses', 'count', pg_catalog.count(*), 'reason', 'pay_records')
           from public.expense_claims x where x.employee_id = p_employee and x.entity_id = p_entity
         having pg_catalog.count(*) > 0),
        (select pg_catalog.jsonb_build_object('record', 'incentives', 'count', pg_catalog.count(*), 'reason', 'pay_records')
           from public.incentive_accruals x
          where v_user is not null and x.user_id = v_user and x.entity_id = p_entity
         having pg_catalog.count(*) > 0),
        (select pg_catalog.jsonb_build_object('record', 'privacy_requests', 'count', pg_catalog.count(*), 'reason', 'audit_trail')
           from public.privacy_requests x
          where x.employee_id = p_employee and x.entity_id = p_entity and x.id <> p_request
         having pg_catalog.count(*) > 0)
      ], null))::jsonb,
      'files', '[]'::jsonb, 'audit', '[]'::jsonb);
  end if;

  v_erased_whole := array(select a from pg_catalog.unnest(p_full) a
                           where not (a = any (p_kept_accounts)));
  v_subjects := array(
    select s::text from pg_catalog.unnest(p_leads || p_threads || v_erased_whole) s
    union select x.id::text from public.tasks x
     where x.opportunity_id = any (p_leads) or x.account_id = any (p_full)
    union select x.id::text from public.inbox_items x
     where x.subject_id = any (p_leads) or x.subject_id = any (p_full)
    union select x.id::text from public.duplicate_candidates x
     where x.opportunity_id = any (p_leads) or x.other_opportunity_id = any (p_leads)
        or x.account_id = any (p_full) or x.other_account_id = any (p_full)
    union select x.id::text from public.quotes x where x.account_id = any (v_erased_whole)
    union select x.id::text from public.sales_orders x where x.account_id = any (v_erased_whole));
  delete from public.notifications x
   where x.subject_id::text = any (v_subjects)
      or x.payload_json ->> 'opportunityId' = any (array(select l::text from pg_catalog.unnest(p_leads) l))
      or x.payload_json ->> 'accountId'
         = any (array(select a::text from pg_catalog.unnest(v_erased_whole) a));
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object(
    'erased', pg_catalog.jsonb_build_object('notices', v_n),
    'kept', array_to_json(array_remove(array[
      (select pg_catalog.jsonb_build_object('record', 'privacy_requests', 'count', pg_catalog.count(*), 'reason', 'audit_trail')
         from public.privacy_requests x
        where x.entity_id = p_entity and x.id <> p_request
          and (x.opportunity_id = any (p_leads) or x.contact_id = any (p_contacts))
       having pg_catalog.count(*) > 0)
    ], null))::jsonb,
    'files', '[]'::jsonb, 'audit', '[]'::jsonb);
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_people(smallint, uuid, uuid, uuid[], uuid[], uuid[], uuid[], uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. The erasure (0372's definer, with each module's helper; see the header).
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
  v_parts jsonb := '[]'::jsonb;
  v_part_files uuid[];
  v_part_audit text[];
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

  -- Someone on the staff: nothing is erased, and each kept staff record is named with its count
  -- (DP1b, app.erase_privacy_people()).
  if r.subject_kind = 'employee' then
    v_result := pg_catalog.jsonb_build_object(
      'erased', '{}'::jsonb,
      'kept', app.erase_privacy_people(p_entity, p_request, r.employee_id, '{}', '{}', '{}', '{}', '{}')
              -> 'kept',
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
  -- DP1b (review 8): the chats are locked, in id order, before anything on them is erased, so a
  -- message or a paper the WhatsApp path adds at the same time waits for the erasure.
  perform 1 from public.whatsapp_threads x where x.id = any (v_threads) order by x.id for update;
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

  -- DP1b: each module's records of the person, in a fixed order (docs/runs/phase7/
  -- dp1b-privacy-coverage.md, point 6): what each erased by kind, what it keeps with why, the
  -- files it erased and the ids whose audit rows are blanked.
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_projects(p_entity, v_full, v_kept_accounts, v_leads, v_threads, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_logistics(p_entity, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_finance(p_entity, v_full, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_people(p_entity, p_request, null, v_full, v_kept_accounts, v_leads, v_contacts,
                             v_threads));
  v_part_files := array(select (f.value #>> '{}')::uuid
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'files') f);
  v_part_audit := array(select a.value #>> '{}'
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'audit') a);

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
                    where (f.id = any (v_files) or f.id = any (v_part_files))
                      and f.deleted_at is null order by f.id);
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
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full))
    || array(select a::uuid from pg_catalog.unnest(v_part_audit) a);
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
            where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                'document', 'document_request', 'document_intake',
                                                'visit_offer', 'subsidy_application',
                                                'subsidy_gate', 'discom_pack'])
              and x.aggregate_id = any (v_part_audit)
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
       from public.consents k where k.contact_id = any (v_contacts) having pg_catalog.count(*) > 0)
  ], null))::jsonb
    || (select coalesce(pg_catalog.jsonb_agg(k.value order by p.n, k.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) with ordinality p(value, n),
               pg_catalog.jsonb_array_elements(p.value -> 'kept') with ordinality k(value, n))
    || pg_catalog.jsonb_build_array(
         pg_catalog.jsonb_build_object('record', 'audit_trail', 'count', 1, 'reason', 'audit_trail'));
  v_counts := v_counts
    || (select coalesce(pg_catalog.jsonb_object_agg(e.key, e.value), '{}'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) p,
               pg_catalog.jsonb_each(p.value -> 'erased') e);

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

-- 3. The copy (0370's definer, with the parts of the later modules; see the header).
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
  v_projects uuid[];
  v_user uuid;
begin
  perform app.require_privacy_export_build(p_entity);
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state <> 'in_progress'
     or r.export_requested_file_id is distinct from p_file then
    return null;
  end if;
  if r.subject_kind = 'employee' then
    select e.user_id into v_user from public.employees e
     where e.id = r.employee_id and e.entity_id = p_entity;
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
                 where l.employee_id = r.employee_id and l.entity_id = p_entity),
      -- DP1b: their own check-ins (never the selfie), the corrections they asked for, the
      -- decisions on their check-ins (without the reviewer's note) and their time away.
      'attendance', (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'check_in', 'type', a.type, 'at', a.occurred_at, 'latitude', a.lat,
                       'longitude', a.lng, 'accuracyM', a.accuracy_m,
                       'withinSite', a.within_geofence) order by a.occurred_at, a.id), '[]'::jsonb)
                       from public.attendance_events a
                      where a.employee_id = r.employee_id and a.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'correction', 'onDate', g.on_date, 'checkIn', g.check_in_at,
                       'checkOut', g.check_out_at, 'reason', g.reason, 'state', g.state,
                       'at', g.created_at) order by g.on_date, g.id), '[]'::jsonb)
                       from public.regularisations g
                      where g.employee_id = r.employee_id and g.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'review', 'state', v.decision, 'at', v.decided_at)
                       order by v.decided_at, v.id), '[]'::jsonb)
                       from public.attendance_event_reviews v
                       join public.attendance_events a on a.id = v.event_id and a.entity_id = v.entity_id
                      where a.employee_id = r.employee_id and v.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'time_away', 'type', u.kind, 'at', u.starts_at, 'until', u.ends_at)
                       order by u.starts_at, u.id), '[]'::jsonb)
                       from public.unavailability u
                      where v_user is not null and u.person_id = v_user and u.entity_id = p_entity),
      -- Their expense claims and each line, never the receipt or the policy's limit.
      'expenses', (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'claim', 'state', c.state, 'total', c.total,
                     'submittedAt', c.submitted_at, 'approvedAt', c.approved_at,
                     'reimbursedAt', c.reimbursed_at) order by c.created_at, c.id), '[]'::jsonb)
                     from public.expense_claims c
                    where c.employee_id = r.employee_id and c.entity_id = p_entity)
               || (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'line', 'category', l.category, 'spentOn', l.spent_on,
                     'amount', l.amount, 'description', l.description)
                     order by c.created_at, l.spent_on, l.id), '[]'::jsonb)
                     from public.expense_lines l
                     join public.expense_claims c on c.id = l.claim_id and c.entity_id = l.entity_id
                    where c.employee_id = r.employee_id and c.entity_id = p_entity),
      -- Their own incentive movements, never another person's.
      'incentives', (select coalesce(jsonb_agg(jsonb_build_object(
                       'month', x.month, 'kind', x.kind, 'state', x.state, 'amount', x.amount)
                       order by x.month, x.seq, x.id), '[]'::jsonb)
                       from public.incentive_accruals x
                      where v_user is not null and x.user_id = v_user and x.entity_id = p_entity),
      -- HP1: their own words about a help page, never another person's.
      'feedback', (select coalesce(jsonb_agg(jsonb_build_object(
                     'screen', f.screen, 'words', f.body, 'at', f.created_at)
                     order by f.created_at, f.id), '[]'::jsonb)
                     from public.help_feedback f
                    where v_user is not null and f.author_id = v_user and f.entity_id = p_entity));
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
  v_projects := array(select pj.id from public.projects pj
                       where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders));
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
                  where pm.sales_order_id = any (v_orders))
                -- DP1b: each payment received, and each reminder sent.
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', p.amount, 'paidOn', p.paid_on, 'source', p.source)
                      order by p.paid_on, p.id), '[]'::jsonb)
                      from public.payments p join public.sales_orders so on so.id = p.sales_order_id
                     where p.entity_id = p_entity and p.sales_order_id = any (v_orders))
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', rm.amount_due, 'remindedOn', rm.reminded_on)
                      order by rm.reminded_on, rm.id), '[]'::jsonb)
                      from public.payment_reminders rm
                      join public.sales_orders so on so.id = rm.sales_order_id
                     where rm.entity_id = p_entity and rm.sales_order_id = any (v_orders)),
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
                  where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders)),
    -- DP1b: the records of the projects of the person's orders, and their dispatches.
    'surveys', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', s.kind, 'state', s.state, 'submittedAt', s.submitted_at,
                  'answers', s.answers_json::text) order by s.created_at, s.id), '[]'::jsonb)
                  from public.surveys s
                 where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- Each photo with the place it was taken, never the image.
    'site_photos', (select coalesce(jsonb_agg(jsonb_build_object(
                      'requirement', sp.requirement_code, 'addedAt', sp.added_at,
                      'takenAt', f.captured_at, 'latitude', f.captured_lat,
                      'longitude', f.captured_lng) order by sp.added_at, sp.id), '[]'::jsonb)
                      from public.survey_photos sp
                      join public.files f on f.id = sp.file_id and f.entity_id = sp.entity_id
                     where sp.entity_id = p_entity and sp.project_id = any (v_projects)),
    -- The signer's name and the day, never the image; for a lead, only when its customer has the
    -- one person (review 3: a signer may be another person of the customer).
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'signer', g.signer_name, 'at', g.created_at) order by g.created_at, g.id),
                     '[]'::jsonb)
                     from public.project_signatures g
                    where g.entity_id = p_entity and g.project_id = any (v_projects)
                      and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)),
    -- Each paper asked for, each paper the person sent on their chats, each paper filed, and an
    -- identity paper by its kind and last four digits (for a lead, only when its customer has the
    -- one person); never a file, and never a bank detail.
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'request', 'step', q.step_key, 'at', q.requested_at,
                    'sent', q.sent_at is not null) order by q.requested_at, q.id), '[]'::jsonb)
                    from public.document_requests q
                   where q.entity_id = p_entity and q.project_id = any (v_projects))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_sent', 'kind', i.suggested_kind, 'at', i.created_at,
                    'state', case i.state when 'ready' then 'filed'
                                          when 'rejected' then 'not_used' else 'received' end)
                    order by i.created_at, i.id), '[]'::jsonb)
                    from public.document_intakes i
                   where i.entity_id = p_entity and i.thread_id = any (v_threads))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_filed', 'kind', d.kind, 'step', d.requirement_key,
                    'at', d.filed_at) order by d.filed_at, d.id), '[]'::jsonb)
                    from public.documents d
                   where d.entity_id = p_entity and d.unfiled_at is null
                     and (d.project_id = any (v_projects)
                          or (v_customer_wide and d.account_id = any (v_accounts))))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'identity_paper',
                    'kind', case x.kind when 'pan' then 'PAN' else x.kind end, 'lastFour', x.last4,
                    'at', x.created_at) order by x.created_at, x.id), '[]'::jsonb)
                    from public.identity_documents x
                    join public.documents d on d.id = x.document_id and d.entity_id = x.entity_id
                   where x.entity_id = p_entity and x.kind <> 'bank_proof' and d.unfiled_at is null
                     and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                     and (d.project_id = any (v_projects)
                          or (v_customer_wide and d.account_id = any (v_accounts)))),
    -- The visit times offered on the person's chats, and the project's visits.
    'visits', (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'offered', 'startsAt', v.starts_at, 'endsAt', v.ends_at,
                 'chosen', v.chosen_at is not null) order by v.starts_at, v.id), '[]'::jsonb)
                 from public.visit_offers v
                where v.entity_id = p_entity and v.thread_id = any (v_threads))
           || (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'visit', 'startsAt', s.starts_at, 'endsAt', s.ends_at, 'state', s.state)
                 order by s.starts_at, s.id), '[]'::jsonb)
                 from public.schedule_slots s
                where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- The subsidy application, each gate's state and days, and each DISCOM pack's day, without
    -- the staff's reasons; the numbers by their last four.
    'subsidy', (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'application', 'state', a.state, 'discom', a.discom,
                  'consumerNo', a.consumer_no, 'portalNo', a.portal_application_no,
                  'sanctionedLoadKw', a.sanctioned_load_kw, 'at', a.created_at)
                  order by a.created_at, a.id), '[]'::jsonb)
                  from public.subsidy_applications a
                 where a.entity_id = p_entity and a.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'gate', 'gate', g.gate, 'state', g.state, 'at', g.submitted_at,
                  'decidedAt', g.decided_at) order by g.position, g.id), '[]'::jsonb)
                  from public.subsidy_gates g
                 where g.entity_id = p_entity and g.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'pack', 'gate', k.gate, 'state', k.state, 'at', k.ready_at)
                  order by k.requested_at, k.id), '[]'::jsonb)
                  from public.discom_packs k
                 where k.entity_id = p_entity and k.project_id = any (v_projects)),
    -- The dispatches of the person's orders; no driver, vehicle or photo.
    'dispatches', (select coalesce(jsonb_agg(jsonb_build_object(
                     'number', d.dispatch_no, 'state', d.state, 'departedAt', d.departed_at,
                     'deliveredAt', d.delivered_at) order by d.created_at, d.id), '[]'::jsonb)
                     from public.dispatches d
                    where d.entity_id = p_entity and d.sales_order_id = any (v_orders)),
    -- J11: the project's handover (the kit by its day, never the PDF) and each maintenance
    -- contract term's dates and state.
    'handover', (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'handover', 'at', h.handed_over_at, 'warrantyBasis', h.warranty_basis,
                   'kitReadyAt', h.kit_ready_at) order by h.handed_over_at, h.id), '[]'::jsonb)
                   from public.project_handovers h
                  where h.entity_id = p_entity and h.project_id = any (v_projects))
             || (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'maintenance', 'startsOn', c.starts_on, 'endsOn', c.ends_on,
                   'termYears', c.term_years, 'state', c.state) order by c.starts_on, c.id),
                   '[]'::jsonb)
                   from public.cmc_register c
                  where c.entity_id = p_entity and c.project_id = any (v_projects)));
end
$$;
