-- A joined customer keeps every paper and project (docs/runs/phase7/fu-joined-customers.md): the
-- customer merge and its undoing move every row that names the customer, the guards of the rows that
-- never change let a merge change their customer alone, and a write that reaches a customer merged
-- away meanwhile lands on the customer it was merged into. Which table does what is decided, table by
-- table, in packages/domain/tests/commands/customer-merge-coverage.test.ts. An erasure reaches every
-- customer joined into the erased one.

-- 1. The rows that never change, or not any more, let a merge or its undoing change their customer
--    and nothing else, as the timeline and a dealer's credit entries do. No request role may update
--    the column, so the setting alone gives nobody anything.
create or replace function app.payment_reminders_append_only() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> ''
     and pg_catalog.to_jsonb(new) - 'account_id' = pg_catalog.to_jsonb(old) - 'account_id' then
    return new;
  end if;
  raise exception 'a payment reminder is never changed or removed' using errcode = '42501';
end
$$;
--> statement-breakpoint
create or replace function app.payments_append_only() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> ''
     and pg_catalog.to_jsonb(new) - 'account_id' = pg_catalog.to_jsonb(old) - 'account_id' then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint
revoke execute on function app.payments_append_only() from public, readonly_reporter, app_user;
--> statement-breakpoint
drop trigger payments_append_only on payments;
--> statement-breakpoint
create trigger payments_append_only before update or delete on payments
  for each row execute function app.payments_append_only();
--> statement-breakpoint
create or replace function app.documents_guard_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> ''
     and pg_catalog.to_jsonb(new) - array['account_id', 'updated_at']
         = pg_catalog.to_jsonb(old) - array['account_id', 'updated_at'] then
    return new;
  end if;
  if old.unfiled_at is not null then
    raise exception 'an unfiled document stays unfiled' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create or replace function app.warranty_claims_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_perm text;
  v_allowed text[];
  v_changed text[];
begin
  -- A customer merge, or its undoing, changes whose claim it is and nothing else, in any state.
  if coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> ''
     and pg_catalog.to_jsonb(new) - array['account_id', 'updated_at', 'updated_by']
         = pg_catalog.to_jsonb(old) - array['account_id', 'updated_at', 'updated_by'] then
    return new;
  end if;
  if old.state in ('closed', 'rejected') then
    raise exception 'warranty claim % is %', old.id, old.state
      using errcode = 'check_violation', constraint = 'warranty_claim_transition_not_allowed';
  end if;
  case
    when old.state = 'raised' and new.state = 'serial_identified' then
      v_perm := 'inventory.warranty.write:entity';
      v_allowed := array['item_id', 'serial_id'];
    when old.state = 'serial_identified' and new.state = 'replacement_issued' then
      v_perm := 'inventory.warranty.write:entity';
      v_allowed := array['replacement_serial_id'];
    when old.state = 'replacement_issued' and new.state = 'rma_raised' then
      v_perm := 'procurement.po.write:entity';
      v_allowed := array['vendor_id', 'supplier_rma_ref'];
    when old.state = 'rma_raised' and new.state = 'closed' then
      v_perm := 'procurement.grn.write:entity';
      v_allowed := array['settlement', 'supplier_serial_id'];
    when old.state in ('raised', 'serial_identified') and new.state = 'rejected' then
      v_perm := 'inventory.warranty.write:entity';
      v_allowed := array['rejected_reason'];
    else
      raise exception 'warranty claim % cannot go from % to %', old.id, old.state, new.state
        using errcode = 'check_violation', constraint = 'warranty_claim_transition_not_allowed';
  end case;
  if not app.has_perm(v_perm) then
    raise exception 'permission % required for this step of warranty claim %', v_perm, old.id
      using errcode = 'insufficient_privilege';
  end if;
  v_changed := array_remove(array[
    case when new.item_id is distinct from old.item_id then 'item_id' end,
    case when new.serial_id is distinct from old.serial_id then 'serial_id' end,
    case when new.replacement_serial_id is distinct from old.replacement_serial_id
         then 'replacement_serial_id' end,
    case when new.vendor_id is distinct from old.vendor_id then 'vendor_id' end,
    case when new.supplier_rma_ref is distinct from old.supplier_rma_ref then 'supplier_rma_ref' end,
    case when new.settlement is distinct from old.settlement then 'settlement' end,
    case when new.supplier_serial_id is distinct from old.supplier_serial_id
         then 'supplier_serial_id' end,
    case when new.rejected_reason is distinct from old.rejected_reason then 'rejected_reason' end
  ], null);
  if not (v_changed <@ v_allowed) then
    raise exception 'warranty claim %: the step to % changes only its own columns', old.id, new.state
      using errcode = 'check_violation', constraint = 'warranty_claim_transition_not_allowed';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 2. A write that names a customer directly and reaches it after a merge has moved everything away
