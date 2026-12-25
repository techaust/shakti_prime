-- The clean-up of old customers reaches the ones joined into another (the owner, 23-12-2026;
-- docs/runs/phase7/fu-joined-retention.md). A customer and every customer joined into it are one
-- question and one act: they are kept together or their details are removed together. A join is no
-- reason to keep any more, a product with a serial number and a warranty claim are, a person's
-- request about their data holds the clean-up, and what goes is what an erasure takes.
--
-- Restated from their latest text: app.lead_kept_reason(), app.lead_idle(), app.lead_is_stale(),
-- app.retention_kept_lapse_merge() and app.refuse_anonymised_customer() (the clean-up's first
-- migration), app.customer_idle() (the WhatsApp fix), app.anonymise_stale_leads() (the Co-pilot's
-- notes), app.erased_files_gone() (the erased files' sweep), app.record_inbound_call() (the inbound
-- calls), app.record_missed_call() (the teams' lead work) and app.erase_privacy_people() (what an
-- erasure takes in every module).

-- The four that ask of a list of customers plan once (plan_cache_mode = force_generic_plan): with a
-- list the planner would plan the whole question again for each lead, which costs ten times the
-- question itself.

-- 1. The customers judged together: this one and every one joined into it, through as many joins as
--    there are, in id order. Of a customer that is itself joined into another it answers only that
--    part; app.lead_is_stale() refuses it.
create or replace function app.retention_customers(p_account uuid) returns uuid[]
  language plpgsql stable set search_path = '' as $$
begin
  -- Most customers were never joined with any, and this is asked for every lead the job looks at.
  if not exists (select 1 from public.customer_merges cm
                  where cm.kept_account_id = p_account and cm.undone_at is null) then
    return array[p_account];
  end if;
  return array(select distinct a
                 from pg_catalog.unnest(app.joined_customers(array[p_account]) || p_account) a
                order by a);
end
$$;
--> statement-breakpoint
revoke execute on function app.retention_customers(uuid) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 2. The files a person sent on WhatsApp go with the customer (the owner, 24-12-2026), as an erasure
--    takes them. The rule stands here alone. With false they would stay on the blanked chat until
--    the three years of the chat's own files are over.
create or replace function app.retention_takes_chat_files() returns boolean
  language sql immutable set search_path = '' as $$
  select true
$$;
--> statement-breakpoint
revoke execute on function app.retention_takes_chat_files() from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 3. Why a lead is kept, whatever the time, or null when nothing keeps it, asked of its customer
--    and every customer joined into it. The lead's own facts first: won; Qualified reached
--    (`qualified_at`). Then what any of them has: a quote; an order (a project, a payment, a loan and
--    a commission each have one); a product with a serial number or a warranty claim (`product`),
--    whose name the warranty needs, as an erasure keeps it; a dealer's credit or a referral partner's
--    record; another lead that won or reached Qualified (`other_lead`); a company that knows any of
--    them with no lead of any of them there, such as a customers file or a dealer (`customer`); the
--    type of a dealer or referral partner (`dealer`), which lapses when the type changes back.
create or replace function app.lead_kept_reason(p_lead uuid) returns text
  language plpgsql stable set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_ids uuid[];
begin
  v_ids := (select app.retention_customers(o.account_id) from public.opportunities o where o.id = p_lead);
  return (
    select case
             when o.state = 'won' then 'won'
             when o.qualified_at is not null then 'qualified'
             when exists (select 1 from public.quotes x where x.opportunity_id = o.id)
               or exists (select 1 from public.quotes x where x.account_id = any (v_ids)) then 'quote'
             when exists (select 1 from public.sales_orders x where x.opportunity_id = o.id)
               or exists (select 1 from public.sales_orders x where x.account_id = any (v_ids)) then 'order'
             when exists (select 1 from public.commission_accruals x where x.opportunity_id = o.id)
               then 'commission'
             when exists (select 1 from public.serials x where x.account_id = any (v_ids))
               or exists (select 1 from public.warranty_claims x where x.account_id = any (v_ids))
               then 'product'
             when exists (select 1 from public.dealer_terms x where x.account_id = any (v_ids))
               or exists (select 1 from public.dealer_outstanding x where x.account_id = any (v_ids))
               then 'dealer_credit'
             when exists (select 1 from public.referral_partners x where x.account_id = any (v_ids))
               then 'referral_partner'
             when exists (select 1 from public.opportunities x
                           where x.account_id = any (v_ids) and x.id <> o.id
                             and (x.state = 'won' or x.qualified_at is not null))
               then 'other_lead'
             when exists (select 1 from public.account_entities e
                           where e.account_id = any (v_ids)
                             and not exists (select 1 from public.opportunities x
                                              where x.account_id = any (v_ids)
                                                and x.entity_id = e.entity_id))
               then 'customer'
             when exists (select 1 from public.accounts x
                           where x.id = any (v_ids) and x.type not in ('household', 'farm', 'business'))
               then 'dealer'
           end
      from public.opportunities o
     where o.id = p_lead
  );
end
$$;
--> statement-breakpoint

-- 4. The customers' chats as contact: those tied to them, and every chat on a number of theirs, in
--    any company and whoever's it is. A chat on a number two customers have is tied to neither, and
--    a message to a sister company opens a chat there: they wrote all the same. A person put away
--    still has their number. What the clean-up empties is only the chats tied to the customers.
create or replace function app.retention_chats(p_customers uuid[]) returns uuid[]
  language sql stable set search_path = '' as $$
  select array(
    select t.id from public.whatsapp_threads t where t.account_id = any (p_customers)
    union
    select t.id
      from public.account_contacts ac
      join public.contact_phones p on p.contact_id = ac.contact_id
      join public.whatsapp_threads t on t.wa_id = pg_catalog.substr(p.e164, 2)
     where ac.account_id = any (p_customers)
     order by 1)
