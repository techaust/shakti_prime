-- A joined customer keeps every paper and project (docs/runs/phase7/fu-joined-customers.md): the
-- customer merge and its undoing move every row that names the customer, the guards of the rows that
-- never change let a merge change their customer alone, and a write that reaches a customer merged
-- away meanwhile lands on the customer it was merged into. Which table does what is decided, table by
-- table, in packages/db/tests/security/customer-merge-coverage.test.ts.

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