--    (a paper uploaded, a project drafted, a product delivered while the two were being merged)
--    lands on the customer it was merged into. The lock is the one the row's own foreign key takes:
--    the write waits for the merge and then reads its result, or comes first and the merge moves it.
--    A lead, a site, a contact and a note ask for a live customer themselves (app.hold_customer()).
create or replace function app.follow_customer_merge() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_kept uuid;
begin
  if new.account_id is null
     or coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> '' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.account_id is not distinct from old.account_id then
      return new;
    end if;
  end if;
  loop
    perform 1 from public.accounts a where a.id = new.account_id for key share;
    select cm.kept_account_id into v_kept from public.customer_merges cm
     where cm.merged_account_id = new.account_id and cm.undone_at is null;
    exit when not found;
    new.account_id := v_kept;
  end loop;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.follow_customer_merge() from public, readonly_reporter, app_user;
--> statement-breakpoint
create trigger customer_merge_follow before insert on customer_loans
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on dealer_outstanding
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on dealer_terms
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on document_intakes
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on document_requests
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on documents
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on files
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on identity_documents
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on payment_reminders
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on payments
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on projects
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on sales_orders
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert on warranty_claims
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert or update of account_id on serials
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint
create trigger customer_merge_follow before insert or update of account_id on whatsapp_threads
  for each row execute function app.follow_customer_merge();
--> statement-breakpoint

-- 3. The ids of one kind a merge recorded that it moved; none of a kind an earlier merge did not
--    record.
create or replace function app.merge_moved_ids(p_moved jsonb, p_kind text) returns uuid[]
  language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(x::uuid), '{}'::uuid[])
    from pg_catalog.jsonb_array_elements_text(coalesce(p_moved -> p_kind, '[]'::jsonb)) x
$$;
--> statement-breakpoint