$$;
--> statement-breakpoint
revoke execute on function app.retention_chats(uuid[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

--    What counts as contact since a moment, with these customers or about these leads: the name of
--    the first source found, or null when there is none. THIS IS THE ONE LIST. It is what the
--    customer did (a message, a call, a paper) and what somebody of ours, or an assistant, did about
--    them (a note, a task, a paper filed or taken off, a call placed without a result, a number typed
--    in). A date a job writes on its own is left out, or nobody would ever become idle: a file's
--    `updated_at` moves with the checks and the hourly sweep, a call's with its recording, a chat's
--    with the platform's own answers (it counts when a person made the change). The register in
--    packages/db/src/testing/retention-contact.ts says of every table with a customer and a date
--    whether it counts and why, and its test fails until a new table is on it.
--    Each source is counted, not asked for with `exists`: for the first row alone the planner reads a
--    large table from its start, and the nightly look over a company's leads took ten times as long.
create or replace function app.retention_contact(p_customers uuid[], p_leads uuid[],
                                                 p_since timestamptz) returns text
  language plpgsql stable set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_chats uuid[] := app.retention_chats(p_customers);
begin
  return (
    select case
      -- About a lead.
      when 0 < (select pg_catalog.count(*) from public.opportunities x
                    where x.id = any (p_leads)
                      and (x.created_at >= p_since or x.updated_at >= p_since
                           or x.state_changed_at >= p_since)) then 'opportunities'
      when 0 < (select pg_catalog.count(*) from public.calls x
                    where x.opportunity_id = any (p_leads)
                      and (x.started_at >= p_since or x.created_at >= p_since)) then 'calls'
      when 0 < (select pg_catalog.count(*) from public.provider_calls x
                    where x.opportunity_id = any (p_leads)
                      and (x.started_at >= p_since or x.created_at >= p_since)) then 'provider_calls'
      when 0 < (select pg_catalog.count(*) from public.tasks x
                    where x.opportunity_id = any (p_leads)
                      and (x.updated_at >= p_since or x.due_at >= p_since)) then 'tasks'
      when 0 < (select pg_catalog.count(*) from public.lead_qualifications x
                    where x.opportunity_id = any (p_leads) and x.updated_at >= p_since)
        then 'lead_qualifications'
      when 0 < (select pg_catalog.count(*) from public.sizings x
                    where x.opportunity_id = any (p_leads) and x.created_at >= p_since) then 'sizings'
      when 0 < (select pg_catalog.count(*) from public.opportunity_tags x
                    where x.opportunity_id = any (p_leads) and x.created_at >= p_since)
        then 'opportunity_tags'
      when 0 < (select pg_catalog.count(*) from public.copilot_notes x
                    where x.opportunity_id = any (p_leads) and x.created_at >= p_since)
        then 'copilot_notes'
      when 0 < (select pg_catalog.count(*) from public.voice_commands x
                    where x.input_json ->> 'opportunityId'
                          = any (array(select l::text from pg_catalog.unnest(p_leads) l))
                      and x.created_at >= p_since) then 'voice_commands'
      -- About a customer: their own rows, their people, sites and companies.
      when 0 < (select pg_catalog.count(*) from public.accounts x
                    where x.id = any (p_customers) and x.anonymised_at is null
                      and x.updated_at >= p_since) then 'accounts'
      when 0 < (select pg_catalog.count(*) from public.activities x
                    where x.account_id = any (p_customers) and x.created_at >= p_since)
        then 'activities'
      when 0 < (select pg_catalog.count(*) from public.account_entities x
                    where x.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'account_entities'
      when 0 < (select pg_catalog.count(*) from public.customer_sites x
                    where x.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'customer_sites'
      when 0 < (select pg_catalog.count(*) from public.customer_sites s
                     join public.attendance_events x on x.customer_site_id = s.id
                    where s.account_id = any (p_customers)
                      and (x.occurred_at >= p_since or x.created_at >= p_since))
        then 'attendance_events'
      when 0 < (select pg_catalog.count(*) from public.account_contacts x
                    where x.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'account_contacts'
      when 0 < (select pg_catalog.count(*) from public.account_contacts ac
                     join public.contacts x on x.id = ac.contact_id
                    where ac.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'contacts'
      when 0 < (select pg_catalog.count(*) from public.account_contacts ac
                     join public.contact_phones x on x.contact_id = ac.contact_id
                    where ac.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'contact_phones'
      when 0 < (select pg_catalog.count(*) from public.account_contacts ac
                     join public.consents x on x.contact_id = ac.contact_id
                    where ac.account_id = any (p_customers) and x.updated_at >= p_since)
        then 'consents'
      -- A call from or to the person's number that no lead was found for. One from a number several
      -- people have names none of them: it moves the day of each one's number instead (step 14).
      when 0 < (select pg_catalog.count(*) from public.account_contacts ac
                     join public.contact_phones p on p.contact_id = ac.contact_id
                     join public.provider_calls x on x.contact_phone_id = p.id
                    where ac.account_id = any (p_customers)
                      and (x.started_at >= p_since or x.created_at >= p_since))
        then 'provider_calls'
      -- Their chats, and those on a number of theirs (app.retention_chats()): what they wrote, what
      -- went to them, and a person's hand on the chat.
      when 0 < (select pg_catalog.count(*) from public.whatsapp_threads x
                    where x.id = any (v_chats)
                      and (x.last_inbound_at >= p_since
                           or (x.updated_at >= p_since
                               and exists (select 1 from public.principals p
                                            where p.id = x.updated_by and p.kind = 'user'))))
        then 'whatsapp_threads'
      when 0 < (select pg_catalog.count(*) from public.whatsapp_messages x
                    where x.thread_id = any (v_chats) and x.created_at >= p_since)
        then 'whatsapp_messages'
      -- Their papers: uploaded, filed, taken off again, sent by chat and passed on, asked for.
      when 0 < (select pg_catalog.count(*) from public.files x
                    where x.account_id = any (p_customers) and x.purpose = 'customer_document'
                      and x.created_at >= p_since) then 'files'
      when 0 < (select pg_catalog.count(*) from public.documents x
                    where x.account_id = any (p_customers)
                      and (x.filed_at >= p_since or x.unfiled_at >= p_since)) then 'documents'
      when 0 < (select pg_catalog.count(*) from public.document_intakes x
                    where x.account_id = any (p_customers)
                      and (x.created_at >= p_since
                           or (x.state_changed_at >= p_since and x.decided_by is not null)))
        then 'document_intakes'
      when 0 < (select pg_catalog.count(*) from public.document_requests x
                    where x.account_id = any (p_customers) and x.requested_at >= p_since)
        then 'document_requests'
      -- About either: work in the Agent Inbox, an assistant's action, a duplicate card a person
      -- decided on, a request about their data.
      when 0 < (select pg_catalog.count(*) from public.inbox_items x
                    where x.subject_id = any (p_customers || p_leads) and x.updated_at >= p_since)
        then 'inbox_items'
      when 0 < (select pg_catalog.count(*) from public.agent_actions x
                    where x.input_json ->> 'opportunityId'
                          = any (array(select l::text from pg_catalog.unnest(p_leads) l))
                      and (x.created_at >= p_since or x.decided_at >= p_since))
        or 0 < (select pg_catalog.count(*) from public.agent_actions x
                    where x.input_json ->> 'accountId'
                          = any (array(select a::text from pg_catalog.unnest(p_customers) a))
                      and (x.created_at >= p_since or x.decided_at >= p_since))
        or 0 < (select pg_catalog.count(*) from public.agent_actions x
                    where x.input_json ->> 'threadId'
                          = any (array(select t::text from pg_catalog.unnest(v_chats) t))
                      and (x.created_at >= p_since or x.decided_at >= p_since))
        then 'agent_actions'
      when 0 < (select pg_catalog.count(*) from public.duplicate_candidates x
                    where x.account_id = any (p_customers) and x.decided_at >= p_since)
        or 0 < (select pg_catalog.count(*) from public.duplicate_candidates x
                    where x.other_account_id = any (p_customers) and x.decided_at >= p_since)
        or 0 < (select pg_catalog.count(*) from public.duplicate_candidates x
                    where x.kind = 'lead' and x.opportunity_id = any (p_leads)
                      and x.decided_at >= p_since)
        or 0 < (select pg_catalog.count(*) from public.duplicate_candidates x
                    where x.other_opportunity_id = any (p_leads) and x.decided_at >= p_since)
        then 'duplicate_candidates'
      when 0 < (select pg_catalog.count(*) from public.privacy_requests x
                    where x.opportunity_id = any (p_leads) and x.created_at >= p_since)
        or 0 < (select pg_catalog.count(*) from public.account_contacts ac
                     join public.privacy_requests x on x.contact_id = ac.contact_id
                    where ac.account_id = any (p_customers) and x.created_at >= p_since)
        then 'privacy_requests'
    end
  );
end
$$;
--> statement-breakpoint
revoke execute on function app.retention_contact(uuid[], uuid[], timestamptz) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 5. Whether there was no contact about one lead itself since the cutoff (step 4) and nothing still
--    uses it, but for its open duplicate card: one that names a lead joined away or archived is on
--    no screen, so nobody could ever close it, and it holds nothing.
create or replace function app.lead_idle(p_lead uuid, p_cutoff timestamptz) returns boolean
  language plpgsql stable set search_path = '' as $$
begin
  return (
    select exists (
      select 1
        from public.opportunities o
       where o.id = p_lead
         and o.anonymised_at is null
         and (o.archived_at is not null
              or (not exists (select 1 from public.duplicate_candidates x
                                join public.opportunities l on l.id = x.other_opportunity_id
                               where x.kind = 'lead' and x.opportunity_id = o.id and x.state = 'open'
                                 and l.archived_at is null)
                  and not exists (select 1 from public.duplicate_candidates x
                                    join public.opportunities l on l.id = x.opportunity_id
                                   where x.other_opportunity_id = o.id and x.state = 'open'
                                     and l.archived_at is null))))
  ) and app.retention_contact('{}', array[p_lead], p_cutoff) is null;
end
$$;
--> statement-breakpoint

-- 6. Whether there was no contact with a customer, or with any customer joined into it, since the
--    cutoff (step 4) and nothing else uses them now: in no duplicate card a screen shows open,
--    sharing none of their people with a customer outside, and no request of theirs about their data
--    in hand. Their leads are asked one by one (step 5). A joined customer an erasure blanked before
--    holds nothing by its own row.
create or replace function app.customer_idle(p_account uuid, p_cutoff timestamptz)
  returns boolean
  language plpgsql stable set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_ids uuid[] := app.retention_customers(p_account);
begin
  return (
    select exists (
      select 1
        from public.accounts a
       where a.id = p_account
         and a.anonymised_at is null
         and not exists (select 1 from public.duplicate_candidates x
                           join public.accounts one on one.id = x.account_id
                           join public.accounts other on other.id = x.other_account_id
                          where x.account_id = any (v_ids) and x.state = 'open'
                            and one.archived_at is null and other.archived_at is null)
         and not exists (select 1 from public.duplicate_candidates x
                           join public.accounts one on one.id = x.account_id
                           join public.accounts other on other.id = x.other_account_id
                          where x.other_account_id = any (v_ids) and x.state = 'open'
                            and one.archived_at is null and other.archived_at is null)
         and not exists (select 1
                           from public.account_contacts ac
                           join public.account_contacts x on x.contact_id = ac.contact_id
                          where ac.account_id = any (v_ids) and not (x.account_id = any (v_ids)))
         and not exists (select 1
                           from public.account_contacts ac
                           join public.privacy_requests r on r.contact_id = ac.contact_id
                          where ac.account_id = any (v_ids) and r.state not in ('answered', 'refused'))
         and not exists (select 1
                           from public.opportunities o
                           join public.privacy_requests r on r.opportunity_id = o.id
                          where o.account_id = any (v_ids) and r.state not in ('answered', 'refused')))
  ) and app.retention_contact(v_ids, '{}', p_cutoff) is null;
end
$$;
--> statement-breakpoint

-- 7. Whether a lead may be anonymised now: nothing keeps it or its customers (step 3), they are idle
--    (step 6), and so is every lead of theirs, in every company, this one included. They go with all
--    their leads at once; one live lead keeps them all. A lead already anonymised is passed over. The
--    leads of a group are all on the customer at the top: no command leaves one on a customer that is
--    joined away, so one found there keeps everybody, since nobody can say how it came to be there.
create or replace function app.lead_is_stale(p_lead uuid, p_cutoff timestamptz) returns boolean
  language plpgsql stable set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_account uuid;
  v_ids uuid[];
begin
  select o.account_id into v_account
    from public.opportunities o where o.id = p_lead and o.anonymised_at is null;
  if v_account is null
     or exists (select 1 from public.customer_merges cm
                 where cm.merged_account_id = v_account and cm.undone_at is null) then
    return false;
  end if;
  v_ids := app.retention_customers(v_account);
  return app.lead_kept_reason(p_lead) is null
     and app.customer_idle(v_account, p_cutoff)
     and not exists (select 1 from public.opportunities x
                      where x.account_id = any (v_ids)
                        and x.anonymised_at is null
                        and (x.account_id <> v_account or not app.lead_idle(x.id, p_cutoff)));
end
$$;
--> statement-breakpoint

-- 8. A join changes who is judged together as much as its undoing does: it can end a reason (a
--    company that knew the customer with no lead there gets one), so both clear every mark of both
--    customers' leads but the lead's own facts. Those still kept are marked again on the next run.
create or replace function app.retention_kept_lapse_merge() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.undone_at is not null or new.undone_at is null then
      return null;
    end if;
  end if;
  update public.opportunities o
     set retention_kept_at = null, retention_kept_reason = null
   where o.account_id in (new.kept_account_id, new.merged_account_id)
     and o.retention_kept_reason not in ('won', 'qualified');
  return null;
end
$$;
--> statement-breakpoint
drop trigger customer_merges_retention_kept_lapse on public.customer_merges;
--> statement-breakpoint
create trigger customer_merges_retention_kept_lapse
  after insert or update of undone_at on public.customer_merges
  for each row execute function app.retention_kept_lapse_merge();
--> statement-breakpoint

-- 9. The leads kept for a join alone are looked at again on the next run. No index holds the reason,
--    so this reads every lead once.
update public.opportunities
   set retention_kept_at = null, retention_kept_reason = null
 where retention_kept_reason = 'merge';
--> statement-breakpoint

-- 10. The papers of customers who go: those filed for them, with the last digits of the identity
--    numbers on them, every upload never filed, the papers sent by chat and never filed, and the
--    visit times offered and not chosen. What app.erase_privacy_projects() takes of a customer erased
--    whole with nothing kept, which only a person's request may open; a paper of a project stays with
--    it here as there, though a customer with a project has an order and is never reached. It answers
--    the files they were and the ids whose audit rows are blanked, and marks no file itself.
--    The rules stand twice, because a job may ask for no permission a person holds and so cannot
--    call that function: A CHANGE TO ONE MUST BE MADE IN THE OTHER, app.erase_privacy_projects()
--    and this one. The test "the same papers and files an erasure of the person takes" compares them.
create or replace function app.retention_papers(p_accounts uuid[], p_threads uuid[],
                                                out files uuid[], out audit text[])
  language plpgsql volatile set search_path = '' as $$
declare
  v_documents uuid[];
begin
  v_documents := array(select d.id from public.documents d
                        where d.account_id = any (p_accounts) and d.project_id is null);
  audit := array(
    select d::text from pg_catalog.unnest(v_documents) d
    union all select x.id::text from public.document_requests x where x.account_id = any (p_accounts)
    union all select x.id::text from public.document_intakes x
               where x.account_id = any (p_accounts) or x.thread_id = any (p_threads)
    union all select x.id::text from public.visit_offers x where x.thread_id = any (p_threads));
  files := array(
    select f.id from public.files f
     where f.purpose = 'customer_document' and f.account_id = any (p_accounts) and f.deleted_at is null
       and not exists (select 1 from public.documents d
                        where d.file_id = f.id and not (d.id = any (v_documents)))
       and not exists (select 1 from public.identity_documents i
                        where i.masked_file_id = f.id and not (i.document_id = any (v_documents)))
    union select d.file_id from public.documents d where d.id = any (v_documents)
    union select i.masked_file_id from public.identity_documents i where i.document_id = any (v_documents)
    union select u.id from public.document_intakes i
           cross join lateral (values (i.masked_file_id), (i.source_file_id)) u(id)
           where i.thread_id = any (p_threads) and i.state <> 'ready' and u.id is not null);
  delete from public.document_intakes i
   where (i.thread_id = any (p_threads) and i.state <> 'ready') or i.document_id = any (v_documents);
  delete from public.identity_documents i where i.document_id = any (v_documents);
  delete from public.documents d where d.id = any (v_documents);
  delete from public.visit_offers v where v.thread_id = any (p_threads) and v.chosen_at is null;
end
$$;
--> statement-breakpoint
revoke execute on function app.retention_papers(uuid[], uuid[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 11. No paper may land on a customer whose details were removed either: an upload for them
--     (`customer_document`) or a paper filed for them. The same guard as for a lead or a task, which
--     waits for a clean-up that holds the customer now and then reads what it left; the trigger may
--     name the constraint, and with it the sentence the person reads.
create or replace function app.refuse_anonymised_customer() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_anonymised timestamptz;
begin
  if new.account_id is null or app.in_lead_anonymise_scope(new.account_id::text) then
    return new;
  end if;
  select a.anonymised_at into v_anonymised
    from public.accounts a where a.id = new.account_id
     for key share;
  if v_anonymised is not null then
    raise exception 'the customer''s details were removed by the retention rule'
      using errcode = 'check_violation',
            constraint = coalesce(tg_argv[0], 'customer_anonymised');
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger files_refuse_anonymised before insert on public.files
  for each row when (new.purpose = 'customer_document' and new.account_id is not null)
  execute function app.refuse_anonymised_customer('customer_paper_anonymised');
--> statement-breakpoint
create trigger documents_refuse_anonymised before insert on public.documents
  for each row execute function app.refuse_anonymised_customer('customer_paper_anonymised');
--> statement-breakpoint

-- 12. The last four digits of the Aadhaar and bank account numbers the masking step found in a file
--     (`scan_result.lastFour`) leave its row with its bytes; the rest of what the checks found stays.
--     And once for the files whose bytes are gone already.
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
         set bytes_pending = false, scan_result = f.scan_result - 'lastFour',
             updated_by = app.user_id()
       where f.id = any (coalesce(p_files, '{}')) and f.entity_id = p_entity and f.bytes_pending
      returning f.id
    )
    select g.id from gone g order by g.id;
end
$$;
--> statement-breakpoint
-- The guard on a file's checks asks for the permission of the job that writes them.
select pg_catalog.set_config('app.permissions', 'files.process:entity', true);
--> statement-breakpoint
update public.files f
   set scan_result = f.scan_result - 'lastFour'
 where f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
--> statement-breakpoint
select pg_catalog.set_config('app.permissions', '', true);
--> statement-breakpoint

-- 13. Anonymises the customers of the named leads of one company of the request, one customer at a
--     time with every customer joined into it and all their leads in every company, and marks kept,
--     with the reason, the named leads in p_kept that are (so the window passes them by). For each:
--     the customers are held in id order, then their leads, their people with their numbers, the
--     chats that count as theirs (step 4) and their papers, skipping them all when a write holds any
--     one of them now (they wait for the next night); who is joined
--     is read again once they are held, and they wait when a join or an undoing ended in between;
--     every lead is checked again (`app.lead_is_stale()`); then, in one block that a failure takes
--     back whole, removed as an erasure removes it:
--     - the customers' names (left empty) and GSTINs; their people's names, email addresses and phone
--       numbers; their sites' address, village, PIN, map point and technical notes;
--     - the leads' campaign fields, their tasks' titles, the electricity consumer number and the
--       bill, what was typed into their sizings; the notes on the timeline and in the Agent Inbox;
--       the assistants' notes and what the Co-pilot wrote;
--     - the papers with the last digits of the identity numbers on them, the uploads never filed,
--       the number and the person's own words of the WhatsApp chats and, as
--       app.retention_takes_chat_files() says, the files the person sent there. A file's name goes at
--       once, its bytes and the last digits the checks kept at the hourly sweep (`bytes_pending`),
--       100 files of a company each hour; the digits of one whose bytes went before, a paper or a
--       photo of a chat, at once;
--     - the provider's id of a call on the leads or on their numbers;
--     - what the import rows that made them said, and every text and number in the audit rows about
--       them (owner, 13-10-2026).
--     Kept, as facts without the person: the leads (state, stage, pipeline, score), the customer's
--     type, the sites' tehsil, district and state code, the companies, calls, sizings' results, tags,
--     timeline rows other than notes, duplicate cards, notices (ids only), consents as the fact of
--     consent with their evidence file, and each audit row's action, actor, time, company and record
--     ids. The leads, the customers, their people and sites are archived; the leads and every
--     customer are marked anonymised, so the join can never be undone (app.unmerge_customers()).
--     What an erasure removed before is not written, marked, counted or audited again.
--     Customers whose anonymisation fails change nothing and are counted; the others go on. Every
--     call is one row of retention_runs (job leads-anonymise): the leads anonymised and, when a
--     customer failed, how many and the last failure's code and constraint, never a value.
--     Answers `{ leads: [{ id, entityId }], joined: [id], kept, failed, error }`: a customer several
--     companies know is anonymised by the call of whichever company finds it first, so a lead may
--     be of another company than the call's; `joined` are the customers joined into theirs whose
--     details went with them.
create or replace function app.anonymise_stale_leads(p_entity smallint, p_months integer,
                                                     p_leads uuid[], p_kept uuid[])
  returns jsonb
  language plpgsql volatile security definer set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_cutoff timestamptz;
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_account uuid;
  -- The customer and every one joined into it, and all their leads; v_leads are those not yet
  -- anonymised, which this call marks, counts and answers.
  v_ids uuid[];
  v_all_leads uuid[];
  v_leads uuid[];
  v_contacts uuid[];
  v_threads uuid[];
  v_paper_ids text[];
  v_chats uuid[];
  v_files uuid[];
  v_emptied uuid[];
  v_subjects uuid[];
  v_held bigint;
  v_audit record;
  v_done uuid[] := '{}';
  -- The joined customers whose details went, for a record of each.
  v_joined uuid[];
  v_joined_done uuid[] := '{}';
  v_kept integer := 0;
  v_failed integer := 0;
  v_state text;
  v_constraint text;
  v_error text;
begin
  if v_actor is null or not app.has_perm('crm.retention.run:entity') then
    raise exception 'crm.retention.run is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_months is null or p_months < 12 or p_months > 120 then
    raise exception 'the retention period must be between 12 and 120 months'
      using errcode = '22023';
  end if;
  v_cutoff := pg_catalog.now() - pg_catalog.make_interval(months => p_months);

  -- The leads found kept, each with its reason: the window passes them by until the customer stops
  -- being a dealer, or a join or its undoing changes who is judged together (step 8).
  update public.opportunities o
     set retention_kept_at = pg_catalog.now(), retention_kept_reason = k.reason
    from (select x.id, app.lead_kept_reason(x.id) as reason
            from public.opportunities x
           where x.entity_id = p_entity
             and x.id = any (coalesce(p_kept, '{}'::uuid[]))
             and x.retention_kept_at is null
             and x.anonymised_at is null
             and x.state <> 'won') k
   where o.id = k.id and k.reason is not null;
  get diagnostics v_kept = row_count;

  for v_account in
    select distinct o.account_id
      from public.opportunities o
     where o.entity_id = p_entity and o.id = any (coalesce(p_leads, '{}'::uuid[]))
     order by 1
  loop
    begin
      -- Hold the customers, then every lead of theirs in every company; a quote, an order, a lead, a
      -- join, an undoing or any other write being made for one of them holds a lock on it, and they
      -- all wait for the next night.
      v_ids := app.retention_customers(v_account);
      select pg_catalog.count(*) into v_held
        from (select a.id from public.accounts a
               where a.id = any (v_ids) order by a.id
                 for update skip locked) a;
      continue when v_held <> pg_catalog.cardinality(v_ids);
      -- A join or an undoing that ended before they were held changed who goes together.
      continue when app.retention_customers(v_account) is distinct from v_ids;
      select coalesce(pg_catalog.array_agg(l.id), '{}'), pg_catalog.count(*),
             coalesce(pg_catalog.array_agg(l.id) filter (where l.anonymised_at is null), '{}')
        into v_all_leads, v_held, v_leads
        from (select o.id, o.anonymised_at
                from public.opportunities o
               where o.account_id = any (v_ids)
               order by o.id
                 for update skip locked) l;
      continue when pg_catalog.cardinality(v_leads) = 0
        or v_held <> (select pg_catalog.count(*) from public.opportunities o
                       where o.account_id = any (v_ids));
      -- Hold their people; one may be on two of the customers.
      select coalesce(pg_catalog.array_agg(c.id), '{}'), pg_catalog.count(*)
        into v_contacts, v_held
        from (select c.id
                from public.contacts c
               where c.id in (select ac.contact_id from public.account_contacts ac
                               where ac.account_id = any (v_ids))
               order by c.id
                 for update skip locked) c;
      continue when v_held <> (select pg_catalog.count(distinct ac.contact_id)
                                 from public.account_contacts ac
                                where ac.account_id = any (v_ids));
      -- And their numbers: a call being recorded, or a number being changed, keeps them for tonight.
      select pg_catalog.count(*) into v_held
        from (select p.id from public.contact_phones p
               where p.contact_id = any (v_contacts) order by p.id
                 for update skip locked) p;
      continue when v_held <> (select pg_catalog.count(*) from public.contact_phones p
                                where p.contact_id = any (v_contacts));
      -- Hold the WhatsApp chats that count as theirs, in every company: a message arriving now
      -- keeps them for tonight. Only those tied to them are emptied below.
      v_chats := app.retention_chats(v_ids);
      select coalesce(pg_catalog.array_agg(t.id) filter (where t.account_id = any (v_ids)), '{}'),
             pg_catalog.count(*)
        into v_threads, v_held
        from (select x.id, x.account_id
                from public.whatsapp_threads x
               where x.id = any (v_chats)
               order by x.id
                 for update skip locked) t;
      continue when v_held <> pg_catalog.cardinality(v_chats)
        or app.retention_chats(v_ids) is distinct from v_chats;
      -- And their papers: one being taken off now holds its own row alone.
      select pg_catalog.count(*) into v_held
        from (select d.id from public.documents d
               where d.account_id = any (v_ids) order by d.id
                 for update skip locked) d;
      continue when v_held <> (select pg_catalog.count(*) from public.documents d
                                where d.account_id = any (v_ids));
      -- Every lead is checked again, with all it asks about its customers, now that all are held.
      continue when exists (select 1 from pg_catalog.unnest(v_leads) l(id)
                             where not app.lead_is_stale(l.id, v_cutoff));

      -- Their papers (step 10), and the files the person sent on WhatsApp.
      select p.files, p.audit into v_files, v_paper_ids
        from app.retention_papers(v_ids, v_threads) p;
      if app.retention_takes_chat_files() then
        v_files := v_files || array(select m.file_id from public.whatsapp_messages m
                                     where m.thread_id = any (v_threads) and m.direction = 'inbound'
                                       and m.file_id is not null);
      else
        v_files := array(select f from pg_catalog.unnest(v_files) f
                          where not exists (select 1 from public.whatsapp_messages m
                                             where m.thread_id = any (v_threads) and m.file_id = f));
      end if;
      -- A file's name can hold the person's, so it goes at once, for a paper deleted before too. The
      -- last digits the checks kept leave with the bytes (step 12), which are due from now and which
      -- the hourly sweep removes from the store; a file whose bytes went before, a paper somebody
      -- deleted or a photo of a chat the media job took, has none left to wait for. One list for both.
      v_emptied := v_files || array(select f.id from public.files f
                                     where f.purpose = 'customer_document'
                                       and f.account_id = any (v_ids) and f.deleted_at is not null);
      update public.files f
         set name = 'Erased file', updated_by = v_actor
       where f.id = any (v_emptied) and f.name <> 'Erased file';
      update public.files f
         set scan_result = f.scan_result - 'lastFour', updated_by = v_actor
       where f.id = any (v_emptied)
         and f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
      update public.files f
         set deleted_at = pg_catalog.now(), bytes_pending = true, updated_by = v_actor
       where f.id = any (v_files) and f.deleted_at is null;

      -- Name every subject for the append-only triggers' one exception.
      v_subjects := v_all_leads || v_ids || v_contacts || v_threads
        || array(select x.id from public.customer_sites x where x.account_id = any (v_ids))
        || array(select x.id from public.account_entities x where x.account_id = any (v_ids))
        || array(select x.id from public.tasks x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.provider_calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.sizings x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.consents x where x.contact_id = any (v_contacts))
        || array(select x.id from public.inbox_items x
                  where x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
        || array(select a::uuid from pg_catalog.unnest(v_paper_ids) a);
      insert into app.lead_anonymise_scope (tx, subject_id)
      select v_tx, s from pg_catalog.unnest(v_subjects) s;

      -- The customers' notes.
      delete from public.activities x where x.account_id = any (v_ids) and x.type = 'note';

      -- A2: the Caller Co-pilot's briefs and call summaries on the leads (the guard's one
      -- exception).
      delete from public.copilot_notes x where x.opportunity_id = any (v_all_leads);

      -- The agent's note and a follow-up's title on its proposals about the leads.
      update public.agent_actions x
         set input_json = x.input_json - array['note', 'title'],
             decided_input_json = x.decided_input_json - array['note', 'title']
       where x.input_json ->> 'opportunityId' = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))
         and (x.input_json ?| array['note', 'title']
              or coalesce(x.decided_input_json ?| array['note', 'title'], false));

      -- The notes of Agent Inbox items about the leads or the customers.
      update public.inbox_items x
         set note = null, updated_by = v_actor
       where (x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
         and x.note is not null;

      update public.tasks x
         set title = null, updated_by = v_actor
       where x.opportunity_id = any (v_all_leads) and x.title is not null;

      -- The electricity consumer number and the bill, and what was typed into the sizings.
      update public.lead_qualifications q
         set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
       where q.opportunity_id = any (v_all_leads)
         and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
      update public.sizings z
         set inputs_json = '{}'::jsonb
       where z.opportunity_id = any (v_all_leads) and z.inputs_json <> '{}'::jsonb;

      -- T3: the provider calls on the leads or naming one of their numbers keep no provider id, by
      -- which the provider could find the numbers, and no phone (the delete below clears it); the
      -- leads' recordings are due for removal at once (app.call_recordings_due() names the
      -- recordings of an anonymised lead).
      update public.provider_calls x
         set provider_call_sid = null
       where (x.opportunity_id = any (v_all_leads)
              or x.contact_phone_id = any (array(select p.id from public.contact_phones p
                                                  where p.contact_id = any (v_contacts))))
         and x.provider_call_sid is not null;

      delete from public.contact_phones x where x.contact_id = any (v_contacts);

      -- The customers' WhatsApp chats lose the number and wait for no one, and the customers' own
      -- words and button replies are cleared (the guard's one exception). What we wrote to them, the
      -- values we put in a template and a reply an assistant drafted stay, and may name the person:
      -- the clean-up does not reach them here. A message from the number later opens a new chat.
      update public.whatsapp_threads x
         set wa_id = null, needs_reply = false, updated_by = v_actor
       where x.id = any (v_threads) and (x.wa_id is not null or x.needs_reply);
      update public.whatsapp_messages x
         set body_masked = null, button_payload = null
       where x.thread_id = any (v_threads) and x.direction = 'inbound'
         and (x.body_masked is not null or x.button_payload is not null);

      update public.contacts x
         set name = '', email = null,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_contacts)
         and (x.name <> '' or x.email is not null or x.archived_at is null);

      update public.customer_sites x
         set address = null, village = null, pin = null, lat = null, lng = null,
             technical_json = '{}'::jsonb,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.account_id = any (v_ids)
         and (pg_catalog.num_nonnulls(x.address, x.village, x.pin, x.lat, x.lng) > 0
              or x.technical_json <> '{}'::jsonb or x.archived_at is null);

      v_joined := array(select x.id from public.accounts x
                         where x.id = any (v_ids) and x.id <> v_account and x.anonymised_at is null
                         order by x.id);
      update public.accounts x
         set name = '', gstin = null, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_ids) and x.anonymised_at is null;

      update public.opportunities x
         set campaign_json = '{}'::jsonb, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_leads);

      -- The import rows that made the leads or the customers (on `import_rows_created_idx`), then
      -- the later rows of the same files skipped as repeats of them (on
      -- `import_rows_skipped_repeat_idx`): what the file said is removed; the row's state, what it
      -- made and why it was refused stay, so the job's reconciliation still adds up.
      with made as (
        select r.job_id, r.row_no from public.import_rows r
         where (r.created_type = 'opportunity' and r.created_id = any (v_all_leads))
            or (r.created_type in ('account', 'account_link') and r.created_id = any (v_ids))
      ), cleared as (
        update public.import_rows r
           set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
               updated_by = v_actor
          from made
         where r.job_id = made.job_id and r.row_no = made.row_no
           and (r.raw_json <> '{}'::jsonb or r.normalised_json is not null or r.dedupe_json is not null)
      )
      update public.import_rows s
         set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
             updated_by = v_actor
        from made
       where s.job_id = made.job_id
         and s.state = 'skipped'
         and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

      -- The audit rows about any of the subjects: by their record, or by the customer or lead
      -- their input names (a note, a task, a lead made or refused for the known customer, an
      -- agent's run about a lead), each found on its own index; and those about the papers. One an
      -- erasure blanked before is left as it is.
      -- Row by row, by its key: joined as sets, the planner reads the whole of audit_logs for a few.
      -- What each becomes is worked out once.
      for v_audit in
        select b.*
          from (
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                 'contact', 'site', 'account_entity', 'task',
                                                 'call', 'sizing', 'consent', 'inbox_item'])
               and x.aggregate_id = any (array(select s::text from pg_catalog.unnest(v_subjects) s))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                 'document', 'document_request', 'document_intake',
                                                 'visit_offer', 'subsidy_application',
                                                 'subsidy_gate', 'discom_pack'])
               and x.aggregate_id = any (v_paper_ids)
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'accountId'
               and x.input_json ->> 'accountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'opportunityId'
               and x.input_json ->> 'opportunityId'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'existingAccountId'
               and x.input_json ->> 'existingAccountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'proposal'
               and x.input_json #>> '{proposal,input,opportunityId}'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))) found
         cross join lateral (
            select l.id, l.created_at, l.input_json, l.before_json, l.after_json,
                   app.audit_blank(l.input_json) as input_blank,
                   app.audit_blank(l.before_json) as before_blank,
                   app.audit_blank(l.after_json) as after_blank
              from public.audit_logs l
             where l.id = found.id and l.created_at = found.created_at
            offset 0) b
         where b.input_json is distinct from b.input_blank
            or b.before_json is distinct from b.before_blank
            or b.after_json is distinct from b.after_blank
      loop
        update public.audit_logs l
           set input_json = v_audit.input_blank, before_json = v_audit.before_blank,
               after_json = v_audit.after_blank
         where l.id = v_audit.id and l.created_at = v_audit.created_at;
      end loop;

      delete from app.lead_anonymise_scope s where s.tx = v_tx;
      v_done := v_done || v_leads;
      v_joined_done := v_joined_done || v_joined;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      v_error := 'failed with code ' || v_state
                   || case when coalesce(v_constraint, '') = '' then ''
                           else ' on ' || v_constraint end;
    end;
  end loop;

  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error)
  values (v_run, 'leads-anonymise', v_started, pg_catalog.clock_timestamp(),
          pg_catalog.cardinality(v_done),
          case when v_failed = 0 then null
               else v_error || ' for ' || v_failed::text
                    || case when v_failed = 1 then ' customer' else ' customers' end end);
  return pg_catalog.jsonb_build_object(
    'leads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', o.id, 'entityId', o.entity_id) order by o.id)
                         from public.opportunities o where o.id = any (v_done)), '[]'::jsonb),
    'joined', pg_catalog.to_jsonb(v_joined_done),
    'kept', v_kept,
    'failed', v_failed,
    'error', case when v_failed = 0 then null else v_error end);
