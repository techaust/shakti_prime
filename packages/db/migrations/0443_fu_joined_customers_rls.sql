-- A joined customer keeps every paper and project (docs/runs/phase7/fu-joined-customers.md): the
-- customer merge and its undoing move every row that names the customer, the guards of the rows that
-- never change let a merge change their customer alone, and a write that reaches a customer merged
-- away meanwhile lands on the customer it was merged into. Which table does what is decided, table by
-- table, in packages/domain/tests/commands/customer-merge-coverage.test.ts. An erasure reaches every
-- customer joined into the erased one, marks each customer it reached, and no merge or undoing
-- touches a marked one again (docs/07-security.md §5).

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
--    A dealer's terms and outstanding follow the rule of the merge: where the kept dealer has
--    entries of its own in the company, the late one stays on the merged dealer as history.
create or replace function app.follow_customer_merge() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_kept uuid;
  v_moved jsonb;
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
    select cm.kept_account_id, cm.moved_json into v_kept, v_moved from public.customer_merges cm
     where cm.merged_account_id = new.account_id and cm.undone_at is null;
    exit when not found;
    if tg_table_name = 'dealer_terms' then
      exit when exists (select 1 from public.dealer_terms k
                         where k.account_id = v_kept and k.entity_id = new.entity_id
                           and not (k.id = any (app.merge_moved_ids(v_moved, 'dealerTerms'))));
    elsif tg_table_name = 'dealer_outstanding' then
      exit when exists (select 1 from public.dealer_outstanding k
                         where k.account_id = v_kept and k.entity_id = new.entity_id
                           and not (k.id = any (app.merge_moved_ids(v_moved, 'dealerOutstanding'))));
    end if;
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
-- The Agent Inbox names a customer by type and id, with no key: an enquiry passed to a colleague
-- while its customer was being merged away lands on the customer it was merged into.
create or replace function app.follow_customer_merge_inbox() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_kept uuid;
begin
  loop
    perform 1 from public.accounts a where a.id = new.subject_id for key share;
    select cm.kept_account_id into v_kept from public.customer_merges cm
     where cm.merged_account_id = new.subject_id and cm.undone_at is null;
    exit when not found;
    new.subject_id := v_kept;
  end loop;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.follow_customer_merge_inbox() from public, readonly_reporter, app_user;
--> statement-breakpoint
create trigger customer_merge_follow before insert on inbox_items
  for each row when (new.subject_type = 'account')
  execute function app.follow_customer_merge_inbox();
--> statement-breakpoint
-- The mark an erasure leaves on a customer: made by app.erase_privacy_subject() alone, never taken
-- back, so what it forbids stays forbidden.
create or replace function app.guard_account_erasure() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.erasure_reached_at is not distinct from old.erasure_reached_at then
      return new;
    end if;
    if old.erasure_reached_at is not null then
      raise exception 'an erasure''s mark on a customer is never changed' using errcode = '42501';
    end if;
  elsif new.erasure_reached_at is null then
    return new;
  end if;
  if current_user in ('app_user', 'app_reader') then
    raise exception 'only an erasure marks a customer' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.guard_account_erasure() from public, readonly_reporter, app_user;
--> statement-breakpoint
create trigger accounts_erasure_guard before insert or update of erasure_reached_at on accounts
  for each row execute function app.guard_account_erasure();
--> statement-breakpoint

-- 3. The ids of one kind a merge recorded that it moved; none of a kind an earlier merge did not
--    record.
create or replace function app.merge_moved_ids(p_moved jsonb, p_kind text) returns uuid[]
  language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(x::uuid), '{}'::uuid[])
    from pg_catalog.jsonb_array_elements_text(coalesce(p_moved -> p_kind, '[]'::jsonb)) x
$$;
--> statement-breakpoint

-- Whether a customer has anything in a company: work of its own there, or a customer still merged
-- into it that deals with that company (p_but names a merge being undone, which does not count).
create or replace function app.customer_in_company(p_account uuid, p_entity smallint, p_but uuid)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.opportunities x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.sales_orders x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.files x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.serials x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.warranty_claims x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.whatsapp_threads x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.dealer_terms x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.dealer_outstanding x where x.account_id = p_account and x.entity_id = p_entity)
      or exists (select 1 from public.activities x
                  where x.account_id = p_account and x.entity_id = p_entity and x.type = 'note')
      or exists (select 1 from public.customer_merges cm
                   join public.account_entities ae
                     on ae.account_id = cm.merged_account_id and ae.entity_id = p_entity
                  where cm.kept_account_id = p_account and cm.undone_at is null
                    and cm.id is distinct from p_but)