-- 4. The merge and its undoing, as they stood, with the customer's projects, papers, files,
--    products, warranty claims, reminders and Agent Inbox items.
create or replace function app.merge_customers(
  p_merge uuid, p_kept uuid, p_merged uuid, p_entity smallint, p_candidate uuid
)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_found integer;
  v_sites jsonb;
  v_relationships jsonb;
  v_contacts jsonb;
  v_consents jsonb;
  v_leads jsonb;
  v_tasks jsonb;
  v_tags jsonb;
  v_activities jsonb;
  v_orders jsonb;
  v_terms jsonb;
  v_outstanding jsonb;
  v_threads jsonb;
  v_projects jsonb;
  v_requests jsonb;
  v_intakes jsonb;
  v_files jsonb;
  v_documents jsonb;
  v_identity jsonb;
  v_serials jsonb;
  v_claims jsonb;
  v_reminders jsonb;
  v_inbox jsonb;
  v_moved jsonb;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('crm.lead.merge:team') or not app.has_perm('crm.account.write:own') then
    raise exception 'a person holding crm.lead.merge is required' using errcode = '42501';
  end if;
  if not (p_entity = any (v_entities)) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_kept = p_merged then
    return jsonb_build_object('status', 'missing');
  end if;
  -- Both customers, live, locked in id order so two merges of one pair cannot cross.
  select count(*) into v_found
    from (select 1 from public.accounts a
           where a.id in (p_kept, p_merged) and a.archived_at is null
           order by a.id
             for update) locked;
  if v_found <> 2
     or not exists (select 1 from public.account_entities ae
                     where ae.account_id in (p_kept, p_merged) and ae.entity_id = p_entity)
     or not exists (select 1 from public.account_entities ae where ae.account_id = p_kept)
     or not exists (select 1 from public.account_entities ae where ae.account_id = p_merged) then
    return jsonb_build_object('status', 'missing');
  end if;
  if exists (select 1 from public.account_entities ae
              where ae.account_id in (p_kept, p_merged) and not (ae.entity_id = any (v_entities)))
     or exists (select 1 from public.opportunities o
                 where o.account_id = p_merged and not (o.entity_id = any (v_entities))) then
    return jsonb_build_object('status', 'other_company');
  end if;
  if exists (select 1 from public.account_entities ae
              where ae.account_id in (p_kept, p_merged)
                and not app.scope_ok('crm.account.write', ae.owner_id, ae.team_id))
     or exists (select 1 from public.opportunities o
                 where o.account_id = p_merged
                   and not app.scope_ok('crm.lead.write', o.owner_id, o.team_id)) then
    return jsonb_build_object('status', 'held_by_other');
  end if;
  if exists (select 1 from public.referral_partners rp where rp.account_id = p_merged) then
    return jsonb_build_object('status', 'partner');
  end if;
  -- Only the Executive makes or unmakes a dealer (DOM-1, the owner's decision of 13-10-2026): a
  -- dealer is merged only with a dealer, so a merge never leaves a dealer's terms, outstanding and
  -- orders on a customer that is not one, off Accounts' lists.
  if (select count(*) from public.accounts a
       where a.id in (p_kept, p_merged) and a.type = 'dealer') = 1 then
    return jsonb_build_object('status', 'dealer_mismatch');
  end if;

  -- From here to the end every row that names the merged customer may change its customer, and
  -- nothing else of an append-only or finished row (the guards below ask for this setting).
  perform pg_catalog.set_config('app.customer_merge', p_merge::text, true);

  with moved as (
    update public.customer_sites cs
       set account_id = p_kept, updated_by = v_actor
     where cs.account_id = p_merged
    returning cs.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_sites from moved;

  with moved as (
    update public.account_entities ae
       set account_id = p_kept, updated_by = v_actor
     where ae.account_id = p_merged
       and not exists (select 1 from public.account_entities k
                        where k.account_id = p_kept and k.entity_id = ae.entity_id)
    returning ae.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_relationships from moved;

  with before as (
    select ac.contact_id, ac.role
      from public.account_contacts ac
     where ac.account_id = p_merged
       and not exists (select 1 from public.account_contacts k
                        where k.account_id = p_kept and k.contact_id = ac.contact_id)),
  moved as (
    update public.account_contacts ac
       set account_id = p_kept,
           role = case when ac.role = 'owner' then 'other' else ac.role end,
           updated_by = v_actor
      from before b
     where ac.account_id = p_merged and ac.contact_id = b.contact_id
    returning ac.contact_id, b.role)
  select coalesce(jsonb_agg(jsonb_build_object('id', moved.contact_id, 'role', moved.role)
                            order by moved.contact_id), '[]'::jsonb)
    into v_contacts from moved;

  select coalesce(jsonb_agg(c.id order by c.id), '[]'::jsonb) into v_consents
    from public.consents c
   where c.contact_id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_contacts) x);

  select coalesce(jsonb_agg(t.id order by t.id), '[]'::jsonb) into v_tasks
    from public.tasks t where t.account_id = p_merged;
  select coalesce(jsonb_agg(jsonb_build_object('opportunityId', ot.opportunity_id,
                                               'tagId', ot.tag_id)), '[]'::jsonb)
    into v_tags
    from public.opportunity_tags ot where ot.account_id = p_merged;

  -- The merged customer's WhatsApp threads (W1): a thread on one of its leads follows the lead
  -- (ON UPDATE CASCADE), the others are moved after the leads; every one is recorded.
  select coalesce(jsonb_agg(t.id order by t.id), '[]'::jsonb) into v_threads
    from public.whatsapp_threads t where t.account_id = p_merged;

  with moved as (
    update public.opportunities o
       set account_id = p_kept, updated_by = v_actor
     where o.account_id = p_merged
    returning o.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_leads from moved;

  update public.whatsapp_threads t
     set account_id = p_kept, updated_by = v_actor
   where t.account_id = p_merged and t.opportunity_id is null;

  with moved as (
    update public.activities a
       set account_id = p_kept
     where a.account_id = p_merged
    returning a.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_activities from moved;

  -- A dealer's own orders (those without a lead) follow the customer; an order of a lead moved
  -- with the lead (ON UPDATE CASCADE). The dealer's terms and outstanding entries of a company
  -- move when the kept customer has none of its own there; where it has, its own stay the current
  -- ones (the merged entries would otherwise override them by date, or count one debt twice) and
  -- the merged customer's stay on it, kept as history.
  with moved as (
    update public.sales_orders so
       set account_id = p_kept, updated_by = v_actor
     where so.account_id = p_merged and so.opportunity_id is null
    returning so.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_orders from moved;
  with moved as (
    update public.dealer_terms dt
       set account_id = p_kept
     where dt.account_id = p_merged
       and not exists (select 1 from public.dealer_terms k
                        where k.account_id = p_kept and k.entity_id = dt.entity_id)
    returning dt.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_terms from moved;
  with moved as (
    update public.dealer_outstanding d
       set account_id = p_kept
     where d.account_id = p_merged
       and not exists (select 1 from public.dealer_outstanding k
                        where k.account_id = p_kept and k.entity_id = d.entity_id)
    returning d.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_outstanding from moved;

  -- What was sold, installed and filed for the customer: its projects, its papers with their files,
  -- requests and identity records, the products it holds and its warranty claims. The payments and
  -- loans of an order followed it (ON UPDATE CASCADE).
  with moved as (
    update public.projects x
       set account_id = p_kept, updated_by = v_actor
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_projects from moved;
  with moved as (
    update public.document_requests x
       set account_id = p_kept
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_requests from moved;
  with moved as (
    update public.document_intakes x
       set account_id = p_kept, updated_by = v_actor
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_intakes from moved;
  with moved as (
    update public.files x
       set account_id = p_kept
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_files from moved;
  with moved as (
    update public.documents x
       set account_id = p_kept
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_documents from moved;
  with moved as (
    update public.identity_documents x
       set account_id = p_kept
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_identity from moved;
  with moved as (
    update public.serials x
       set account_id = p_kept, updated_by = v_actor
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_serials from moved;
  with moved as (
    update public.warranty_claims x
       set account_id = p_kept, updated_by = v_actor
     where x.account_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_claims from moved;

  -- A customer is reminded once a day (payment_reminders_account_day_unique), so the day's reminder
  -- counts for the kept customer from now on. On a day both were reminded the kept customer's own
  -- already counts, and the merged customer's stays on it as history.
  with moved as (
    update public.payment_reminders x
       set account_id = p_kept
     where x.account_id = p_merged
       and not exists (select 1 from public.payment_reminders k
                        where k.account_id = p_kept and k.reminded_on = x.reminded_on)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_reminders from moved;

  -- The Agent Inbox names a customer by type and id, with no key.
  with moved as (
    update public.inbox_items x
       set subject_id = p_kept, updated_by = v_actor
     where x.subject_type = 'account' and x.subject_id = p_merged
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_inbox from moved;

  update public.accounts
     set archived_at = pg_catalog.now(), updated_by = v_actor
   where id = p_merged;

  v_moved := jsonb_build_object(
    'contacts', v_contacts, 'sites', v_sites, 'relationships', v_relationships,
    'leads', v_leads, 'tasks', v_tasks, 'tags', v_tags, 'consents', v_consents,
    'activities', v_activities, 'orders', v_orders, 'dealerTerms', v_terms,
    'dealerOutstanding', v_outstanding, 'whatsappThreads', v_threads, 'projects', v_projects,
    'documentRequests', v_requests, 'documentIntakes', v_intakes, 'files', v_files,
    'documents', v_documents, 'identityDocuments', v_identity, 'serials', v_serials,
    'warrantyClaims', v_claims, 'paymentReminders', v_reminders, 'inboxItems', v_inbox);
  insert into public.customer_merges
    (id, entity_id, kept_account_id, merged_account_id, candidate_id, moved_json, created_by)
  values (p_merge, p_entity, p_kept, p_merged, p_candidate, v_moved, v_actor);
  perform pg_catalog.set_config('app.customer_merge', '', true);
  return jsonb_build_object('status', 'merged', 'moved', v_moved);
end
$$;
--> statement-breakpoint
create or replace function app.unmerge_customers(p_merge uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  m public.customer_merges%rowtype;
  v_leads uuid[];
  rel record;
  v_relationships jsonb := '[]'::jsonb;
  v_sites jsonb;
  v_back_leads jsonb;
  v_contacts jsonb;
  v_consents jsonb;
  v_tasks jsonb;
  v_tags jsonb;
  v_activities jsonb;
  v_orders jsonb;
  v_terms jsonb;
  v_outstanding jsonb;
  v_threads jsonb;
  v_projects jsonb;
  v_requests jsonb;
  v_intakes jsonb;
  v_files jsonb;
  v_documents jsonb;
  v_identity jsonb;
  v_serials jsonb;
  v_replacements jsonb;
  v_claims jsonb;
  v_reminders jsonb;
  v_inbox jsonb;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('crm.lead.merge:team') or not app.has_perm('crm.account.write:own') then
    raise exception 'a person holding crm.lead.merge is required' using errcode = '42501';
  end if;
  select * into m from public.customer_merges cm where cm.id = p_merge for update;
  if not found or not (m.entity_id = any (v_entities)) then
    return jsonb_build_object('status', 'missing');
  end if;
  if m.undone_at is not null then
    return jsonb_build_object('status', 'undone_already');
  end if;
  perform 1 from public.accounts a
   where a.id in (m.kept_account_id, m.merged_account_id)
   order by a.id
     for update;
  -- A customer whose details were removed never comes back.
  if exists (select 1 from public.accounts a
              where a.id in (m.kept_account_id, m.merged_account_id) and a.anonymised_at is not null) then
    return jsonb_build_object('status', 'erased');
  end if;
  if exists (select 1 from public.accounts a
              where a.id = m.kept_account_id and a.archived_at is not null) then
    return jsonb_build_object('status', 'kept_merged');
  end if;
  select coalesce(array_agg(x::uuid), '{}'::uuid[]) into v_leads
    from jsonb_array_elements_text(m.moved_json -> 'leads') x;
  if exists (select 1 from public.account_entities ae
              where ae.account_id in (m.kept_account_id, m.merged_account_id)
                and not (ae.entity_id = any (v_entities)))
     or exists (select 1 from public.opportunities o
                 where o.id = any (v_leads) and not (o.entity_id = any (v_entities))) then
    return jsonb_build_object('status', 'other_company');
  end if;
  if exists (select 1 from public.account_entities ae
              where ae.account_id in (m.kept_account_id, m.merged_account_id)
                and not app.scope_ok('crm.account.write', ae.owner_id, ae.team_id))
     or exists (select 1 from public.opportunities o
                 where o.id = any (v_leads)
                   and not app.scope_ok('crm.lead.write', o.owner_id, o.team_id)) then
    return jsonb_build_object('status', 'held_by_other');
  end if;

  -- As in app.merge_customers(): the append-only and finished rows change their customer only.
  perform pg_catalog.set_config('app.customer_merge', p_merge::text, true);

  update public.accounts
     set archived_at = null, updated_by = v_actor
   where id = m.merged_account_id;

  for rel in
    select ae.id, ae.entity_id, ae.owner_id, ae.team_id
      from public.account_entities ae
     where ae.account_id = m.kept_account_id
       and ae.id in (select x::uuid
                       from jsonb_array_elements_text(m.moved_json -> 'relationships') x)
  loop
    if exists (select 1 from public.opportunities o
                where o.account_id = m.kept_account_id and o.entity_id = rel.entity_id
                  and not (o.id = any (v_leads))) then
      insert into public.account_entities
        (id, account_id, entity_id, owner_id, team_id, created_by)
      values (app.uuid_v7(), m.merged_account_id, rel.entity_id, rel.owner_id, rel.team_id,
              v_actor)
      on conflict do nothing;
    else
      update public.account_entities
         set account_id = m.merged_account_id, updated_by = v_actor
       where id = rel.id;
    end if;
    v_relationships := v_relationships || jsonb_build_array(rel.id);
  end loop;

  with moved as (
    update public.customer_sites
       set account_id = m.merged_account_id, updated_by = v_actor
     where account_id = m.kept_account_id
       and id in (select x::uuid from jsonb_array_elements_text(m.moved_json -> 'sites') x)
    returning id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_sites from moved;

  with moved as (
    update public.opportunities
       set account_id = m.merged_account_id, updated_by = v_actor
     where account_id = m.kept_account_id and id = any (v_leads)
    returning id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_back_leads from moved;

  with moved as (
    update public.account_contacts ac
       set account_id = m.merged_account_id, role = c.role, updated_by = v_actor
      from (select (x ->> 'id')::uuid as contact_id, x ->> 'role' as role
              from jsonb_array_elements(m.moved_json -> 'contacts') x) c
     where ac.account_id = m.kept_account_id and ac.contact_id = c.contact_id
    returning ac.contact_id, c.role)
  select coalesce(jsonb_agg(jsonb_build_object('id', moved.contact_id, 'role', moved.role)
                            order by moved.contact_id), '[]'::jsonb)
    into v_contacts from moved;

  -- The WhatsApp threads the merge moved (W1): those on a lead went back with it (ON UPDATE
  -- CASCADE); the others go back here, with a chat begun since with a person who went back.
  update public.whatsapp_threads t
     set account_id = m.merged_account_id, updated_by = v_actor
   where t.account_id = m.kept_account_id and t.opportunity_id is null
     and (t.id = any (app.merge_moved_ids(m.moved_json, 'whatsappThreads'))
          or exists (select 1 from public.contact_phones cp
                      where cp.id = t.contact_phone_id
                        and cp.contact_id in (select (x ->> 'id')::uuid
                                                from jsonb_array_elements(v_contacts) x)));
  select coalesce(jsonb_agg(t.id order by t.id), '[]'::jsonb) into v_threads
    from public.whatsapp_threads t
   where t.account_id = m.merged_account_id
     and t.id = any (app.merge_moved_ids(m.moved_json, 'whatsappThreads'));

  -- What went back with the leads (tasks and tags, ON UPDATE CASCADE) and the contacts (consents).
  select coalesce(jsonb_agg(t.id order by t.id), '[]'::jsonb) into v_tasks
    from public.tasks t
   where t.account_id = m.merged_account_id
     and t.id in (select x::uuid from jsonb_array_elements_text(m.moved_json -> 'tasks') x);
  select coalesce(jsonb_agg(jsonb_build_object('opportunityId', ot.opportunity_id,
                                               'tagId', ot.tag_id)), '[]'::jsonb)
    into v_tags
    from public.opportunity_tags ot
   where ot.account_id = m.merged_account_id
     and exists (select 1 from jsonb_array_elements(m.moved_json -> 'tags') x
                  where (x ->> 'opportunityId')::uuid = ot.opportunity_id
                    and (x ->> 'tagId')::uuid = ot.tag_id);
  select coalesce(jsonb_agg(c.id order by c.id), '[]'::jsonb) into v_consents
    from public.consents c
   where c.contact_id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_contacts) x)
     and c.id in (select x::uuid from jsonb_array_elements_text(m.moved_json -> 'consents') x);

  -- The timeline rows the merge moved, and those written since on a lead that went back.
  with moved as (
    update public.activities a
       set account_id = m.merged_account_id
     where a.account_id = m.kept_account_id
       and (a.id = any (app.merge_moved_ids(m.moved_json, 'activities'))
            or a.opportunity_id = any (array(select x::uuid
                                               from jsonb_array_elements_text(v_back_leads) x)))
    returning a.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_activities from moved;

  -- What a merge moved of the dealer's own orders, terms and outstanding goes back too.
  with moved as (
    update public.sales_orders so
       set account_id = m.merged_account_id, updated_by = v_actor
     where so.account_id = m.kept_account_id and so.opportunity_id is null
       and so.id in (select x::uuid
                       from jsonb_array_elements_text(coalesce(m.moved_json -> 'orders', '[]'::jsonb)) x)
    returning so.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_orders from moved;
  with moved as (
    update public.dealer_terms dt
       set account_id = m.merged_account_id
     where dt.account_id = m.kept_account_id
       and dt.id in (select x::uuid
                       from jsonb_array_elements_text(coalesce(m.moved_json -> 'dealerTerms', '[]'::jsonb)) x)
    returning dt.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_terms from moved;
  with moved as (
    update public.dealer_outstanding d
       set account_id = m.merged_account_id
     where d.account_id = m.kept_account_id
       and d.id in (select x::uuid
                      from jsonb_array_elements_text(coalesce(m.moved_json -> 'dealerOutstanding', '[]'::jsonb)) x)
    returning d.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_outstanding from moved;

  -- What was sold, installed and filed goes back by what it belongs to, so work added since the
  -- merge is never parted from its own customer: a project, its papers and a reminder follow the
  -- order, a product the order it was last delivered on, a claim its product or its site. What
  -- belongs to nothing else goes back when the merge moved it.
  with moved as (
    update public.projects x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.sales_orders so
                    where so.id = x.sales_order_id and so.account_id = m.merged_account_id)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_projects from moved;
  with moved as (
    update public.document_requests x
       set account_id = m.merged_account_id
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.projects p
                    where p.id = x.project_id and p.account_id = m.merged_account_id)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_requests from moved;
  with moved as (
    update public.document_intakes x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.projects p
                    where p.id = x.project_id and p.account_id = m.merged_account_id)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_intakes from moved;
  -- A paper and its file name one customer, so a file goes back with its paper and a paper with
  -- its file.
  with moved as (
    update public.files x
       set account_id = m.merged_account_id
     where x.account_id = m.kept_account_id
       and (x.id = any (app.merge_moved_ids(m.moved_json, 'files'))
            or exists (select 1 from public.documents d
                         join public.projects p on p.id = d.project_id
                        where d.file_id = x.id and p.account_id = m.merged_account_id)
            or exists (select 1 from public.document_intakes i
                        where i.masked_file_id = x.id and i.account_id = m.merged_account_id))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_files from moved;
  with moved as (
    update public.documents x
       set account_id = m.merged_account_id
     where x.account_id = m.kept_account_id
       and (x.id = any (app.merge_moved_ids(m.moved_json, 'documents'))
            or exists (select 1 from public.files f
                        where f.id = x.file_id and f.account_id = m.merged_account_id))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_documents from moved;
  with moved as (
    update public.identity_documents x
       set account_id = m.merged_account_id
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.documents d
                    where d.id = x.document_id and d.account_id = m.merged_account_id)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_identity from moved;

  -- A product the merge moved, or one added since at a site that went back, unless a delivery says
  -- whose it is now: the order it was last delivered on.
  with moved as (
    update public.serials x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and coalesce(
             (select so.account_id = m.merged_account_id
                from public.dispatch_serials ds
                join public.dispatches d on d.id = ds.dispatch_id
                join public.sales_orders so on so.id = d.sales_order_id
               where ds.serial_id = x.id and d.delivered_at = x.delivered_at
                 and so.account_id in (m.kept_account_id, m.merged_account_id)
               limit 1),
             x.id = any (app.merge_moved_ids(m.moved_json, 'serials'))
             or exists (select 1 from public.customer_sites cs
                         where cs.id = x.site_id and cs.account_id = m.merged_account_id))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_serials from moved;
  with moved as (
    update public.warranty_claims x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and (x.id = any (app.merge_moved_ids(m.moved_json, 'warrantyClaims'))
            or exists (select 1 from public.serials s
                        where s.id = x.serial_id and s.account_id = m.merged_account_id)
            or exists (select 1 from public.customer_sites cs
                        where cs.id = x.site_id and cs.account_id = m.merged_account_id))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_claims from moved;
  -- The product given since for a claim that went back.
  with moved as (
    update public.serials x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.warranty_claims w
                    where w.replacement_serial_id = x.id and w.account_id = m.merged_account_id)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_replacements from moved;

  with moved as (
    update public.payment_reminders x
       set account_id = m.merged_account_id
     where x.account_id = m.kept_account_id
       and exists (select 1 from public.sales_orders so
                    where so.id = x.sales_order_id and so.account_id = m.merged_account_id)
       and not exists (select 1 from public.payment_reminders k
                        where k.account_id = m.merged_account_id and k.reminded_on = x.reminded_on)
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_reminders from moved;
  with moved as (
    update public.inbox_items x
       set subject_id = m.merged_account_id, updated_by = v_actor
     where x.subject_type = 'account' and x.subject_id = m.kept_account_id
       and x.id = any (app.merge_moved_ids(m.moved_json, 'inboxItems'))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_inbox from moved;

  -- A relationship that went back leaves the kept customer a copy of its own where work added since
  -- stays with it in that company, so nobody loses sight of that work.
  insert into public.account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
  select app.uuid_v7(), m.kept_account_id, ae.entity_id, ae.owner_id, ae.team_id, v_actor
    from public.account_entities ae
   where ae.account_id = m.merged_account_id
     and ae.id = any (app.merge_moved_ids(m.moved_json, 'relationships'))
     and (exists (select 1 from public.sales_orders x
                   where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.files x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.serials x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.warranty_claims x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.whatsapp_threads x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.dealer_terms x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.dealer_outstanding x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id)
          or exists (select 1 from public.activities x
                      where x.account_id = m.kept_account_id and x.entity_id = ae.entity_id
                        and x.type = 'note'))
  on conflict (account_id, entity_id) do nothing;

  update public.customer_merges
     set undone_at = pg_catalog.now(), undone_by = v_actor, updated_by = v_actor
   where id = m.id;
  perform pg_catalog.set_config('app.customer_merge', '', true);
  return jsonb_build_object(
    'status', 'undone', 'keptAccountId', m.kept_account_id,
    'mergedAccountId', m.merged_account_id, 'candidateId', m.candidate_id,
    'entityId', m.entity_id,
    'moved', jsonb_build_object(
      'contacts', v_contacts, 'sites', v_sites, 'relationships', v_relationships,
      'leads', v_back_leads, 'tasks', v_tasks, 'tags', v_tags, 'consents', v_consents,
      'activities', v_activities, 'orders', v_orders, 'dealerTerms', v_terms,
      'dealerOutstanding', v_outstanding, 'whatsappThreads', v_threads, 'projects', v_projects,
      'documentRequests', v_requests, 'documentIntakes', v_intakes, 'files', v_files,
      'documents', v_documents, 'identityDocuments', v_identity,
      'serials', v_serials || v_replacements, 'warrantyClaims', v_claims,
      'paymentReminders', v_reminders, 'inboxItems', v_inbox));
end
$$;
--> statement-breakpoint

-- 5. The customers joined into any of these, through as many joins as there are, not themselves.
create or replace function app.joined_customers(p_accounts uuid[]) returns uuid[]
  language sql stable set search_path = '' as $$
  with recursive joined(id) as (
    select cm.merged_account_id from public.customer_merges cm
     where cm.kept_account_id = any (p_accounts) and cm.undone_at is null
    union
    select cm.merged_account_id from public.customer_merges cm
      join joined j on j.id = cm.kept_account_id
     where cm.undone_at is null)
  select coalesce(pg_catalog.array_agg(j.id order by j.id), '{}'::uuid[]) from joined j
$$;
--> statement-breakpoint
revoke execute on function app.joined_customers(uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- 6. The erasure as it stood, with those customers.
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
  v_found uuid[];
  v_held uuid[];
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

  -- The customers erased whole, and the people erased. A customer joined into another is part of
  -- it, through as many joins as there are, so it is erased or kept with it. They are held in id
  -- order and read again until they are the ones held: a join that was running when this began is
  -- waited for, and what it brought is erased too.
  loop
    if r.subject_kind = 'lead' then
      v_full := array(select o.account_id from public.opportunities o
                       where o.id = r.opportunity_id and o.entity_id = p_entity);
      v_full := v_full || app.joined_customers(v_full);
      -- A person of the customer is erased only when every customer of theirs is erased; the
      -- others are kept and leave the erased customer (finding 9).
      v_contacts := array(select distinct ac.contact_id from public.account_contacts ac
                           where ac.account_id = any (v_full)
                             and not exists (select 1 from public.account_contacts x
                                              where x.contact_id = ac.contact_id
                                                and not (x.account_id = any (v_full)))
                           order by 1);
    else
      v_accounts := array(select ac.account_id from public.account_contacts ac
                           where ac.contact_id = r.contact_id order by 1);
      -- A customer joined into another of theirs is decided by that one.
      v_accounts := array(select a from pg_catalog.unnest(v_accounts) a
                           where not (a = any (app.joined_customers(v_accounts))));
      v_full := array(select a from pg_catalog.unnest(v_accounts) a
                       where not exists (select 1 from public.account_contacts ac
                                          where ac.account_id = a and ac.contact_id <> r.contact_id));
      v_person_only := array(select a from pg_catalog.unnest(v_accounts) a
                              where not (a = any (v_full)));
      v_full := v_full || app.joined_customers(v_full);
      v_person_only := v_person_only || app.joined_customers(v_person_only);
      v_contacts := array[r.contact_id];
    end if;
    v_unlink := array(select distinct ac.contact_id from public.account_contacts ac
                       where ac.account_id = any (v_full) and not (ac.contact_id = any (v_contacts)));
    v_found := array(select a from pg_catalog.unnest(v_full || v_person_only) a order by a);
    exit when v_found = v_held;
    v_held := v_found;
    perform 1 from public.accounts a where a.id = any (v_held) order by a.id for update;
  end loop;

  -- Hold their leads in every company and the people, in id order.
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
        or exists (select 1 from public.serials s where s.account_id = a)
        -- A joined customer's records are the kept customer's now. One of them that the law keeps
        -- was made in the joined customer's own name, so that name is kept with it.
        or exists (select 1 from public.customer_merges cm
                    where cm.merged_account_id = a and cm.undone_at is null
                      and (exists (select 1 from public.sales_orders so
                                    where so.account_id = any (v_full) and so.created_at < cm.created_at
                                      and (so.opportunity_id = any (app.merge_moved_ids(cm.moved_json, 'leads'))
                                           or so.id = any (app.merge_moved_ids(cm.moved_json, 'orders')))
                                      and (so.id = any (v_kept_orders)
                                           or exists (select 1 from public.projects pj
                                                       where pj.sales_order_id = so.id)
                                           or exists (select 1 from public.customer_loans cl
                                                       where cl.sales_order_id = so.id)))
                           or exists (select 1 from public.warranty_claims w
                                       where w.account_id = any (v_full)
                                         and w.id = any (app.merge_moved_ids(cm.moved_json, 'warrantyClaims')))
                           or exists (select 1 from public.serials s
                                       where s.account_id = any (v_full)
                                         and s.id = any (app.merge_moved_ids(cm.moved_json, 'serials'))))));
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