end
$$;
--> statement-breakpoint

-- 14. Who rang. A call names the number it came from when one person has it; when several have, or a
--     customer of another company of the group, none of them is known to be the caller, so each may
--     be, and the day of their number's row moves: the clean-up reads it as contact (step 4). It
--     says nothing more of anyone, to anybody: no screen shows the day of a number's row, and the
--     call itself never tells which other customers have the number.
create or replace function app.number_rang(p_e164 text, p_named uuid) returns void
  language sql volatile set search_path = '' as $$
  update public.contact_phones p
     set updated_at = pg_catalog.now(), updated_by = app.user_id()
    from (select x.id from public.contact_phones x
           where x.e164 = p_e164 and x.id is distinct from p_named
           order by x.id
             for no key update) h
   where p.id = h.id
$$;
--> statement-breakpoint
revoke execute on function app.number_rang(text, uuid) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 15. calls.inbound_call.record on the IVR line: the call as ringing, with the person it rings (one
--     of the company's people), the number of the one person of the company who has it, never the
--     number itself, and no lead, so no person's policy reads the call. Somebody of the company put
--     away counts as having it. Keyed on the provider's id: a repeat answers 'repeat' and writes
--     nothing. The number is an argument it lacked, so the old one goes.
drop function app.record_inbound_call(smallint, uuid, text, uuid, timestamptz);
--> statement-breakpoint
create function app.record_inbound_call(p_entity smallint, p_call uuid, p_sid text, p_caller uuid,
                                        p_started_at timestamptz, p_from text)
  returns table (outcome text, provider_call_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_phones uuid[];
  v_phone uuid;
begin
  perform app.require_calls_process(p_entity);
  if p_sid is null or p_started_at is null or p_from is null then
    raise exception 'an inbound call has the provider''s id, its start and the number that rang'
      using errcode = 'check_violation';
  end if;
  if p_caller is not null
     and not exists (select 1 from public.user_entity_roles uer
                      where uer.user_id = p_caller and uer.entity_id = p_entity) then
    raise exception 'the person rung works in the company' using errcode = 'check_violation';
  end if;
  -- Held first, in id order: a clean-up that has these people ends before they are looked up.
  perform 1 from public.contact_phones p where p.e164 = p_from order by p.id for no key update;
  v_phones := array(select distinct p.id
                      from public.contact_phones p
                      join public.account_contacts ac on ac.contact_id = p.contact_id
                      join public.account_entities ae on ae.account_id = ac.account_id
                                                     and ae.entity_id = p_entity
                     where p.e164 = p_from);
  v_phone := case when pg_catalog.cardinality(v_phones) = 1 then v_phones[1] end;
  insert into public.provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id,
                                     direction, series, purpose, provider_call_sid, status,
                                     started_at)
    values (p_call, p_entity, null, v_phone, p_caller, 'inbound', 'ivr', null, p_sid, 'ringing',
            p_started_at)
    on conflict (provider_call_sid) do nothing
    returning id into v_id;
  if v_id is null then
    return query select 'repeat'::text, pc.id from public.provider_calls pc
                  where pc.provider_call_sid = p_sid;
    return;
  end if;
  perform app.number_rang(p_from, v_phone);
  return query select 'recorded'::text, v_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.record_inbound_call(smallint, uuid, text, uuid, timestamptz, text) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_inbound_call(smallint, uuid, text, uuid, timestamptz, text) to app_user;
--> statement-breakpoint

-- 16. The same for a missed call: it is on the one lead it made or joined, and names that customer's
--     number; whoever else has the number may have rung as well. Nothing else in it changes.
create or replace function app.record_missed_call(p_entity smallint, p_call uuid, p_sid text,
                                                  p_opportunity uuid, p_contact_phone uuid,
                                                  p_started_at timestamptz, p_due timestamptz)
  returns table (outcome text, provider_call_id uuid, owner_id uuid, task_id uuid,
                 due_at timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_account uuid;
  v_owner uuid;
  v_id uuid;
  v_team uuid;
  v_task uuid;
  v_actor uuid := app.user_id();
  v_minute integer;
begin
  perform app.require_calls_process(p_entity);
  if p_sid is null or p_started_at is null or p_due is null then
    raise exception 'a missed call has the provider''s id, its start and the callback''s time'
      using errcode = 'check_violation';
  end if;
  v_minute := (extract(hour from p_due at time zone 'Asia/Kolkata') * 60
               + extract(minute from p_due at time zone 'Asia/Kolkata'))::integer;
  if v_minute < 9 * 60 or v_minute >= 21 * 60 then
    raise exception 'a callback falls in calling hours' using errcode = 'check_violation';
  end if;
  select o.account_id, o.owner_id into v_account, v_owner
    from public.opportunities o
   where o.id = p_opportunity and o.entity_id = p_entity;
  if not found then
    raise exception 'the lead is not of the company' using errcode = 'check_violation';
  end if;
  if p_contact_phone is not null
     and not exists (select 1 from public.contact_phones cp
                       join public.account_contacts ac on ac.contact_id = cp.contact_id
                      where cp.id = p_contact_phone and ac.account_id = v_account) then
    raise exception 'the phone is the lead''s customer''s' using errcode = 'check_violation';
  end if;
  insert into public.provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id,
                                     direction, series, purpose, provider_call_sid, status,
                                     started_at, ended_at)
    values (p_call, p_entity, p_opportunity, p_contact_phone, null, 'inbound', 'missed_call', null,
            p_sid, 'no_answer', p_started_at, p_started_at)
    on conflict (provider_call_sid) do nothing
    returning id into v_id;
  if v_id is null then
    return query select 'repeat'::text, pc.id, null::uuid, null::uuid, null::timestamptz
                   from public.provider_calls pc where pc.provider_call_sid = p_sid;
    return;
  end if;
  perform app.number_rang((select cp.e164 from public.contact_phones cp where cp.id = p_contact_phone),
                          p_contact_phone);

  if v_owner is not null then
    -- The owner's team in the company, as a task names it.
    perform pg_catalog.pg_advisory_xact_lock_shared(
      pg_catalog.hashtextextended('team-of:' || p_entity::text || ':' || v_owner::text, 0));
    select uer.team_id into v_team
      from public.user_entity_roles uer
      join public.role_permissions rp on rp.role_id = uer.role_id
                                     and rp.permission_key = 'crm.lead.write'
      join public.users u on u.id = uer.user_id and u.status = 'active'
     where uer.user_id = v_owner and uer.entity_id = p_entity
     order by uer.id
     limit 1;
    if found and not exists (select 1 from public.tasks t
                              where t.opportunity_id = p_opportunity and t.entity_id = p_entity
                                and t.assignee_id = v_owner and t.kind = 'callback'
                                and t.state = 'open' and t.due_at <= p_due) then
      v_task := app.new_uuid7();
      insert into public.tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id,
                                kind, title, due_at, created_by)
        values (v_task, p_entity, p_opportunity, v_account, v_owner, v_team, 'callback', null,
                p_due, v_actor);
      insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                     actor_principal_id, payload_json)
        values (app.new_uuid7(), p_entity, p_opportunity, v_account, 'task_created', v_actor,
                pg_catalog.jsonb_build_object('taskId', v_task, 'kind', 'callback', 'dueAt', p_due,
                                              'assigneeId', v_owner));
    end if;
  end if;
  return query select 'recorded'::text, v_id, v_owner, v_task,
                      case when v_task is null then null::timestamptz else p_due end;
end
$$;
--> statement-breakpoint

-- 17. An erasure takes the provider's id of a call to the menu that names a number of the erased
--     people, as it does of a call on a lead: the provider could find the number by it. A call names
--     a number only since step 15. One on a number somebody else still has stays, as those do, and
--     the number's own row takes the name off it. Nothing else in it changes. Such a call has no
--     recording, no transcript and no written result: those come by a dial of ours.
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

  -- A call to the menu has no lead, so the erasure's own list of their calls passes it by. The
  -- numbers are held first: a call being recorded on one now is seen here, or waits and names nobody.
  perform 1 from public.contact_phones p where p.contact_id = any (p_contacts) order by p.id for update;
  update public.provider_calls x
     set provider_call_sid = null
   where x.contact_phone_id = any (array(select p.id from public.contact_phones p
                                          where p.contact_id = any (p_contacts)))
     and x.opportunity_id is null and x.provider_call_sid is not null
     and app.privacy_number_of(x.contact_phone_id, null, p_contacts);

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