$$;
--> statement-breakpoint
revoke execute on function app.customer_in_company(uuid, smallint, uuid) from public, readonly_reporter, app_user;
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
  v_all_orders jsonb;
  v_payments jsonb;
  v_loans jsonb;
  v_claims_named jsonb;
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
  -- A customer an erasure reached is never merged again: what was erased of it, and what was kept
  -- of it and why, was decided for that customer alone.
  if exists (select 1 from public.accounts a
              where a.id in (p_kept, p_merged) and a.erasure_reached_at is not null) then
    return jsonb_build_object('status', 'erased_customer');
  end if;

  -- From here to the end every row that names the merged customer may change its customer, and
  -- nothing else of an append-only or finished row (the guards below ask for this setting).
  perform pg_catalog.set_config('app.customer_merge', p_merge::text, true);

  -- What follows a lead or an order by its key (ON UPDATE CASCADE), and the claims whose product
  -- was known already, read before anything moves: whose each was is asked later, by the undoing
  -- and by an erasure (app.customer_of_record()).
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_all_orders
    from public.sales_orders x where x.account_id = p_merged;
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_payments
    from public.payments x where x.account_id = p_merged;
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_loans
    from public.customer_loans x where x.account_id = p_merged;
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_claims_named
    from public.warranty_claims x where x.account_id = p_merged and x.serial_id is not null;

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
    'warrantyClaims', v_claims, 'paymentReminders', v_reminders, 'inboxItems', v_inbox,
    'allOrders', v_all_orders, 'payments', v_payments, 'loans', v_loans,
    'warrantyClaimsWithProduct', v_claims_named);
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
  v_all_orders jsonb;
  v_payments jsonb;
  v_loans jsonb;
  v_copies jsonb;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('crm.lead.merge:team') or not app.has_perm('crm.account.write:own') then
    raise exception 'a person holding crm.lead.merge is required' using errcode = '42501';
  end if;
  select * into m from public.customer_merges cm where cm.id = p_merge for update;
  -- A merge of a company the caller is not acting in is answered as one that does not exist.
  if not found or not (m.entity_id = any (v_entities)) then
    return null;
  end if;
  if m.undone_at is not null then
    return jsonb_build_object('status', 'undone_already');
  end if;
  perform 1 from public.accounts a
   where a.id in (m.kept_account_id, m.merged_account_id)
   order by a.id
     for update;
  -- A customer whose details were removed never comes back, nor one an erasure reached and kept:
  -- for the tax records, or for the other people of the customer.
  if exists (select 1 from public.accounts a
              where a.id in (m.kept_account_id, m.merged_account_id)
                and (a.anonymised_at is not null or a.erasure_reached_at is not null)) then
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
  -- whose it is now: the order it was last delivered on. A replacement given for a claim follows the
  -- claim, below.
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
             or (exists (select 1 from public.customer_sites cs
                          where cs.id = x.site_id and cs.account_id = m.merged_account_id)
                 and not exists (select 1 from public.warranty_claims w
                                  where w.replacement_serial_id = x.id)))
    returning x.id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb) into v_serials from moved;
  -- A claim whose product was known when it was moved goes back with it. Any other claim follows
  -- its product where one is named since: to whichever of the two has it now or, for one neither
  -- has any more (it was replaced or sent back), by the order it was last delivered on, else by
  -- whether the merge moved it. A claim that names
  -- no product goes back when the merge moved it, or by its site.
  with moved as (
    update public.warranty_claims x
       set account_id = m.merged_account_id, updated_by = v_actor
     where x.account_id = m.kept_account_id
       and (x.id = any (app.merge_moved_ids(m.moved_json, 'warrantyClaimsWithProduct'))
            or case when x.serial_id is null then
                 x.id = any (app.merge_moved_ids(m.moved_json, 'warrantyClaims'))
                 or exists (select 1 from public.customer_sites cs
                             where cs.id = x.site_id and cs.account_id = m.merged_account_id)
               else
                 coalesce(
                   (select s.account_id = m.merged_account_id from public.serials s
                     where s.id = x.serial_id
                       and s.account_id in (m.kept_account_id, m.merged_account_id)),
                   (select so.account_id = m.merged_account_id
                      from public.dispatch_serials ds
                      join public.dispatches d on d.id = ds.dispatch_id
                      join public.sales_orders so on so.id = d.sales_order_id
                     where ds.serial_id = x.serial_id and d.delivered_at is not null
                       and so.account_id in (m.kept_account_id, m.merged_account_id)
                     order by d.delivered_at desc limit 1),
                   x.serial_id = any (app.merge_moved_ids(m.moved_json, 'serials')))
               end)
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
  -- stays with it in that company, so nobody loses sight of that work. The undone merge keeps the
  -- copy's id: a copy, or a relationship a merge brought and an undoing left, goes once the kept
  -- customer has nothing in that company, which is when the last merge that brought it work there
  -- is undone too.
  with copied as (
    insert into public.account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
    select app.uuid_v7(), m.kept_account_id, ae.entity_id, ae.owner_id, ae.team_id, v_actor
      from public.account_entities ae
     where ae.account_id = m.merged_account_id
       and ae.id = any (app.merge_moved_ids(m.moved_json, 'relationships'))
       and app.customer_in_company(m.kept_account_id, ae.entity_id, m.id)
    on conflict (account_id, entity_id) do nothing
    returning id)
  select coalesce(jsonb_agg(copied.id order by copied.id), '[]'::jsonb) into v_copies from copied;
  delete from public.account_entities ae
   where ae.account_id = m.kept_account_id
     and exists (select 1 from public.customer_merges u
                  where u.kept_account_id = m.kept_account_id
                    and (u.undone_at is not null or u.id = m.id)
                    and (ae.id = any (app.merge_moved_ids(u.moved_json, 'relationships'))
                         or ae.id = any (app.merge_moved_ids(u.moved_json, 'copiedRelationships'))))
     and not app.customer_in_company(m.kept_account_id, ae.entity_id, m.id);

  -- The orders that went back, with the payments and loans that followed them.
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_all_orders
    from public.sales_orders x where x.account_id = m.merged_account_id;
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_payments
    from public.payments x where x.account_id = m.merged_account_id;
  select coalesce(jsonb_agg(x.id order by x.id), '[]'::jsonb) into v_loans
    from public.customer_loans x where x.account_id = m.merged_account_id;

  update public.customer_merges
     set undone_at = pg_catalog.now(), undone_by = v_actor, updated_by = v_actor,
         moved_json = m.moved_json || jsonb_build_object('copiedRelationships', v_copies)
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
      'paymentReminders', v_reminders, 'inboxItems', v_inbox, 'allOrders', v_all_orders,
      'payments', v_payments, 'loans', v_loans));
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

-- 6. Whose a record is, and who one person is, for an erasure and for a person's copy.

-- The customer a record was made for: the first live merge that moved it names it, else the
-- customer it names now. For something made later on an order (a proforma, a delivery, a payment),
-- p_at is when: only a merge after that moved it.
create or replace function app.customer_of_record(p_account uuid, p_kind text, p_id uuid,
                                                  p_at timestamptz default null)
  returns uuid
  language sql stable set search_path = '' as $$
  select coalesce(
    (select cm.merged_account_id from public.customer_merges cm
      where cm.undone_at is null
        and cm.merged_account_id = any (app.joined_customers(array[p_account]))
        and p_id = any (app.merge_moved_ids(cm.moved_json, p_kind))
        and (p_at is null or p_at < cm.created_at)
      order by cm.created_at, cm.id limit 1),
    p_account)
$$;
--> statement-breakpoint
revoke execute on function app.customer_of_record(uuid, text, uuid, timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The orders of these customers the law keeps: invoiced or dispatched, or with a proforma or a
-- payment. A quote that never became such an order keeps nothing.
create or replace function app.tax_kept_orders(p_accounts uuid[]) returns uuid[]
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(so.id), '{}'::uuid[])
    from public.sales_orders so
   where so.account_id = any (p_accounts)
     and (so.state in ('partially_dispatched', 'dispatched', 'invoiced', 'closed')
          or exists (select 1 from public.proformas pf where pf.sales_order_id = so.id)
          or exists (select 1 from public.payment_milestones pm
                      where pm.sales_order_id = so.id and pm.paid_amount > 0))
$$;
--> statement-breakpoint
revoke execute on function app.tax_kept_orders(uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The customers whose name and GSTIN the law keeps, among these and the customers joined into
-- them: each that has such an order, a project, a warranty claim, a loan or a product with a serial
-- number made for it, whichever merge brought it since; and each a proforma, a delivery or a
-- payment of such an order was made for, which after a merge is the customer kept.
create or replace function app.tax_record_customers(p_accounts uuid[]) returns uuid[]
  language sql stable set search_path = '' as $$
  with orders as (
    select so.id, so.account_id from public.sales_orders so
     where so.account_id = any (p_accounts)
       and (so.id = any (app.tax_kept_orders(p_accounts))
            or exists (select 1 from public.projects pj where pj.sales_order_id = so.id)
            or exists (select 1 from public.customer_loans cl where cl.sales_order_id = so.id))),
  owners(id) as (
    select app.customer_of_record(o.account_id, 'allOrders', o.id) from orders o
    union select app.customer_of_record(o.account_id, 'allOrders', o.id, x.created_at)
      from orders o join public.proformas x on x.sales_order_id = o.id
    union select app.customer_of_record(o.account_id, 'allOrders', o.id, x.created_at)
      from orders o join public.dispatches x on x.sales_order_id = o.id
    union select app.customer_of_record(o.account_id, 'allOrders', o.id, x.created_at)
      from orders o join public.payments x on x.sales_order_id = o.id
    union select app.customer_of_record(x.account_id, 'projects', x.id)
      from public.projects x where x.account_id = any (p_accounts)
    union select app.customer_of_record(x.account_id, 'loans', x.id)
      from public.customer_loans x where x.account_id = any (p_accounts)
    union select app.customer_of_record(x.account_id, 'warrantyClaims', x.id)
      from public.warranty_claims x where x.account_id = any (p_accounts)
    union select app.customer_of_record(x.account_id, 'serials', x.id)
      from public.serials x where x.account_id = any (p_accounts))
  select coalesce(pg_catalog.array_agg(o.id order by o.id), '{}'::uuid[]) from owners o
$$;
--> statement-breakpoint
revoke execute on function app.tax_record_customers(uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- A person's name as two records of one person are compared: `contacts.name_key` (lower case,
-- letters and digits only) with the letters of other scripts left in, since the key drops them and
-- two different names in Hindi would both be nothing. Of a name in English letters it is the key.
create or replace function app.person_name_key(p_name text) returns text
  language sql immutable set search_path = '' as $$
  select pg_catalog.regexp_replace(pg_catalog.lower(p_name),
    '[\x01-\x2f\x3a-\x60\x7b-\x7f\u00a0\u2000-\u206f\u3000\ufeff]+', '', 'g')
$$;
--> statement-breakpoint
revoke execute on function app.person_name_key(text) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The records of the one person a record is of: people of one customer with the same phone number
-- and the same name are one person (a person typed in twice and then joined). Another name on a
-- shared number, a family's phone, is another person; a name with no letter or digit says nothing.
-- With a company, only by the customers that deal with it.
create or replace function app.same_person(p_contact uuid, p_entity smallint default null)
  returns uuid[]
  language sql stable set search_path = '' as $$
  with recursive same(id) as (
    select p_contact
    union
    select o.id
      from same s
      join public.contacts c on c.id = s.id
      join public.contact_phones cp on cp.contact_id = c.id
      join public.contact_phones op on op.e164 = cp.e164 and op.contact_id <> cp.contact_id
      join public.contacts o on o.id = op.contact_id
     where app.person_name_key(c.name) <> ''
       and app.person_name_key(o.name) = app.person_name_key(c.name)
       and exists (select 1 from public.account_contacts a
                     join public.account_contacts b on b.account_id = a.account_id
                    where a.contact_id = c.id and b.contact_id = o.id
                      and (p_entity is null
                           or exists (select 1 from public.account_entities ae
                                       where ae.account_id = a.account_id and ae.entity_id = p_entity))))
  select coalesce(pg_catalog.array_agg(s.id order by s.id), '{}'::uuid[]) from same s
$$;
--> statement-breakpoint
revoke execute on function app.same_person(uuid, smallint) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The customers joined into any of these whose only person was this one, before the merge: each
-- was that person's own record, whoever else the customer it was joined into has.
create or replace function app.joined_customers_of_person(p_accounts uuid[], p_people uuid[])
  returns uuid[]
  language sql stable set search_path = '' as $$
  with own as (
    select cm.merged_account_id as id, ac.contact_id
      from public.customer_merges cm
      join public.account_contacts ac on ac.account_id = cm.merged_account_id
     where cm.undone_at is null and cm.merged_account_id = any (app.joined_customers(p_accounts))
    union
    select cm.merged_account_id, (x.value ->> 'id')::uuid
      from public.customer_merges cm
      cross join lateral pg_catalog.jsonb_array_elements(cm.moved_json -> 'contacts') x
     where cm.undone_at is null and cm.merged_account_id = any (app.joined_customers(p_accounts))
       -- Not the people an earlier merge had brought it.
       and not exists (select 1 from public.customer_merges e
                         cross join lateral pg_catalog.jsonb_array_elements(e.moved_json -> 'contacts') y
                        where e.kept_account_id = cm.merged_account_id and e.undone_at is null
                          and y.value ->> 'id' = x.value ->> 'id'))
  select coalesce(pg_catalog.array_agg(g.id order by g.id), '{}'::uuid[])
    from (select o.id from own o
            join public.contacts c on c.id = o.contact_id
           -- A person erased before is nobody's any more.
           where c.name <> ''
           group by o.id
          having pg_catalog.bool_and(o.contact_id = any (p_people))) g
$$;
--> statement-breakpoint
revoke execute on function app.joined_customers_of_person(uuid[], uuid[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Which customers and people an erasure about a lead or a person reaches, read once for the
-- question before it (app.privacy_erasure_joined()) and for the erasure itself:
--   full_accounts   the customers erased whole, with every customer joined into them;
--   person_accounts the customers the person leaves, which have other people, with theirs;
--   own_accounts    of those, the joined ones that were the person's own record, erased too;
--   people          the person's records.
create or replace function app.privacy_erasure_reach(p_entity smallint, p_kind text, p_lead uuid,
                                                     p_contact uuid,
                                                     out full_accounts uuid[],
                                                     out person_accounts uuid[],
                                                     out own_accounts uuid[], out people uuid[])
  language plpgsql stable set search_path = '' as $$
declare
  v_accounts uuid[];
begin
  person_accounts := '{}';
  own_accounts := '{}';
  if p_kind = 'lead' then
    full_accounts := array(select o.account_id from public.opportunities o
                            where o.id = p_lead and o.entity_id = p_entity);
    full_accounts := full_accounts || app.joined_customers(full_accounts);
    -- A person of the customer is erased only when every customer of theirs is erased; the
    -- others are kept and leave the erased customer (finding 9).
    people := array(select distinct ac.contact_id from public.account_contacts ac
                     where ac.account_id = any (full_accounts)
                       and not exists (select 1 from public.account_contacts x
                                        where x.contact_id = ac.contact_id
                                          and not (x.account_id = any (full_accounts)))
                     order by 1);
    return;
  end if;
  people := app.same_person(p_contact);
  v_accounts := array(select distinct ac.account_id from public.account_contacts ac
                       where ac.contact_id = any (people) order by 1);
  -- A customer joined into another of theirs is decided by that one.
  v_accounts := array(select a from pg_catalog.unnest(v_accounts) a
                       where not (a = any (app.joined_customers(v_accounts))));
  full_accounts := array(select a from pg_catalog.unnest(v_accounts) a
                          where not exists (select 1 from public.account_contacts ac
                                             where ac.account_id = a
                                               and not (ac.contact_id = any (people))));
  person_accounts := array(select a from pg_catalog.unnest(v_accounts) a
                            where not (a = any (full_accounts)));
  own_accounts := app.joined_customers_of_person(person_accounts, people);
  full_accounts := full_accounts || app.joined_customers(full_accounts);
  person_accounts := person_accounts || app.joined_customers(person_accounts);
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_erasure_reach(smallint, text, uuid, uuid)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- For the question before an erasure: how many customers joined into the person's are erased with
-- them, and how many the erasure reaches at all (no merge it reached is undone after it). Counts
-- only, across the companies, as the erasure itself goes.
create or replace function app.privacy_erasure_joined(p_entity smallint, p_request uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v record;
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'erasure' or r.subject_kind = 'employee' or r.erased_at is not null then
    return pg_catalog.jsonb_build_object('erased', 0, 'reached', 0);
  end if;
  select * into v from app.privacy_erasure_reach(p_entity, r.subject_kind, r.opportunity_id, r.contact_id);
  return (select pg_catalog.jsonb_build_object(
            'erased', pg_catalog.count(*) filter (where cm.merged_account_id = any (v.full_accounts || v.own_accounts)),
            'reached', pg_catalog.count(*))
            from public.customer_merges cm
           where cm.undone_at is null
             and cm.merged_account_id = any (v.full_accounts || v.person_accounts));
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_erasure_joined(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_erasure_joined(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 7. The erasure as it stood (the projects' part and the whole), with those customers.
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
  -- A paper goes with the customer it was filed for, whichever merge brought it since; one filed for
  -- a project stays with the project.
  v_documents := array(select d.id from public.documents d
                        where d.account_id = any (p_full) and d.project_id is null
                          and app.customer_of_record(d.account_id, 'documents', d.id)
                              = any (v_erased_whole));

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

  -- The files erased: the papers of a customer erased whole; every upload for a customer that was
  -- never filed, the kept ones' too, since no record the law keeps holds it; and the copies of the
  -- papers sent that were never filed (their WhatsApp source is erased with the chat's media).
  v_files := array(
    select d.file_id from public.documents d where d.id = any (v_documents)
    union select f.id from public.files f
     where f.purpose = 'customer_document' and f.account_id = any (p_full)
       and f.deleted_at is null
       and not exists (select 1 from public.documents d
                        where d.file_id = f.id and not (d.id = any (v_documents)))
       and not exists (select 1 from public.identity_documents i
                        where i.masked_file_id = f.id and not (i.document_id = any (v_documents)))
       -- A paper sent on WhatsApp goes with its intake, below, unless its customer goes.
       and (app.customer_of_record(f.account_id, 'files', f.id) = any (v_erased_whole)
            or not exists (select 1 from public.document_intakes i
                            where f.id in (i.masked_file_id, i.source_file_id)))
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
create or replace function app.erase_privacy_subject(p_entity smallint, p_request uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_now timestamptz := pg_catalog.now();
  v_reach record;
  v_person_only uuid[] := '{}';
  -- The joined customers that were the person's own record, of customers with other people.
  v_own uuid[] := '{}';
  v_full uuid[] := '{}';
  v_kept_accounts uuid[] := '{}';
  v_leads uuid[];
  v_contacts uuid[];
  v_unlink uuid[] := '{}';
  v_threads uuid[];
  v_phone_ids uuid[];
  v_numbers text[];
  v_names text[];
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
  v_holding uuid[];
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
    select * into v_reach
      from app.privacy_erasure_reach(p_entity, r.subject_kind, r.opportunity_id, r.contact_id);
    v_full := v_reach.full_accounts;
    v_person_only := v_reach.person_accounts;
    v_own := v_reach.own_accounts;
    v_contacts := v_reach.people;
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
  -- Each spelling of the person's name, to find it in a kept customer's rows.
  v_names := array(select distinct c.name from public.contacts c
                    where c.id = any (v_contacts) and pg_catalog.length(c.name) >= 3);
  v_threads := array(select x.id from public.whatsapp_threads x
                      where x.account_id = any (v_full) or x.contact_phone_id = any (v_phone_ids));
  -- DP1b (review 8): the chats are locked, in id order, before anything on them is erased, so a
  -- message or a paper the WhatsApp path adds at the same time waits for the erasure.
  perform 1 from public.whatsapp_threads x where x.id = any (v_threads) order by x.id for update;
  -- The calls to the erased people's numbers, whatever lead they were on.
  v_person_calls := array(select pc.id from public.provider_calls pc
                           where pc.contact_phone_id = any (v_phone_ids));
  v_orders := array(select so.id from public.sales_orders so where so.account_id = any (v_full));
  -- What the law keeps, and whose name with it: only the customer's a record was made for
  -- (app.tax_record_customers()), so a customer that has nothing of its own keeps no name because
  -- another was joined into it, and a joined one keeps its own.
  v_kept_orders := app.tax_kept_orders(v_full);
  v_kept_accounts := array(select a from pg_catalog.unnest(app.tax_record_customers(v_full || v_person_only)) a
                            where a = any (v_full || v_own));
  v_holding := array(
    select so.account_id from public.sales_orders so where so.id = any (v_kept_orders)
    union select x.account_id from public.projects x where x.account_id = any (v_full)
    union select x.account_id from public.warranty_claims x where x.account_id = any (v_full)
    union select x.account_id from public.customer_loans x where x.account_id = any (v_full)
    union select x.account_id from public.serials x where x.account_id = any (v_full));
  v_kept_quotes := array(select so.quote_id from public.sales_orders so
                          where so.id = any (v_kept_orders) and so.quote_id is not null);
  v_kept_sites := array(
    select so.site_id from public.sales_orders so
     where so.id = any (v_kept_orders) and so.site_id is not null
    union select pj.site_id from public.projects pj
     where pj.account_id = any (v_full) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w
     where w.account_id = any (v_full) and w.site_id is not null);

  -- DP1b: each module's records of the person, in a fixed order (docs/runs/phase7/
  -- dp1b-privacy-coverage.md, point 6): what each erased by kind, what it keeps with why, the
  -- files it erased and the ids whose audit rows are blanked.
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_projects(p_entity, v_full, v_kept_accounts, v_leads, v_threads, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_logistics(p_entity, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_finance(p_entity, v_full, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_people(p_entity, p_request, null, v_full || v_own, v_kept_accounts, v_leads, v_contacts,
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
  -- A file's name can hold the person's, so it goes with the file, for one deleted before too.
  update public.files f
     set name = 'Erased file', updated_by = v_actor
   where (f.id = any (v_files) or f.id = any (v_part_files)
          or (f.purpose = 'customer_document' and f.account_id = any (v_full) and f.deleted_at is not null))
     and f.name <> 'Erased file';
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
   where (ac.contact_id = any (v_contacts) and ac.account_id = any (v_person_only))
      or (ac.contact_id = any (v_unlink) and ac.account_id = any (v_full));

  update public.customer_sites x
     set address = null, village = null, pin = null, lat = null, lng = null,
         technical_json = '{}'::jsonb,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.account_id = any (v_full) and not (x.id = any (v_kept_sites));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sites', v_n);

  -- A customer that loses its name but still holds a kept record of one joined into it is archived,
  -- not marked anonymised: an order under way there goes on, and app.refuse_anonymised_customer()
  -- would refuse its next step.
  update public.accounts x
     set name = '', gstin = null,
         anonymised_at = case when x.id = any (v_holding) then x.anonymised_at else v_now end,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts));
  get diagnostics v_n = row_count;
  -- Every customer the erasure reached, the kept ones and the ones the person left too: no merge
  -- or undoing touches one again (docs/07-security.md §5).
  update public.accounts x
     set erasure_reached_at = v_now, updated_by = v_actor
   where x.id = any (v_full || v_person_only) and x.erasure_reached_at is null;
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
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full || v_own))
        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_person_only))
             or (ir.created_type = 'opportunity'
                 and ir.created_id in (select o.id from public.opportunities o
                                         where o.account_id = any (v_person_only))))
            and (exists (select 1 from pg_catalog.unnest(v_names) n
                          where ir.raw_json::text ilike '%' || n || '%')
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
                  = any (array(select s::text from pg_catalog.unnest(v_leads || v_full || v_own || v_contacts) s))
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
              and x.input_json ->> 'accountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'opportunityId'
              and x.input_json ->> 'opportunityId'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'existingAccountId'
              and x.input_json ->> 'existingAccountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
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
              and (exists (select 1 from pg_catalog.unnest(v_names) n
                            where x.input_json::text ilike '%' || n || '%'
                               or x.after_json::text ilike '%' || n || '%'
                               or x.before_json::text ilike '%' || n || '%')
                   or exists (select 1 from pg_catalog.unnest(v_numbers) n
                               where pg_catalog.regexp_replace(x.input_json::text, '\D', '', 'g')
                                     like '%' || pg_catalog.right(n, 10) || '%')));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    -- A customer with other people stays theirs, and so does one joined into it that had them.
    (select pg_catalog.jsonb_build_object('record', 'shared_customer', 'count', pg_catalog.count(*), 'reason', 'other_people')
       from pg_catalog.unnest(v_person_only) a where not (a = any (v_own)) having pg_catalog.count(*) > 0),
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
       from public.customer_loans cl where cl.account_id = any (v_full) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'projects', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.projects pj where pj.account_id = any (v_full) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'warranty_claims', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.warranty_claims w where w.account_id = any (v_full) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'serials', 'count', pg_catalog.count(*), 'reason', 'stock_ledger')
       from public.serials s where s.account_id = any (v_full) having pg_catalog.count(*) > 0),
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

-- 8. A person's own copy, as it stood (DP1b), by the same rule of who one person is, with the
--    joined customers that were that person's alone.
create or replace function app.privacy_export_records(p_entity smallint, p_request uuid, p_file uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_accounts uuid[];
  v_people uuid[];
  -- The customers whose own record the copy lists: v_accounts with the joined ones that were theirs.
  v_records uuid[];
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
    -- The customer's person, when it has only one, by one record or several (app.same_person()).
    v_people := array(select ac.contact_id from public.account_contacts ac
                       where ac.account_id = any (v_accounts) order by 1);
    v_contacts := case when v_people <@ app.same_person(v_people[1], p_entity)
                       then v_people else '{}'::uuid[] end;
    v_records := v_accounts || app.joined_customers_of_person(v_accounts, v_contacts);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    v_sites := array(select o.site_id from public.opportunities o
                      where o.id = r.opportunity_id and o.site_id is not null);
    -- The lead's chats with its person, or with no one named; never another person's.
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity and th.opportunity_id = r.opportunity_id
                          and (th.contact_phone_id is null or th.contact_phone_id = any (v_phones)));
    v_customer_wide := false;
  else
    v_contacts := app.same_person(r.contact_id, p_entity);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    -- The customers of the company the person is the only person of.
    v_accounts := array(select distinct ac.account_id from public.account_contacts ac
                          join public.account_entities ae
                            on ae.account_id = ac.account_id and ae.entity_id = p_entity
                         where ac.contact_id = any (v_contacts)
                           and not exists (select 1 from public.account_contacts x
                                            where x.account_id = ac.account_id
                                              and not (x.contact_id = any (v_contacts))));
    -- With them the customers that were the person's own before they were joined, into one of these
    -- or into a customer with other people; never one that was someone else's, kept for tax with
    -- its name when that person was erased.
    v_people := array(select distinct ac.account_id from public.account_contacts ac
                       where ac.contact_id = any (v_contacts));
    v_records := v_accounts || app.joined_customers_of_person(v_people, v_contacts);
    v_leads := array(select o.id from public.opportunities o
                      where o.entity_id = p_entity and o.account_id = any (v_accounts));
    v_sites := array(select s.id from public.customer_sites s where s.account_id = any (v_accounts));
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity
                          and (th.contact_phone_id = any (v_phones) or th.account_id = any (v_accounts)));
    v_customer_wide := true;
  end if;
  -- A customer joined into another is listed only when it dealt with this company itself.
  v_records := array(
    select distinct a from pg_catalog.unnest(v_records) a
     where a = any (v_accounts)
        or exists (select 1 from public.account_entities ae
                    where ae.account_id = a and ae.entity_id = p_entity)
        or exists (select 1 from public.customer_merges cm
                     join public.account_entities ae
                       on ae.id = any (app.merge_moved_ids(cm.moved_json, 'relationships'))
                    where cm.merged_account_id = a and cm.undone_at is null and ae.entity_id = p_entity));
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
                    from public.accounts a where a.id = any (v_records) and a.name <> ''),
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
--> statement-breakpoint

-- 9. The customers of an import its rollback keeps, as it stood, with those of a live merge.
create or replace function app.import_accounts_in_use(p_job uuid, p_accounts uuid[])
returns setof uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_importer uuid;
  v_ids uuid[];
begin
  select j.entity_id, j.created_by into v_entity, v_importer
    from public.import_jobs j
   where j.id = p_job and j.kind = 'accounts';
  if not found or app.user_id() is null
     or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not app.has_perm('imports.write:entity') then
    raise exception 'import job % is outside the request scope', p_job
      using errcode = 'insufficient_privilege';
  end if;
  -- The job's own customers among those given, locked in one order so two rollbacks never wait
  -- on each other crosswise; then their contacts.
  select coalesce(array_agg(l.id), '{}'::uuid[]) into v_ids
    from (select a.id
            from public.accounts a
           where a.id = any (coalesce(p_accounts, '{}'::uuid[]))
             and exists (select 1 from public.import_rows r
                          where r.job_id = p_job and r.state = 'committed'
                            and r.created_type = 'account' and r.created_id = a.id)
           order by a.id
             for update of a) l;
  perform 1
     from (select c.id
             from public.contacts c
             join public.account_contacts ac on ac.contact_id = c.id
            where ac.account_id = any (v_ids)
            order by c.id
              for update of c) l;
  return query
    select a.id
      from public.accounts a
     where a.id = any (v_ids)
       and (exists (select 1 from public.opportunities o
                    where o.account_id = a.id and o.archived_at is null)
        or exists (select 1
                     from public.account_contacts ac
                     join public.consents c on c.contact_id = ac.contact_id
                    where ac.account_id = a.id)
        or exists (select 1 from public.account_entities ae
                    where ae.account_id = a.id and ae.created_at <> a.created_at)
        or exists (select 1 from public.activities v
                    where v.account_id = a.id and v.created_at >= a.created_at
                      and v.actor_principal_id <> v_importer)
        or exists (select 1
                     from public.opportunities o
                     join public.opportunity_tags g on g.opportunity_id = o.id
                    where o.account_id = a.id and g.created_at >= a.created_at
                      and g.created_by <> v_importer)
        or exists (select 1 from public.quotes q where q.account_id = a.id)
        -- A merge that can still be undone: archiving the customer kept, or the import's own
        -- customer joined away, would leave both closed.
        or exists (select 1 from public.customer_merges cm
                    where a.id in (cm.kept_account_id, cm.merged_account_id) and cm.undone_at is null)
        or exists (select 1 from public.sales_orders so where so.account_id = a.id)
        or exists (select 1 from public.dealer_terms t where t.account_id = a.id)
        or exists (select 1 from public.dealer_outstanding d where d.account_id = a.id)
        or exists (select 1
                     from public.opportunities o
                     join public.calls c on c.opportunity_id = o.id
                    where o.account_id = a.id)
        or a.updated_by is distinct from v_importer and a.updated_by is not null);
end
$$;
--> statement-breakpoint

-- 10. The orders a voucher may be about, as it stood, with those of the customers joined into another.
create or replace function app.recon_candidates(p_entity smallint, p_buyer_order_no text,
                                                p_gstin text)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_no text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_buyer_order_no, '')));
  v_result jsonb;
begin
  perform app.recon_caller(p_entity);
  with recursive up(named, id) as (
    select a.id, a.id from public.accounts a where p_gstin is not null and a.gstin = p_gstin
    union
    select u.named, cm.kept_account_id from public.customer_merges cm
      join up u on u.id = cm.merged_account_id
     where cm.undone_at is null),
  -- The customer kept now, with the customers of the GSTIN that were joined into it.
  joined(kept, named) as (
    select u.id, pg_catalog.array_agg(u.named) from up u
     where u.id <> u.named
       and not exists (select 1 from public.customer_merges cm
                        where cm.merged_account_id = u.id and cm.undone_at is null)
     group by u.id),
  found as (
    select so.id as order_id, 'sales_order'::text as ref_type, so.id as ref_id,
           'buyer_order_no'::text as method, so.so_no as number
      from public.sales_orders so
     where v_no <> '' and so.entity_id = p_entity and so.so_no = v_no
    union all
    select p.sales_order_id, 'proforma', p.id, 'buyer_order_no', p.proforma_no
      from public.proformas p
     where v_no <> '' and p.entity_id = p_entity and p.proforma_no = v_no
    union all
    select so.id, 'sales_order', so.id, 'gstin', so.so_no
      from public.accounts a
      join public.sales_orders so on so.account_id = a.id and so.entity_id = p_entity
     where p_gstin is not null and a.gstin = p_gstin
       and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
    union all
    -- A customer joined into another: the orders it brought carry its own GSTIN in the accounts
    -- still, and so may the later ones when the customer kept has no GSTIN of its own.
    select so.id, 'sales_order', so.id, 'gstin', so.so_no
      from joined j
      join public.accounts k on k.id = j.kept
      join public.sales_orders so on so.account_id = k.id and so.entity_id = p_entity
     where so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
       and (k.gstin is null
            or (k.gstin <> p_gstin
                and app.customer_of_record(k.id, 'allOrders', so.id) = any (j.named)))
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'orderId', f.order_id, 'refType', f.ref_type, 'refId', f.ref_id, 'method', f.method,
           'number', f.number, 'soNo', so.so_no, 'state', so.state, 'accountId', so.account_id,
           'grandTotal', so.grand_total::numeric(14, 2)::text,
           'planned', exists (select 1 from public.payment_milestones m
                               where m.sales_order_id = so.id),
           'owed', app.recon_order_balance(so.id)::numeric(14, 2)::text)
           order by f.method, so.so_no, f.ref_type), '[]'::jsonb)
    into v_result
    from found f
    join public.sales_orders so on so.id = f.order_id;
  return v_result;
end
$$;
