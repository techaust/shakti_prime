-- An erasure takes what was the asker's own on a customer others share too
-- (docs/runs/phase7/fu-erase-own.md, docs/07-security.md §5, docs/05-database.md §4.1).
--
-- 1. The records of an erasure request that were asked about, or wait for an order: read with the
--    request, written by no one but the functions below.
alter table public.privacy_request_items enable row level security;
--> statement-breakpoint
alter table public.privacy_request_items force row level security;
--> statement-breakpoint
revoke all on public.privacy_request_items from app_user, app_reader, readonly_reporter;
--> statement-breakpoint
grant select on public.privacy_request_items to app_user, app_reader;
--> statement-breakpoint
create policy privacy_request_items_read on public.privacy_request_items for select
  to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[])
         and (select app.has_perm('privacy.read:entity')));
--> statement-breakpoint
create trigger set_updated_at before update on public.privacy_request_items
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. Whose a record is, on a customer several people share.

-- The people a customer had when something was recorded on it: those of its own, and those of each
-- customer joined into it by then (all of them when p_at is null). A person may be on it without a
-- date (someone typed them in later), so everyone of its own counts, whenever they came.
create or replace function app.privacy_people_on(p_account uuid, p_at timestamptz default null)
  returns uuid[]
  language sql stable set search_path = '' as $$
  with into_it as (
    select cm.merged_account_id, cm.created_at, cm.moved_json from public.customer_merges cm
     where cm.kept_account_id = p_account and cm.undone_at is null),
  moved as (
    select (x.value ->> 'id')::uuid as contact_id, m.created_at
      from into_it m cross join lateral pg_catalog.jsonb_array_elements(m.moved_json -> 'contacts') x),
  here as (
    select ac.contact_id from public.account_contacts ac where ac.account_id = p_account
    union
    select (x.value ->> 'id')::uuid
      from public.customer_merges cm
      cross join lateral pg_catalog.jsonb_array_elements(cm.moved_json -> 'contacts') x
     where cm.merged_account_id = p_account and cm.undone_at is null)
  select coalesce(pg_catalog.array_agg(distinct p.contact_id), '{}'::uuid[]) from (
    select h.contact_id from here h
     where not exists (select 1 from moved v where v.contact_id = h.contact_id)
    union
    select v.contact_id from moved v where p_at is null or v.created_at <= p_at
    union
    select ac.contact_id from into_it m
      join public.account_contacts ac on ac.account_id = m.merged_account_id
     where p_at is null or m.created_at <= p_at) p
$$;
--> statement-breakpoint
revoke execute on function app.privacy_people_on(uuid, timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- What a set of people says of a record: 'asker' when everyone among them still known is the
-- asker, 'other' when none is (a person erased before is nobody's any more), and nothing when it
-- is both, or when no one is known. The asker counts as known after their own erasure, for what is
-- looked at again when an order they waited for has closed.
create or replace function app.privacy_whose(p_found uuid[], p_people uuid[]) returns text
  language sql stable set search_path = '' as $$
  select case
           when pg_catalog.cardinality(coalesce(p_found, '{}'::uuid[])) = 0 then null
           when not (l.people && p_people) then 'other'
           when l.people <@ p_people then 'asker'
         end
    from (select coalesce(pg_catalog.array_agg(c.id), '{}'::uuid[]) as people
            from public.contacts c
           where c.id = any (p_found) and (c.name <> '' or c.id = any (p_people))) l
$$;
--> statement-breakpoint
revoke execute on function app.privacy_whose(uuid[], uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The same of a telephone number's people, where several known people settle it: nothing else says
-- who wrote or rang on a family's one number, the enquiry least of all (every chat is put on the
-- customer's newest one), so it is 'unclear' and no later proof is looked at.
create or replace function app.privacy_whose_number(p_found uuid[], p_people uuid[]) returns text
  language sql stable set search_path = '' as $$
  select coalesce(app.privacy_whose(p_found, p_people),
                  case when pg_catalog.cardinality(p_found) > 0 then 'unclear' end)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_whose_number(uuid[], uuid[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Words in small letters, each between bars: what app.person_name_key() leaves out parts them. The
-- escapes of a json text's line breaks part them too.
create or replace function app.privacy_words_apart(p_words text) returns text
  language sql immutable set search_path = '' as $$
  select '|' || pg_catalog.regexp_replace(
           pg_catalog.lower(pg_catalog.regexp_replace(p_words, '\\[nrtbf]', ' ', 'g')),
           '[\x01-\x2f\x3a-\x60\x7b-\x7f\u00a0\u2000-\u206f\u3000\ufeff]+', '|', 'g') || '|'
$$;
--> statement-breakpoint
revoke execute on function app.privacy_words_apart(text) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The whole word or words that write a name of app.person_name_key(), however its parts are put
-- together or apart ("Ram Kumar", "Ramkumar"), with the "ji" of respect; never a name inside a
-- longer word ("Ali" in "Vaishali", "Ravi" in "Yatra visit").
create or replace function app.privacy_name_pattern(p_key text) returns text
  language sql immutable set search_path = '' as $$
  select '\|' || pg_catalog.regexp_replace(p_key, '(.)(?=.)', '\1\\|?', 'g') || '(ji)?(?=\|)'
$$;
--> statement-breakpoint
revoke execute on function app.privacy_name_pattern(text) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whether words name someone: one of these names (as app.person_name_key() writes them) as whole
-- words, or the last ten digits of one of these numbers. A longer name of someone else that holds
-- one of them is taken out first, so "Ram Kumar" is not read as "Ram".
create or replace function app.privacy_words_name(p_words text, p_names text[], p_numbers text[],
                                                  p_not text[] default '{}')
  returns boolean
  language plpgsql immutable set search_path = '' as $$
declare
  v_words text;
  v_other text;
begin
  if p_words is null or p_words = '' then
    return false;
  end if;
  if exists (select 1 from pg_catalog.unnest(p_numbers) n
              where pg_catalog.length(n) >= 10
                and pg_catalog.regexp_replace(p_words, '\D', '', 'g')
                    like '%' || pg_catalog.right(n, 10) || '%') then
    return true;
  end if;
  v_words := app.privacy_words_apart(p_words);
  foreach v_other in array coalesce(p_not, '{}'::text[]) loop
    if exists (select 1 from pg_catalog.unnest(p_names) n
                where n <> '' and pg_catalog.strpos(v_other, n) > 0 and v_other <> n) then
      v_words := pg_catalog.regexp_replace(v_words, app.privacy_name_pattern(v_other), '|', 'g');
    end if;
  end loop;
  return exists (select 1 from pg_catalog.unnest(p_names) n
                  where n <> '' and v_words ~ app.privacy_name_pattern(n));
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_words_name(text, text[], text[], text[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The names and numbers that tell the asker from the other people of these customers: a name both
-- bear and a number both have tell nothing. The parts of a name, of four letters or more and borne
-- by one side alone, are what staff write most: they raise a question, and never settle one.
create or replace function app.privacy_telling(p_accounts uuid[], p_people uuid[],
                                               out asker_names text[], out asker_numbers text[],
                                               out other_names text[], out other_numbers text[],
                                               out asker_parts text[], out other_parts text[])
  language sql stable set search_path = '' as $$
  with others as (
    select distinct c.id, c.name from public.account_contacts ac
      join public.contacts c on c.id = ac.contact_id
     where ac.account_id = any (p_accounts) and not (c.id = any (p_people)) and c.name <> ''),
  a_names as (select distinct app.person_name_key(c.name) as k from public.contacts c
               where c.id = any (p_people) and c.name <> ''),
  o_names as (select distinct app.person_name_key(o.name) as k from others o),
  a_parts as (select distinct k from public.contacts c,
                     pg_catalog.string_to_table(app.privacy_words_apart(c.name), '|') k
               where c.id = any (p_people) and k <> ''),
  o_parts as (select distinct k from others o,
                     pg_catalog.string_to_table(app.privacy_words_apart(o.name), '|') k where k <> ''),
  a_numbers as (select distinct p.e164 as n from public.contact_phones p
                 where p.contact_id = any (p_people)),
  o_numbers as (select distinct p.e164 as n from public.contact_phones p
                  join others o on o.id = p.contact_id)
  select
    array(select k from a_names where pg_catalog.length(k) >= 3 and k not in (select k from o_names)),
    array(select n from a_numbers a
           where not exists (select 1 from public.contact_phones x join public.contacts c on c.id = x.contact_id
                              where x.e164 = a.n and not (x.contact_id = any (p_people)) and c.name <> '')),
    array(select k from o_names where pg_catalog.length(k) >= 3 and k not in (select k from a_names)),
    array(select n from o_numbers where n not in (select n from a_numbers)),
    array(select k from a_parts where pg_catalog.length(k) >= 4 and k not in (select k from o_parts)),
    array(select k from o_parts where pg_catalog.length(k) >= 4 and k not in (select k from a_parts))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_telling(uuid[], uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- What the people of a customer say of a record made on it at a time. What was written there after
-- the asker was erased may be about them as well, though they are off the customer by then.
create or replace function app.privacy_whose_then(p_account uuid, p_at timestamptz, p_people uuid[],
                                                  p_since timestamptz) returns text
  language sql stable set search_path = '' as $$
  select app.privacy_whose(app.privacy_people_on(p_account, p_at)
                             || case when p_at > p_since then p_people else '{}'::uuid[] end, p_people)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_whose_then(uuid, timestamptz, uuid[], timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- One list of ids of what an erasure wrote down for looking again; none when there is nothing.
create or replace function app.privacy_ids(p_before jsonb, p_list text) returns uuid[]
  language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(x::uuid), '{}'::uuid[])
    from pg_catalog.jsonb_array_elements_text(coalesce(p_before -> p_list, '[]'::jsonb)) x
$$;
--> statement-breakpoint
revoke execute on function app.privacy_ids(jsonb, text) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Every record of these customers that may hold something of one person, with whose it is by the
-- data (PRIVACY_SHARED, packages/contracts/src/privacy/shared.ts):
--   asker    shown to be theirs: by their number, by the customer that was theirs alone before a
--            join, by the step that saved it with them, or by an enquiry that is theirs;
--   other    shown to be another person's, or an erased person's;
--   held     a site other work of the customer stands at, whoever's address it is;
--   unclear  nothing shows whose, or its words name the person it is not.
-- names_asker: the asker's name, a part of it or their number stands in its words; a sign, never
-- the proof.
-- p_before: of a person erased already, what app.erase_privacy_subject() wrote down for looking
-- again (erasure_json.reach). They are off these customers and their name and number are gone, so
-- what was theirs then is told by its id, and they count among the people of what was written since.
create or replace function app.privacy_shared_records(p_accounts uuid[], p_people uuid[],
                                                      p_before jsonb default null)
  returns table (kind text, record_id uuid, entity_id smallint, account_id uuid, at timestamptz,
                 whose text, names_asker boolean)
  language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  t record;
  v_since timestamptz := (p_before ->> 'at')::timestamptz;
  v_theirs uuid[] := app.privacy_ids(p_before, 'theirs');
  v_kept uuid[] := app.privacy_ids(p_before, 'kept');
begin
  if pg_catalog.cardinality(p_accounts) = 0 or pg_catalog.cardinality(p_people) = 0 then
    return;
  end if;
  select * into t from app.privacy_telling(p_accounts, p_people);
  return query
  with
  -- A chat goes by its number: everyone still known who has it, on whichever customer.
  chat as materialized (
    select th.id, th.entity_id, th.account_id, th.opportunity_id, th.created_at, th.wa_id,
           th.last_inbound_at,
           app.privacy_whose_number(array(
             select p.contact_id from public.contact_phones p
              where p.id = th.contact_phone_id or p.e164 = '+' || th.wa_id
                 or p.e164 = (select l.e164 from public.contact_phones l where l.id = th.contact_phone_id)),
             p_people) as by_phone
      from public.whatsapp_threads th where th.account_id = any (p_accounts)),
  -- So does a call. One kept as maybe another person's, when somebody with its number was erased,
  -- has no number since, and is still nobody's by its enquiry.
  call as materialized (
    select pc.id, pc.entity_id, o.account_id, pc.opportunity_id, pc.started_at,
           coalesce(app.privacy_whose_number(array(
             select p.contact_id from public.contact_phones p
              where p.e164 = (select l.e164 from public.contact_phones l where l.id = pc.contact_phone_id)),
             p_people),
             case when pc.contact_phone_id is null
                   and exists (select 1 from public.privacy_request_items i
                                where i.kind = 'call' and i.record_id = pc.id and i.choice = 'keep')
                  then 'unclear' end) as by_phone,
           app.privacy_call_holds(pc.id) as holds
      from public.provider_calls pc join public.opportunities o on o.id = pc.opportunity_id
     where o.account_id = any (p_accounts)),
  -- An enquiry: of the customer it was made for, then of the person saved in the same step. One a
  -- chat or a call of someone else is on since is no longer shown to be anyone's alone.
  lead_shown as materialized (
    select o.id, o.entity_id, o.account_id, o.created_at,
           case when o.id = any (v_theirs) then 'asker' when o.id = any (v_kept) then null else coalesce(
             app.privacy_whose_then(
               app.customer_of_record(o.account_id, 'leads', o.id), o.created_at, p_people, v_since),
             app.privacy_whose(array(
               select ac.contact_id from public.account_contacts ac
                where ac.account_id = any (p_accounts) and ac.created_at = o.created_at), p_people)) end as w
      from public.opportunities o where o.account_id = any (p_accounts)),
  lead as materialized (
    select l.id, l.entity_id, l.account_id, l.created_at,
           case when exists (
                  select 1 from chat x where x.opportunity_id = l.id
                     and x.by_phone = case l.w when 'asker' then 'other' when 'other' then 'asker' end
                  union all
                  select 1 from call x where x.opportunity_id = l.id
                     and x.by_phone = case l.w when 'asker' then 'other' when 'other' then 'asker' end)
                then null else l.w end as w
      from lead_shown l),
  thread as materialized (
    select c.*, coalesce(c.by_phone,
             app.privacy_whose_then(
               app.customer_of_record(c.account_id, 'whatsappThreads', c.id), c.created_at, p_people, v_since),
             (select l.w from lead l where l.id = c.opportunity_id)) as w
      from chat c),
  -- An order goes with its enquiry, else with the customer it was made for.
  so as materialized (
    select o.id, o.entity_id, o.account_id, o.site_id, o.state, o.created_at,
           coalesce(case when o.id = any (v_theirs) then 'asker' end,
             (select l.w from lead l where l.id = o.opportunity_id),
             app.privacy_whose_then(
               app.customer_of_record(o.account_id, 'allOrders', o.id), o.created_at, p_people, v_since)) as w
      from public.sales_orders o where o.account_id = any (p_accounts)),
  project as materialized (
    select pj.id, pj.entity_id, pj.account_id, pj.site_id, pj.created_at,
           coalesce(case when pj.id = any (v_theirs) then 'asker' end,
             (select s.w from so s where s.id = pj.sales_order_id),
             app.privacy_whose_then(
               app.customer_of_record(pj.account_id, 'projects', pj.id), pj.created_at, p_people, v_since)) as w
      from public.projects pj where pj.account_id = any (p_accounts)),
  claim as materialized (
    select w.id, w.entity_id, w.account_id, w.site_id, w.created_at, w.reported_fault,
           app.privacy_whose_then(
             app.customer_of_record(w.account_id, 'warrantyClaims', w.id), w.created_at, p_people, v_since) as w
      from public.warranty_claims w where w.account_id = any (p_accounts)),
  site as (
    select s.id, s.account_id, s.created_at, s.updated_at,
           pg_catalog.concat_ws(' ', s.address, s.village) as words,
           coalesce(
             app.privacy_whose_then(
               app.customer_of_record(s.account_id, 'sites', s.id), s.created_at, p_people, v_since),
             app.privacy_whose(array(
               select ac.contact_id from public.account_contacts ac
                where ac.account_id = any (p_accounts) and ac.created_at = s.created_at), p_people)) as w,
           -- Work other than the asker's stands at it.
           exists (select 1 from so x where x.site_id = s.id and x.state <> 'cancelled'
                                        and x.w is distinct from 'asker')
             or exists (select 1 from project x where x.site_id = s.id and x.w is distinct from 'asker')
             or exists (select 1 from claim x where x.site_id = s.id and x.w is distinct from 'asker') as held,
           exists (select 1 from public.opportunities x join lead l on l.id = x.id
                    where x.site_id = s.id and l.w = 'other') as others_lead,
           app.privacy_changed_since(p_before, 'site', s.id) as changed
      from public.customer_sites s
     where s.account_id = any (p_accounts)
       and (s.address is not null or s.village is not null or s.pin is not null
            or s.lat is not null or s.technical_json <> '{}'::jsonb)),
  found as (
    -- One erased before holds nothing to ask about, and is still nobody else's.
    select 'lead' as kind, l.id, l.entity_id, l.account_id, l.created_at as at, l.w, null::text as words
      from lead l
      join public.opportunities o on o.id = l.id where o.anonymised_at is null or l.w = 'other'
    union all
    select 'site', s.id, null, s.account_id, case when s.changed then s.updated_at else s.created_at end,
           -- Written over since the erasure, it may name the person by now, whoever's it was.
           case when s.changed then null
                when s.w = 'other' then 'other' when s.held then 'held'
                when s.w = 'asker' and s.others_lead then null else s.w end, s.words
      from site s
    union all
    select 'note', a.id, a.entity_id, a.account_id, a.created_at,
           coalesce(app.privacy_whose_then(
                      app.customer_of_record(a.account_id, 'activities', a.id), a.created_at, p_people, v_since),
                    (select l.w from lead l where l.id = a.opportunity_id)), a.body
      from public.activities a where a.account_id = any (p_accounts) and a.type = 'note'
    union all
    select 'task', k.id, k.entity_id, k.account_id, k.created_at,
           coalesce(app.privacy_whose_then(
                      app.customer_of_record(k.account_id, 'tasks', k.id), k.created_at, p_people, v_since),
                    (select l.w from lead l where l.id = k.opportunity_id)), k.title
      from public.tasks k where k.account_id = any (p_accounts) and k.title is not null
    union all
    -- A paper of a project stays with the project, for the reason the answer gives.
    select 'document', d.id, d.entity_id, d.account_id, d.filed_at,
           coalesce((select x.w from public.document_intakes i join thread x on x.id = i.thread_id
                      where i.document_id = d.id limit 1),
                    app.privacy_whose_then(
                      app.customer_of_record(d.account_id, 'documents', d.id), d.filed_at, p_people, v_since)),
           f.name
      from public.documents d join public.files f on f.id = d.file_id
     where d.account_id = any (p_accounts) and d.project_id is null
    union all
    -- An upload no paper was filed from; one sent on WhatsApp goes with its chat.
    select 'upload', f.id, f.entity_id, f.account_id, f.created_at,
           app.privacy_whose_then(
             app.customer_of_record(f.account_id, 'files', f.id), f.created_at, p_people, v_since), f.name
      from public.files f
     where f.account_id = any (p_accounts) and f.purpose = 'customer_document' and f.deleted_at is null
       and not exists (select 1 from public.documents d where d.file_id = f.id)
       and not exists (select 1 from public.identity_documents i where i.masked_file_id = f.id)
       and not exists (select 1 from public.document_intakes i
                        where f.id in (i.masked_file_id, i.source_file_id))
    union all
    -- By the later of its days: one sent before an erasure may be taken in after it.
    select 'chat', x.id, x.entity_id, x.account_id, greatest(x.last_inbound_at, x.created_at), x.w, null
      from thread x where x.wa_id is not null
    union all
    select 'call', c.id, c.entity_id, c.account_id, c.started_at,
           -- One that holds only its time and outcome leaves nothing to ask about.
           coalesce(case when c.by_phone = 'unclear' and not c.holds then 'other' else c.by_phone end,
                    (select l.w from lead l where l.id = c.opportunity_id),
                    case when not c.holds then 'other' end), null
      from call c
    union all
    select 'enquiry_note', i.id, i.entity_id, coalesce(l.account_id, i.subject_id), i.created_at,
           coalesce(l.w, app.privacy_whose_then(
             app.customer_of_record(i.subject_id, 'inboxItems', i.id), i.created_at, p_people, v_since)), i.note
      from public.inbox_items i left join lead l on l.id = i.subject_id
     where i.note is not null
       and (l.id is not null or (i.subject_type = 'account' and i.subject_id = any (p_accounts)))
    union all
    select 'order', s.id, s.entity_id, s.account_id, s.created_at, s.w, null from so s
    union all
    select 'project', pj.id, pj.entity_id, pj.account_id, pj.created_at, pj.w, null from project pj
    union all
    -- Kept by the law whoever's it is; its words say whether to tell the asker of it.
    select 'warranty_claim', w.id, w.entity_id, w.account_id, w.created_at, w.w, w.reported_fault from claim w
    union all
    select 'loan', n.id, n.entity_id, n.account_id, n.created_at,
           coalesce((select s.w from so s where s.id = n.sales_order_id),
             app.privacy_whose_then(
               app.customer_of_record(n.account_id, 'loans', n.id), n.created_at, p_people, v_since)), null
      from public.customer_loans n where n.account_id = any (p_accounts)
    union all
    select 'serial', n.id, n.entity_id, n.account_id, n.created_at,
           app.privacy_whose_then(
             app.customer_of_record(n.account_id, 'serials', n.id), n.created_at, p_people, v_since), null
      from public.serials n where n.account_id = any (p_accounts)),
  -- What its own words say against it.
  read as (
    select f.*, app.privacy_words_name(f.words, t.asker_names || t.asker_parts, t.asker_numbers,
                                       t.other_names) as asker_named,
           app.privacy_words_name(f.words, t.other_names || t.other_parts, t.other_numbers,
                                  t.asker_names) as other_named
      from found f)
  select r.kind, r.id, r.entity_id, r.account_id, r.at,
         case when r.w = 'asker' and r.other_named then 'unclear'
              when r.w = 'other' and r.asker_named then 'unclear'
              else coalesce(r.w, 'unclear') end,
         r.asker_named
    from read r
  union all
  -- The name and GSTIN of a customer that stays for its other people: asked about when the name
  -- holds the asker's or a part of it, when it has a GSTIN (one person's holds their PAN), or when
  -- it was theirs alone before another was joined into it; unless the law keeps it, or it was
  -- somebody else's before the asker's came by a join and says nothing of them. A joined one that
  -- was theirs alone is theirs (app.joined_customers_of_person()).
  -- Of a person erased already, it is asked about when it was given another name since.
  select 'customer', c.id, null::smallint, c.id, case when c.changed then c.updated_at else c.created_at end,
         'unclear', c.named
    from (select a.id, a.created_at, a.updated_at, a.gstin,
                 app.privacy_changed_since(p_before, 'customer', a.id) as changed,
                 app.privacy_words_name(a.name, t.asker_names || t.asker_parts, '{}', t.other_names) as named,
                 app.privacy_whose(app.privacy_people_on(a.id, '-infinity'), p_people) as w
            from public.accounts a
           where a.id = any (p_accounts) and a.name <> ''
             and not (a.id = any (app.joined_customers_of_person(p_accounts, p_people)))
             and not (a.id = any (app.tax_record_customers(p_accounts)))) c
   where (c.changed or c.named or c.w = 'asker' or (c.gstin is not null and c.w is distinct from 'other'))
     and exists (select 1 from public.account_contacts ac join public.contacts x on x.id = ac.contact_id
                  where ac.account_id = any (p_accounts) and x.name <> '' and not (x.id = any (p_people)));
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_shared_records(uuid[], uuid[], jsonb)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- The orders under way of these customers: not yet one the law keeps (app.tax_kept_orders()), and
-- not cancelled.
create or replace function app.privacy_open_orders(p_accounts uuid[]) returns uuid[]
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(so.id order by so.id), '{}'::uuid[])
    from public.sales_orders so
   where so.account_id = any (p_accounts) and so.state in ('draft', 'confirmed')
     and not (so.id = any (app.tax_kept_orders(p_accounts)))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_open_orders(uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- 3. The records nothing shows whose they are, for the person who handles the request to decide.

-- The kinds of app.privacy_shared_records() that are asked about (PRIVACY_ITEM_KINDS).
create or replace function app.privacy_asked_kinds() returns text[]
  language sql immutable set search_path = '' as $$
  select array['customer', 'lead', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call',
               'enquiry_note']
$$;
--> statement-breakpoint
revoke execute on function app.privacy_asked_kinds() from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whether a call left more than its time and outcome: a recording, a transcript or what the
-- Co-pilot wrote from it.
create or replace function app.privacy_call_holds(p_call uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.provider_calls pc
                   join public.files f on f.id in (pc.recording_file_id, pc.transcript_file_id)
                  where pc.id = p_call and f.deleted_at is null)
      or exists (select 1 from public.copilot_notes n where n.provider_call_id = p_call)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_call_holds(uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- What a record says of anyone, in one word: a choice stands for the record as it was read, and one
-- that says something else since is asked about again. What changes of itself is left out (a task's
-- day, who works an enquiry). A note or a paper is never written over.
create or replace function app.privacy_item_said(p_request uuid, p_kind text, p_id uuid) returns text
  language sql stable set search_path = '' as $$
  select pg_catalog.md5(pg_catalog.concat_ws('|', p_request, p_id, case p_kind
    when 'customer' then (select pg_catalog.jsonb_build_array(a.name, a.gstin) from public.accounts a where a.id = p_id)
    when 'lead' then (select pg_catalog.jsonb_build_array(o.campaign_json, o.site_id, q.discom_consumer_no, q.monthly_bill_rupees)
                        from public.opportunities o
                        left join public.lead_qualifications q on q.opportunity_id = o.id where o.id = p_id)
    when 'site' then (select pg_catalog.jsonb_build_array(x.address, x.village, x.pin, x.lat, x.lng, x.technical_json)
                        from public.customer_sites x where x.id = p_id)
    when 'task' then (select pg_catalog.jsonb_build_array(k.title) from public.tasks k where k.id = p_id)
    when 'enquiry_note' then (select pg_catalog.jsonb_build_array(i.note) from public.inbox_items i where i.id = p_id)
    when 'chat' then (select pg_catalog.jsonb_build_array(h.last_inbound_at) from public.whatsapp_threads h where h.id = p_id)
    when 'call' then (select pg_catalog.jsonb_build_array(pc.recording_file_id, pc.transcript_file_id,
                               (select pg_catalog.count(*) from public.copilot_notes n where n.provider_call_id = pc.id))
                        from public.provider_calls pc where pc.id = p_id)
  end))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_item_said(uuid, text, uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whether a customer's name or GSTIN, or a site, was written over since an erasure left it (p_before,
-- as app.erase_privacy_subject() wrote it down; it names none that go without being asked about).
create or replace function app.privacy_changed_since(p_before jsonb, p_kind text, p_id uuid) returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(p_before -> 'left' ->> p_id::text
                    <> app.privacy_item_said((p_before ->> 'request')::uuid, p_kind, p_id), false)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_changed_since(jsonb, text, uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whether an order that some of a request's records wait for is under way no more, so that what is
-- left can be erased, or is kept by the law.
create or replace function app.privacy_can_finish(p_request uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.privacy_request_items i
                   join public.sales_orders so on so.id = i.order_id
                  where i.request_id = p_request and i.done_at is null
                    and not (so.id = any (app.privacy_open_orders(array[so.account_id]))))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_can_finish(uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whom and which customers a request reaches: before its erasure as app.privacy_erasure_reach() has
-- it, and after one that waits for an order as the erasure wrote it down (p_before, what
-- app.privacy_shared_records() takes), since the person is off their customers by then. A customer
-- that was theirs alone is others' too once somebody was added to it.
create or replace function app.privacy_case_reach(p_entity smallint, p_request uuid,
                                                  out full_accounts uuid[], out person_accounts uuid[],
                                                  out own_accounts uuid[], out people uuid[], out before jsonb)
  language plpgsql stable set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_added uuid[];
begin
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  before := r.erasure_json -> 'reach';
  if before is null then
    select x.full_accounts, x.person_accounts, x.own_accounts, x.people
      into full_accounts, person_accounts, own_accounts, people
      from app.privacy_erasure_reach(p_entity, r.subject_kind, r.opportunity_id, r.contact_id) x;
    return;
  end if;
  full_accounts := app.privacy_ids(before, 'full');
  own_accounts := app.privacy_ids(before, 'own');
  people := app.privacy_ids(before, 'people');
  v_added := array(
    select a from pg_catalog.unnest(full_accounts) a
     where not (a = any (app.joined_customers(full_accounts)))
       and exists (select 1 from public.account_contacts ac join public.contacts c on c.id = ac.contact_id
                    where ac.account_id = any (a || app.joined_customers(array[a])) and c.name <> ''));
  v_added := v_added || app.joined_customers(v_added);
  full_accounts := array(select a from pg_catalog.unnest(full_accounts) a where not (a = any (v_added)));
  person_accounts := app.privacy_ids(before, 'shared') || v_added;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_case_reach(smallint, uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- What the case shows before an erasure, in every company, as the erasure itself goes: the kind,
-- the id, the company and the day only. What a record says is read under the viewer's own policies.
-- Once an order that was waited for has closed, it is told again, of what was written since.
--   whose 'unclear'  a record nothing shows whose it is: asked about, with the choice made about it
--                    as it now is (said, app.privacy_item_said());
--   whose 'asker'    a record that goes without being asked (what a law or an open order needs of
--                    it stays), each person the erasure takes, and each of their orders under way;
--   whose 'other'    the other people of their customers.
-- Two kinds no one who handles a request may be able to open, so what to go by is told of them, or
-- the request could never be done: a file never filed is its uploader's alone to see (uploaded_by),
-- and a customer joined into another may have no company left of its own (joined_into, the customer
-- it is part of now). order_id: the oldest order under way the record waits for, or the order
-- itself. version: the whole of it but the choices, in one word, the same on every row, so that the
-- erasure can tell whether it is still what the last question showed.
create or replace function app.privacy_erasure_items(p_entity smallint, p_request uuid)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text, uploaded_by uuid, joined_into uuid, whose text, order_id uuid,
                 order_no text, said text, version text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  v record;
  v_phones uuid[];
  v_open uuid[];
  v_since timestamptz;
  v_before uuid[];
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'erasure' or r.state <> 'in_progress' or r.subject_kind = 'employee'
     or (r.erased_at is not null and r.erasure_json -> 'reach' is null) then
    return;
  end if;
  select * into v from app.privacy_case_reach(p_entity, p_request);
  if v.before is null and r.subject_kind = 'lead' and app.privacy_several_people(v.full_accounts) then
    return;
  end if;
  v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v.people));
  v_open := app.privacy_open_orders(v.full_accounts || v.person_accounts);
  if v.before is not null then
    -- Nothing can be done yet while every order it waits for is still open.
    if not app.privacy_can_finish(p_request) then
      return;
    end if;
    v_since := (v.before ->> 'at')::timestamptz;
    v_before := app.privacy_ids(v.before, 'theirs') || app.privacy_ids(v.before, 'kept')
      || app.privacy_ids(v.before, 'near');
  end if;
  return query
    with shown as (
      -- On the customers others share, by whose each is.
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, s.whose
        from app.privacy_shared_records(v.person_accounts, v.people, v.before) s
       where s.whose in ('unclear', 'asker')
      union all
      -- On a customer that is theirs alone, everything.
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, 'asker'
        from app.privacy_shared_records(v.full_accounts, v.people, v.before) s
       where s.kind <> 'customer'
         and (s.kind <> 'lead' or exists (select 1 from public.opportunities o
                                           where o.id = s.record_id and o.anonymised_at is null))
      union all
      select 'customer', a.id, null, a.created_at, false, 'asker'
        from public.accounts a where a.id = any (v.full_accounts) and a.name <> ''
      union all
      -- On any other, by a number that is theirs alone.
      select 'chat', h.id, h.entity_id, greatest(h.last_inbound_at, h.created_at), false, 'asker'
        from public.whatsapp_threads h
       where h.contact_phone_id = any (v_phones) and h.wa_id is not null
         and not (coalesce(h.account_id = any (v.full_accounts || v.person_accounts), false))
         and app.privacy_number_of(h.contact_phone_id, h.wa_id, v.people)
      union all
      select 'call', pc.id, pc.entity_id, pc.started_at, false, 'asker'
        from public.provider_calls pc join public.opportunities o on o.id = pc.opportunity_id
       where pc.contact_phone_id = any (v_phones)
         and not (o.account_id = any (v.full_accounts || v.person_accounts))
         and app.privacy_number_of(pc.contact_phone_id, null, v.people)),
    listed as (
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, s.whose, n.id as order_id
        from shown s
        left join lateral (
          select so.id from public.sales_orders so
           where s.kind in ('customer', 'lead', 'order') and so.id = any (v_open)
             and case s.kind when 'order' then so.id = s.record_id
                             when 'lead' then so.opportunity_id = s.record_id
                             when 'customer' then s.record_id
                               in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                             else false end
           order by so.created_at, so.id limit 1) n on true
       where ((s.kind = any (app.privacy_asked_kinds())
               and (s.kind <> 'call' or app.privacy_call_holds(s.record_id)))
              or (s.kind = 'order' and s.whose = 'asker' and n.id is not null))
         and (v_since is null
              or (s.at > v_since and s.kind <> 'customer' and not (s.record_id = any (v_before)))
              or (s.kind in ('customer', 'site') and app.privacy_changed_since(v.before, s.kind, s.record_id)))
      union all
      select 'person', c.id, null, c.created_at, false,
             case when c.id = any (v.people) then 'asker' else 'other' end, null
        from public.contacts c
       where c.name <> ''
         and (c.id = any (v.people)
              or exists (select 1 from public.account_contacts ac
                          where ac.contact_id = c.id and ac.account_id = any (v.person_accounts)))),
    said as (
      select l.*, case when l.whose = 'unclear' then app.privacy_item_said(p_request, l.kind, l.record_id) end as said
        from listed l)
    select l.kind, l.record_id, l.entity_id, l.at, l.names_asker, i.choice,
           case l.kind when 'upload' then (select f.created_by from public.files f where f.id = l.record_id) end,
           case l.kind when 'customer' then
             (select a from pg_catalog.unnest(v.person_accounts) a
               where l.record_id = any (app.joined_customers(array[a]))
                 and not exists (select 1 from public.customer_merges cm
                                  where cm.merged_account_id = a and cm.undone_at is null)
               order by a limit 1) end,
           l.whose, l.order_id, so.so_no, l.said,
           pg_catalog.md5(pg_catalog.string_agg(
             pg_catalog.concat_ws(':', l.kind, l.record_id, l.whose, l.order_id, l.said), ' ')
             over (order by l.kind, l.record_id, l.whose
                   rows between unbounded preceding and unbounded following))
      from said l
      left join public.sales_orders so on so.id = l.order_id
      left join public.privacy_request_items i
        on l.whose = 'unclear' and i.request_id = p_request and i.kind = l.kind and i.record_id = l.record_id
       and i.said = l.said
     order by pg_catalog.array_position(app.privacy_asked_kinds(), l.kind), l.at, l.record_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_erasure_items(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_erasure_items(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- Records one choice about records of one kind, and answers each as app.privacy_erasure_items()
-- told it, with the choice it had before and how many of the request still have none. The caller
-- shows with it that they may open each, and takes the choice back when they may not.
create or replace function app.choose_privacy_items(p_entity smallint, p_request uuid, p_kind text,
                                                    p_records uuid[], p_choice text)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text, uploaded_by uuid, joined_into uuid, order_id uuid, order_no text,
                 others_left integer)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  v_told jsonb;
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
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
  if r.kind <> 'erasure' or r.state <> 'in_progress'
     or (r.erased_at is not null and r.erasure_json -> 'reach' is null) then
    raise exception 'privacy request % asks about nothing now', p_request
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  v_told := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::jsonb)
               from app.privacy_erasure_items(p_entity, p_request) x where x.whose = 'unclear');
  if pg_catalog.cardinality(p_records) = 0
     or not (p_records <@ array(select (x.value ->> 'record_id')::uuid
                                  from pg_catalog.jsonb_array_elements(v_told) x
                                 where x.value ->> 'kind' = p_kind)) then
    raise exception 'privacy request % does not ask about it', p_request
      using errcode = 'check_violation', constraint = 'privacy_item_not_asked';
  end if;
  -- One of a company the caller does not act for is chosen by someone who does.
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_told) x
              where x.value ->> 'kind' = p_kind and x.value ->> 'record_id' = any (p_records::text[])
                and not ((x.value ->> 'entity_id')::integer = any (app.entity_ids()))) then
    raise exception 'a record is of a company outside the request'
      using errcode = 'check_violation', constraint = 'privacy_item_elsewhere';
  end if;
  insert into public.privacy_request_items (id, entity_id, request_id, kind, record_id, choice, said, created_by)
  select pg_catalog.gen_random_uuid(), p_entity, p_request, x.kind, x.record_id, p_choice, x.said, app.user_id()
    from pg_catalog.jsonb_to_recordset(v_told) as x(kind text, record_id uuid, said text)
   where x.kind = p_kind and x.record_id = any (p_records)
  on conflict on constraint privacy_request_items_record_unique
  do update set choice = excluded.choice, said = excluded.said, updated_by = app.user_id();
  return query
    select x.kind, x.record_id, x.entity_id, x.at, x.names_asker, x.choice, x.uploaded_by, x.joined_into,
           x.order_id, x.order_no,
           (select pg_catalog.count(*)::integer
              from pg_catalog.jsonb_to_recordset(v_told) as y(kind text, record_id uuid, choice text)
             where y.choice is null and not (y.kind = p_kind and y.record_id = any (p_records)))
      from pg_catalog.jsonb_to_recordset(v_told) as x(
             kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean, choice text,
             uploaded_by uuid, joined_into uuid, order_id uuid, order_no text)
     where x.kind = p_kind and x.record_id = any (p_records);
end
$$;
--> statement-breakpoint
revoke execute on function app.choose_privacy_items(smallint, uuid, text, uuid[], text)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.choose_privacy_items(smallint, uuid, text, uuid[], text) to app_user;
--> statement-breakpoint

-- 4. The append-only tables' one exception, as it stood, told by the row itself too: on a customer
--    others share the scope never names the customer, whose other rows stay. A row named by its own
--    id is opened only while a person is erased, whom the scope then names; without one the audit
--    trail gives up, as before, no more than the personal fields of a refusal.
create or replace function app.erasing_a_person() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.lead_anonymise_scope s
                   join public.contacts c on c.id = s.subject_id
                  where s.tx = pg_catalog.pg_current_xact_id_if_assigned())
$$;
--> statement-breakpoint
revoke execute on function app.erasing_a_person() from public, readonly_reporter, app_user;
--> statement-breakpoint
create or replace function app.activities_append_only()
  returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(pg_catalog.current_setting('app.customer_merge', true), '') <> ''
     and pg_catalog.to_jsonb(new) - 'account_id' = pg_catalog.to_jsonb(old) - 'account_id' then
    return new;
  end if;
  if tg_op = 'DELETE'
     and old.type = 'note'
     and (app.in_lead_anonymise_scope(old.account_id::text)
          or (app.in_lead_anonymise_scope(old.id::text) and app.erasing_a_person())) then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint
create or replace function app.copilot_notes_append_only()
  returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and (app.in_lead_anonymise_scope(old.opportunity_id::text)
          or (app.in_lead_anonymise_scope(old.provider_call_id::text) and app.erasing_a_person())) then
    return old;
  end if;
  raise exception 'copilot_notes is append-only' using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint
create or replace function app.audit_logs_append_only()
  returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and (pg_catalog.to_jsonb(new) - array['input_json', 'before_json', 'after_json'])
         = (pg_catalog.to_jsonb(old) - array['input_json', 'before_json', 'after_json']) then
    if new.input_json is not distinct from app.audit_blank(old.input_json)
       and new.before_json is not distinct from app.audit_blank(old.before_json)
       and new.after_json is not distinct from app.audit_blank(old.after_json)
       and (app.in_lead_anonymise_scope(old.aggregate_id)
            or app.in_lead_anonymise_scope(old.input_json ->> 'accountId')
            or app.in_lead_anonymise_scope(old.input_json ->> 'opportunityId')
            or app.in_lead_anonymise_scope(old.input_json ->> 'existingAccountId')
            or app.in_lead_anonymise_scope(old.input_json #>> '{proposal,input,opportunityId}')
            or (app.in_lead_anonymise_scope(old.id::text) and app.erasing_a_person())) then
      return new;
    end if;
    if old.outcome <> 'ok'
       and new.input_json is not distinct from app.audit_without_personal(old.input_json)
       and new.before_json is not distinct from old.before_json
       and new.after_json is not distinct from old.after_json
       and app.in_lead_anonymise_scope(old.id::text) then
      return new;
    end if;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint

-- 5. The erasure as it stood (each part and the whole), with what is the asker's own on a customer
--    others share, what the choices say, and what waits for an order.
drop function if exists app.erase_privacy_projects(smallint, uuid[], uuid[], uuid[], uuid[], uuid[]);
--> statement-breakpoint
create or replace function app.erase_privacy_projects(
  p_entity smallint, p_full uuid[], p_kept_accounts uuid[], p_leads uuid[], p_threads uuid[],
  p_orders uuid[], p_documents uuid[], p_kept_documents uuid[], p_uploads uuid[], p_projects uuid[],
  p_waiting uuid[]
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
  v_projects := array(select pj.id from public.projects pj where pj.account_id = any (p_full))
    || p_projects;
  -- A paper goes with the customer it was filed for, whichever merge brought it since; one filed for
  -- a project stays with the project.
  v_documents := array(select d.id from public.documents d
                        where d.account_id = any (p_full) and d.project_id is null
                          and app.customer_of_record(d.account_id, 'documents', d.id)
                              = any (v_erased_whole))
    || p_documents;

  -- The ids whose audit rows hold the person's papers, answers, places or name.
  v_audit := array(
    select x.id::text from public.surveys x where x.project_id = any (v_projects)
    union all select x.id::text from public.survey_photos x where x.project_id = any (v_projects)
    union all select x.id::text from public.project_signatures x where x.project_id = any (v_projects)
    union all select x.id::text from public.documents x
               where x.account_id = any (p_full) or x.id = any (p_documents) or x.project_id = any (p_projects)
    union all select x.id::text from public.document_requests x
               where x.account_id = any (p_full) or x.project_id = any (p_projects)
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
    union select u from pg_catalog.unnest(p_uploads) u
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
       from (select x.project_id from public.documents x
              where (x.account_id = any (p_full) or x.project_id = any (p_projects)
                     -- With a customer whose name the law keeps, on one others share too.
                     or x.id = any (p_kept_documents))
                and not (x.id = any (p_waiting))
             union all
             select x.project_id from public.document_requests x
              where x.account_id = any (p_full) or x.project_id = any (p_projects)) x
       left join public.projects pj on pj.id = x.project_id
      where coalesce(pj.scheme, 'none') <> 'none' having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'documents', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from (select x.project_id from public.documents x
              where (x.account_id = any (p_full) or x.project_id = any (p_projects)
                     -- With a customer whose name the law keeps, on one others share too.
                     or x.id = any (p_kept_documents))
                and not (x.id = any (p_waiting))
             union all
             select x.project_id from public.document_requests x
              where x.account_id = any (p_full) or x.project_id = any (p_projects)) x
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
revoke execute on function app.erase_privacy_projects(smallint, uuid[], uuid[], uuid[], uuid[], uuid[], uuid[], uuid[], uuid[], uuid[], uuid[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint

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
         from public.payment_reminders x where x.account_id = any (p_full) or x.sales_order_id = any (p_orders)
       having pg_catalog.count(*) > 0),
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

-- What waits, by the order it waits for.
create or replace function app.privacy_waiting(p_request uuid) returns jsonb
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'record', w.record, 'count', w.n, 'orderId', w.order_id, 'orderNo', w.so_no)
                    order by w.so_no, w.order_id, w.record), '[]'::jsonb)
    from (select case i.kind when 'customer' then 'customer' when 'site' then 'sites'
                             when 'quote' then 'quotes' else 'documents' end as record,
                 i.order_id, so.so_no, pg_catalog.count(*) as n
            from public.privacy_request_items i join public.sales_orders so on so.id = i.order_id
           where i.request_id = p_request and i.done_at is null
           group by i.kind, i.order_id, so.so_no) w
$$;
--> statement-breakpoint
revoke execute on function app.privacy_waiting(uuid) from public, readonly_reporter, app_user;
--> statement-breakpoint

-- Whether these customers, with every customer joined into them, have more than one person still
-- known. One person typed in twice is one (app.same_person()).
create or replace function app.privacy_several_people(p_accounts uuid[]) returns boolean
  language sql stable set search_path = '' as $$
  with people as (
    select distinct c.id from public.account_contacts ac join public.contacts c on c.id = ac.contact_id
     where ac.account_id = any (p_accounts || app.joined_customers(p_accounts)) and c.name <> '')
  select exists (select 1 from people p
                  where not (p.id = any (app.same_person((select x.id from people x order by x.id limit 1)))))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_several_people(uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint
-- Whether an erasure about this lead must name the person instead: a lead names no one, and its
-- customer has several people, so erasing by it would take them all (the lead's answer 3 in
-- docs/runs/phase7/fu-erase-own.md). Yes or no only, across the companies, as the erasure goes.
create or replace function app.privacy_lead_has_several(p_entity smallint, p_lead uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return app.privacy_several_people(array(
    select o.account_id from public.opportunities o where o.id = p_lead and o.entity_id = p_entity));
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_lead_has_several(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_lead_has_several(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint
-- Whether an erasure of one of this customer's people waits for an open order, for whoever opens the
-- customer: nothing new is written about that person meanwhile but what the order needs. Yes or no
-- only, whichever company the request is with, as the erasure goes across them; never who or which.
-- A customer an erasure reached is never joined again, so its own id is all there is to look for.
create or replace function app.customer_erasure_waits(p_account uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('crm.lead.read:own') or app.has_perm('crm.account.read:own')) then
    raise exception 'crm.lead.read or crm.account.read is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.account_entities ae
                  where ae.account_id = p_account
                    and ae.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'customer % is of no company of the request', p_account using errcode = '42501';
  end if;
  return exists (
    select 1 from public.privacy_requests r
     where r.state = 'in_progress' and r.kind = 'erasure' and r.erased_at is not null
       and ((r.erasure_json -> 'reach' -> 'full') || (r.erasure_json -> 'reach' -> 'shared'))
           ? p_account::text);
end
$$;
--> statement-breakpoint
revoke execute on function app.customer_erasure_waits(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.customer_erasure_waits(uuid) to app_user, app_reader;
--> statement-breakpoint
-- The audit rows about these customers and their enquiries, since a time or of all time, read by the
-- indexes of audit_logs (each names its kind of record, or the key it is built over).
create or replace function app.privacy_customer_audit(p_customers uuid[], p_since timestamptz)
  returns setof public.audit_logs
  language sql stable set search_path = '' as $$
  with ids as (select pg_catalog.array_agg(a::text) as customers,
                      array(select o.id::text from public.opportunities o where o.account_id = any (p_customers)) as leads
                 from pg_catalog.unnest(p_customers) a),
  found as (
    select x.id, x.created_at from ids, public.audit_logs x
     where x.aggregate_type = any (array['account', 'customer', 'account_entity'])
       and x.aggregate_id = any (ids.customers)
    union
    select x.id, x.created_at from ids, public.audit_logs x
     where x.aggregate_type = 'opportunity' and x.aggregate_id = any (ids.leads)
    union
    select x.id, x.created_at from ids, public.audit_logs x
     where x.input_json ? 'accountId' and x.input_json ->> 'accountId' = any (ids.customers)
    union
    select x.id, x.created_at from ids, public.audit_logs x
     where x.input_json ? 'existingAccountId' and x.input_json ->> 'existingAccountId' = any (ids.customers))
  -- Row by row, by its key: joined as sets, the planner reads the whole of audit_logs for a few.
  select l.* from found f
    cross join lateral (select y.* from public.audit_logs y
                         where y.id = f.id and y.created_at = f.created_at limit 1) l
   where p_since is null or f.created_at >= p_since
$$;
--> statement-breakpoint
revoke execute on function app.privacy_customer_audit(uuid[], timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint

-- A customer that stays for others and bore the asker's name, chosen to be erased, is called by the
-- person who has been on it longest of those who stay: one of its own people, wherever a join took
-- them since, never someone of another customer the asker was on (p_on: those of the customer). It
-- runs once the asker's own name is gone, and answers how many customers it named.
create or replace function app.privacy_name_by_who_stays(p_customers uuid[], p_on uuid[]) returns integer
  language plpgsql volatile set search_path = '' as $$
declare
  v_n integer;
begin
  update public.accounts x
     set name = n.name, gstin = null, updated_by = app.user_id()
    from (select distinct on (a.id) a.id, c.name
            from public.accounts a
            cross join lateral pg_catalog.unnest(app.privacy_people_on(a.id)) p(id)
            join public.contacts c on c.id = p.id
            left join public.account_contacts ac on ac.contact_id = c.id and ac.account_id = any (p_on)
           where a.id = any (p_customers) and c.name <> ''
           order by a.id, ac.created_at nulls last, c.id) n
   where x.id = n.id;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_name_by_who_stays(uuid[], uuid[])
  from public, readonly_reporter, app_user;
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
  -- On a customer others share: what is the asker's own, and what waits for an order.
  v_told_all jsonb;
  v_seen jsonb;
  v_missing integer;
  v_full_leads uuid[];
  v_shared record;
  v_sites uuid[];
  v_projects uuid[];
  v_open_orders uuid[];
  v_buyer_orders uuid[];
  v_wait_accounts uuid[];
  v_wait_sites uuid[];
  v_wait_quotes uuid[];
  v_wait_documents uuid[];
  v_renamed uuid[];
  v_renamed_gstins text[];
  v_told record;
  v_audit_rows uuid[] := '{}';
  v_waiting jsonb;
  v_kept_by_choice uuid[];
  v_kept_chats uuid[];
  v_kept_calls uuid[];
  v_kept_documents uuid[];
  v_calls integer;
  -- Looking again, once an order that was waited for has closed: what was written down then, and
  -- what waited.
  v_again boolean;
  v_before jsonb;
  v_theirs uuid[];
  v_waited_names uuid[] := '{}';
  v_waited_sites uuid[] := '{}';
  v_waited_quotes uuid[] := '{}';
  v_law_customers uuid[];
  v_near uuid[];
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
  v_again := r.erased_at is not null;
  if r.kind <> 'erasure' or r.state <> 'in_progress' or (v_again and r.erasure_json -> 'reach' is null) then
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
      'waiting', '[]'::jsonb, 'files', '[]'::jsonb);
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result - 'files'
     where id = p_request;
    return v_result;
  end if;

  -- The customers erased whole, and the people erased. A customer joined into another is part of
  -- it, through as many joins as there are, so it is erased or kept with it. They are held in id
  -- order and read again until they are the ones held: a join that was running when this began is
  -- waited for, and what it brought is erased too.
  -- When an order it waited for has closed, all of this runs again over the same customers and the
  -- same person: what the order held back goes, and with it what was written since.
  loop
    select * into v_reach from app.privacy_case_reach(p_entity, p_request);
    v_full := v_reach.full_accounts;
    v_person_only := v_reach.person_accounts;
    v_own := v_reach.own_accounts;
    v_contacts := v_reach.people;
    v_before := v_reach.before;
    v_unlink := array(select distinct ac.contact_id from public.account_contacts ac
                       where not v_again and ac.account_id = any (v_full) and not (ac.contact_id = any (v_contacts)));
    v_found := array(select a from pg_catalog.unnest(v_full || v_person_only) a order by a);
    exit when v_found = v_held;
    v_held := v_found;
    perform 1 from public.accounts a where a.id = any (v_held) order by a.id for update;
  end loop;

  -- A lead names no one: on a customer with several people it would take them all.
  if not v_again and r.subject_kind = 'lead' and app.privacy_several_people(v_full) then
    raise exception 'privacy request % is about a lead whose customer has several people', p_request
      using errcode = 'check_violation', constraint = 'privacy_lead_several_people';
  end if;

  -- Hold their leads in every company and the people, in id order.
  perform 1 from public.opportunities o where o.account_id = any (v_full) order by o.id for update;
  perform 1 from public.contacts c where c.id = any (v_contacts) order by c.id for update;

  v_full_leads := array(select o.id from public.opportunities o where o.account_id = any (v_full));
  v_phone_ids := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));

  -- On the customers others share: what is shown to be the asker's goes, what is shown to be
  -- another person's stays, and what shows neither goes or stays as the person who handles the
  -- request chose. Nothing is erased while one of them has no choice (point 4).
  v_told_all := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::jsonb)
                   from app.privacy_erasure_items(p_entity, p_request) x);
  v_missing := (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear' and x.value ->> 'choice' is null);
  if v_missing > 0 then
    raise exception 'privacy request %: % records wait for a choice', p_request, v_missing
      using errcode = 'check_violation', constraint = 'privacy_erasure_choices_missing';
  end if;
  -- Of those asked about now: a choice made before a join or its undoing may be about none.
  v_kept_by_choice := array(select (x.value ->> 'record_id')::uuid
                              from pg_catalog.jsonb_array_elements(v_told_all) x
                             where x.value ->> 'choice' = 'keep')
    || app.privacy_ids(v_before, 'kept');
  v_theirs := app.privacy_ids(v_before, 'theirs');
  -- What this erasure goes by, read once no join or choice can change it: the command compares it
  -- with what the last question showed, and takes all of it back when they differ. An order that
  -- closes from here on changes nothing asked: it only keeps, by the law, what was to wait for it.
  v_seen := pg_catalog.jsonb_build_object(
    'version', coalesce(v_told_all #>> '{0,version}', ''),
    'choices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'kind', x.value ->> 'kind', 'recordId', x.value ->> 'record_id',
                         'choice', x.value ->> 'choice')), '[]'::jsonb)
                  from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear'));
  with told as materialized (
    select x.kind, x.record_id from pg_catalog.jsonb_to_recordset(v_told_all) as x(kind text, record_id uuid, choice text)
     where x.choice = 'erase'),
  found as materialized (select * from app.privacy_shared_records(v_person_only, v_contacts, v_before)),
  own as (
    select s.kind, s.record_id from found s
     where (s.whose = 'asker' and not (s.record_id = any (v_kept_by_choice)))
        or (s.whose = 'unclear' and (s.kind, s.record_id) in (select t.kind, t.record_id from told t))
    -- And what was theirs when their records were erased.
    union select 'lead', x.id from public.opportunities x where x.id = any (v_theirs)
    union select 'site', x.id from public.customer_sites x where x.id = any (v_theirs)
    union select 'document', x.id from public.documents x where x.id = any (v_theirs)
    union select 'order', x.id from public.sales_orders x where x.id = any (v_theirs)
    union select 'project', x.id from public.projects x where x.id = any (v_theirs)
    union select 'loan', x.id from public.customer_loans x where x.id = any (v_theirs)
    union select 'warranty_claim', x.id from public.warranty_claims x where x.id = any (v_theirs)
    union select 'serial', x.id from public.serials x where x.id = any (v_theirs))
  select coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'customer'), '{}'::uuid[]) as customers,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'lead'), '{}'::uuid[]) as leads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'site'), '{}'::uuid[]) as sites,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'note'), '{}'::uuid[]) as notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'task'), '{}'::uuid[]) as tasks,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'document'), '{}'::uuid[]) as documents,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'upload'), '{}'::uuid[]) as uploads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'chat'), '{}'::uuid[]) as chats,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'call'), '{}'::uuid[]) as calls,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'enquiry_note'), '{}'::uuid[]) as enquiry_notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'order'), '{}'::uuid[]) as orders,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'project'), '{}'::uuid[]) as projects,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'loan'), '{}'::uuid[]) as loans,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'warranty_claim'), '{}'::uuid[]) as claims,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'serial'), '{}'::uuid[]) as serials,
         -- A claim nothing shows whose it is stays by the law, and is told when it names the asker.
         array(select s.record_id from found s
                where s.kind = 'warranty_claim' and s.whose = 'unclear' and s.names_asker) as may_claims,
         -- What was written as this began: looked at now, so not again.
         array(select s.record_id from found s where s.at > v_now - interval '1 minute') as near
    into v_shared from own o;
  perform 1 from public.opportunities o where o.id = any (v_shared.leads) order by o.id for update;
  v_leads := v_full_leads || v_shared.leads;
  -- What waited for an order and is not done yet. A name that waited goes: from a customer that has
  -- somebody else it is called by them, and one the law came to keep stays.
  if v_again then
    v_waited_names := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'customer'
                               and i.order_id is not null and i.done_at is null);
    v_waited_sites := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'site'
                               and i.order_id is not null and i.done_at is null);
    v_waited_quotes := array(select i.record_id from public.privacy_request_items i
                              where i.request_id = p_request and i.kind = 'quote'
                                and i.order_id is not null and i.done_at is null);
  end if;
  -- What the law keeps is read once no open order can be dispatched, invoiced or paid any more: one
  -- that is just being dispatched is waited for, or its buyer would lose the name for good.
  perform 1 from public.sales_orders so
   where so.id = any (app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  v_law_customers := app.tax_record_customers(v_full || v_person_only);
  v_renamed := v_shared.customers || array(
    select a.id from public.accounts a
     where a.id = any (v_waited_names) and a.name <> '' and not (a.id = any (v_law_customers))
       and exists (select 1 from pg_catalog.unnest(app.privacy_people_on(a.id)) p(id)
                     join public.contacts c on c.id = p.id where c.name <> ''));
  v_own := v_own || array(select a from pg_catalog.unnest(v_waited_names) a
                           where not (a = any (v_renamed || v_law_customers || v_own || v_full)));
  v_renamed_gstins := array(select a.gstin from public.accounts a
                             where a.id = any (v_renamed || v_own) and a.gstin is not null);
  -- The chats of the customers erased whole; on one others share, by whose the chat is; on any
  -- other customer, by the erased person's number.
  v_threads := array(select x.id from public.whatsapp_threads x
                      where x.account_id = any (v_full) or x.id = any (v_shared.chats)
                         or (x.contact_phone_id = any (v_phone_ids)
                             and not (coalesce(x.account_id = any (v_person_only), false))
                             and app.privacy_number_of(x.contact_phone_id, x.wa_id, v_contacts)));
  -- One there on a number somebody else has too stays, and is told as what may be theirs. Looking
  -- again, the number is gone: those told then are told still.
  v_kept_chats := array(select x.id from public.whatsapp_threads x
                         where x.contact_phone_id = any (v_phone_ids) and x.wa_id is not null
                           and not (x.id = any (v_threads))
                           and not (coalesce(x.account_id = any (v_person_only), false)))
    || app.privacy_ids(v_before, 'keptChats');
  -- DP1b (review 8): the chats are locked, in id order, before anything on them is erased, so a
  -- message or a paper the WhatsApp path adds at the same time waits for the erasure.
  perform 1 from public.whatsapp_threads x where x.id = any (v_threads) order by x.id for update;
  -- The calls of the customers erased whole and to the erased people's numbers, whatever lead they
  -- were on; on a customer others share, by whose the call is.
  v_person_calls := array(select pc.id from public.provider_calls pc
                           join public.opportunities o on o.id = pc.opportunity_id
                          where pc.opportunity_id = any (v_full_leads) or pc.id = any (v_shared.calls)
                             or (pc.contact_phone_id = any (v_phone_ids)
                                 and not (o.account_id = any (v_person_only))
                                 and app.privacy_number_of(pc.contact_phone_id, null, v_contacts)));
  v_kept_calls := array(select pc.id from public.provider_calls pc
                         join public.opportunities o on o.id = pc.opportunity_id
                        where pc.contact_phone_id = any (v_phone_ids) and not (pc.id = any (v_person_calls))
                          and not (o.account_id = any (v_person_only))
                          and app.privacy_call_holds(pc.id))
    || app.privacy_ids(v_before, 'keptCalls');
  -- One that holds only its time and outcome loses the number alone.
  v_calls := (select pg_catalog.count(*) from pg_catalog.unnest(v_person_calls) c where app.privacy_call_holds(c));
  v_orders := array(select so.id from public.sales_orders so
                     where so.account_id = any (v_full) or so.id = any (v_shared.orders)
                        or so.opportunity_id = any (v_shared.leads));
  v_projects := array(select pj.id from public.projects pj
                       where pj.account_id = any (v_full) or pj.id = any (v_shared.projects)
                          or pj.sales_order_id = any (v_orders));
  -- An order holds its rows still until this is done, so none is confirmed or cancelled meanwhile:
  -- the other people's too, whose customer may bear the asker's name.
  perform 1 from public.sales_orders so
   where so.id = any (v_orders || app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  -- What the law keeps, and whose name with it: only the customer's a record was made for
  -- (app.tax_record_customers()), so a customer that has nothing of its own keeps no name because
  -- another was joined into it, and a joined one keeps its own.
  v_kept_orders := array(select o from pg_catalog.unnest(app.tax_kept_orders(v_full || v_person_only)) o
                          where o = any (v_orders));
  v_kept_accounts := array(select a from pg_catalog.unnest(v_law_customers) a
                            where a = any (v_full || v_own || v_waited_names));
  v_holding := array(
    select so.account_id from public.sales_orders so where so.id = any (v_kept_orders)
    union select x.account_id from public.projects x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.warranty_claims x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.customer_loans x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.serials x where x.account_id = any (v_full || v_own)
    union select so.account_id from public.sales_orders so
           where so.id = any (app.tax_kept_orders(v_own) || app.privacy_open_orders(v_full || v_own)));
  v_kept_quotes := array(select so.quote_id from public.sales_orders so
                          where so.id = any (v_kept_orders) and so.quote_id is not null);
  v_kept_sites := array(
    select so.site_id from public.sales_orders so
     where so.id = any (v_kept_orders) and so.site_id is not null
    union select pj.site_id from public.projects pj
     where pj.id = any (v_projects) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w
     where (w.account_id = any (v_full) or w.id = any (v_shared.claims)) and w.site_id is not null
    -- One that waited, where other work of the customer has come to stand.
    union select so.site_id from public.sales_orders so
     where so.site_id = any (v_waited_sites) and so.id = any (app.tax_kept_orders(v_full || v_person_only))
    union select pj.site_id from public.projects pj where pj.site_id = any (v_waited_sites)
    union select w.site_id from public.warranty_claims w where w.site_id = any (v_waited_sites));
  v_sites := array(select s.id from public.customer_sites s
                    where (s.account_id = any (v_full) or s.id = any (v_shared.sites))
                      and not (s.id = any (v_kept_sites)));

  -- What an order under way stands on waits for it to close (point 3): the name and GSTIN of the
  -- customer it is of and of the one it was made for, the papers filed for that customer, the site,
  -- and the printed and signed quote. Everything else goes now. A name chosen to be erased is the
  -- buyer's of every order of its customer, whoever's the order is, so it waits for them all.
  v_buyer_orders := app.privacy_open_orders(v_full || v_person_only);
  v_open_orders := array(select o from pg_catalog.unnest(v_buyer_orders) o where o = any (v_orders));
  v_wait_accounts := array(
    select distinct x.a
      from public.sales_orders so
      cross join lateral (values (so.account_id),
                                 (app.customer_of_record(so.account_id, 'allOrders', so.id))) x(a)
     where so.id = any (v_buyer_orders) and x.a = any (v_full || v_own || v_renamed)
       and not (x.a = any (v_kept_accounts)));
  v_renamed := array(select a from pg_catalog.unnest(v_renamed) a where not (a = any (v_wait_accounts)));
  v_wait_sites := array(select distinct so.site_id from public.sales_orders so
                         where so.site_id = any (v_sites)
                           and (so.id = any (v_open_orders)
                                -- One that waited waits for the next order at it, whoever's it is.
                                or (so.id = any (v_buyer_orders) and so.site_id = any (v_waited_sites))));
  v_sites := array(select s from pg_catalog.unnest(v_sites) s where not (s = any (v_wait_sites)));
  v_wait_quotes := array(select q.id from public.sales_orders so join public.quotes q on q.id = so.quote_id
                          where so.id = any (v_open_orders) and not (q.id = any (v_kept_quotes))
                            and pg_catalog.num_nonnulls(q.pdf_file_id, q.signed_file_id) > 0);
  v_wait_documents := array(select d.id from public.documents d
                             where d.project_id is null
                               and (d.account_id = any (v_full) or d.id = any (v_shared.documents))
                               and (app.customer_of_record(d.account_id, 'documents', d.id)
                                      = any (v_wait_accounts)
                                    -- The asker's own, for their own order, on a customer that stays.
                                    or (d.id = any (v_shared.documents)
                                        and exists (
                                          select 1 from public.sales_orders so
                                           where so.id = any (v_open_orders)
                                             and app.customer_of_record(d.account_id, 'documents', d.id)
                                                 in (so.account_id,
                                                     app.customer_of_record(so.account_id, 'allOrders', so.id))))));
  -- One row for each, with the order it waits for: the oldest, when there are several.
  insert into public.privacy_request_items (id, entity_id, request_id, kind, record_id, order_id, created_by)
  select pg_catalog.gen_random_uuid(), p_entity, p_request, w.kind, w.record_id, w.order_id, v_actor
    from (select distinct on (x.kind, x.record_id) x.kind, x.record_id, x.order_id
            from (select 'customer' as kind, a as record_id, so.id as order_id, so.created_at
                    from pg_catalog.unnest(v_wait_accounts) a
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and a in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                  union all
                  select 'site', so.site_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_buyer_orders) and so.site_id = any (v_wait_sites)
                  union all
                  select 'quote', so.quote_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_open_orders) and so.quote_id = any (v_wait_quotes)
                  union all
                  select 'document', d.id, so.id, so.created_at
                    from public.documents d
                    cross join lateral (values (app.customer_of_record(d.account_id, 'documents', d.id))) c(id)
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and c.id in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                     and (c.id = any (v_wait_accounts) or so.id = any (v_open_orders))
                   where d.id = any (v_wait_documents)) x
           order by x.kind, x.record_id, x.created_at, x.order_id) w
  on conflict on constraint privacy_request_items_record_unique
  do update set order_id = excluded.order_id, done_at = null, updated_by = v_actor;
  -- What waited and waits no more is settled now. While nothing is, there is nothing to do yet.
  if v_again then
    update public.privacy_request_items i set done_at = v_now, updated_by = v_actor
     where i.request_id = p_request and i.order_id is not null and i.done_at is null
       and not (i.record_id = any (case i.kind when 'customer' then v_wait_accounts
                                               when 'site' then v_wait_sites
                                               when 'quote' then v_wait_quotes else v_wait_documents end));
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'privacy request %: its orders are still under way', p_request
        using errcode = 'check_violation', constraint = 'privacy_orders_under_way';
    end if;
  end if;

  -- DP1b: each module's records of the person, in a fixed order (docs/runs/phase7/
  -- dp1b-privacy-coverage.md, point 6): what each erased by kind, what it keeps with why, the
  -- files it erased and the ids whose audit rows are blanked.
  -- A paper filed for a customer whose name the law keeps stays with it, as one of the asker's
  -- customers erased whole does, and is told.
  v_kept_documents := array(select d.id from public.documents d
                             where d.id = any (v_shared.documents)
                               and app.customer_of_record(d.account_id, 'documents', d.id) = any (v_kept_accounts));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_projects(
      p_entity, v_full, v_kept_accounts || v_wait_accounts, v_leads, v_threads, v_orders,
      array(select d from pg_catalog.unnest(v_shared.documents) d
             where not (d = any (v_kept_documents || v_wait_documents))),
      v_kept_documents, v_shared.uploads,
      array(select x from pg_catalog.unnest(v_projects) x
             where not exists (select 1 from public.projects pj where pj.id = x and pj.account_id = any (v_full))),
      v_wait_documents));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_logistics(p_entity, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_finance(p_entity, v_full || v_own, v_orders));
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
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.pdf_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select q.signed_file_id from public.quotes q
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.signed_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select m.file_id from public.whatsapp_messages m
     where m.thread_id = any (v_threads) and m.direction = 'inbound' and m.file_id is not null
    union select pc.recording_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.recording_file_id is not null
    union select pc.transcript_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.transcript_file_id is not null);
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

  -- For one person of a customer with others: the audit rows about that customer and its leads
  -- that hold the person's name or number, or the GSTIN erased with them (finding 3), where the
  -- name or number is theirs alone, those that hold the customer's name that goes, and those that
  -- wrote a note erased here: by its moment (the note and its row are written in one step) and its
  -- words, where what the trail holds hidden, such as a telephone number, stands for anything. So a
  -- note that is kept keeps its row, though it says the same.
  select * into v_told from app.privacy_telling(v_person_only, v_contacts);
  v_told.asker_names := v_told.asker_names || array(
    select k from public.accounts a, app.person_name_key(a.name) k
     where a.id = any (v_renamed) and pg_catalog.length(k) >= 3
       and k not in (select app.person_name_key(c.name) from public.account_contacts ac
                       join public.contacts c on c.id = ac.contact_id
                      where ac.account_id = any (v_person_only) and not (c.id = any (v_contacts)))
       -- Of one that waited, whose person is off it by now, its own people say so too.
       and k not in (select app.person_name_key(c.name) from public.contacts c
                      where c.id = any (app.privacy_people_on(a.id))
                        and not (c.id = any (v_contacts))));
  if pg_catalog.cardinality(v_person_only) > 0 then
    v_audit_rows := array(
      select x.id from app.privacy_customer_audit(v_person_only, null) x
       where (app.privacy_words_name(
                pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text, x.after_json::text),
                v_told.asker_names, v_told.asker_numbers, v_told.other_names)
              or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                          where pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text,
                                                     x.after_json::text) ilike '%' || g || '%')
              or exists (select 1 from public.activities n
                          where n.id = any (v_shared.notes)
                            and case when x.command = 'crm.note.add'
                                  then x.created_at = n.created_at
                                   and n.body like pg_catalog.regexp_replace(pg_catalog.regexp_replace(
                                         x.input_json ->> 'body', '([\\%_])', '\\\1', 'g'), '[*]+', '%', 'g')
                                  else n.body = x.input_json ->> 'body' end)));
  end if;

  -- Name every subject for the append-only triggers' one exception, as the retention job does. A
  -- customer others share, and their enquiries, are never named: naming one drops the traces and
  -- the voice commands about it, and opens its every row.
  v_subjects := v_leads || v_full || v_own || v_contacts || v_threads
    || v_shared.sites || v_shared.notes || v_shared.tasks || v_shared.enquiry_notes || v_audit_rows
    || array(select x.id from public.customer_sites x where x.account_id = any (v_full))
    || array(select x.id from public.account_entities x where x.account_id = any (v_full))
    || array(select x.id from public.tasks x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.calls x where x.opportunity_id = any (v_leads))
    || v_person_calls
    || array(select x.call_id from public.provider_calls x
              where x.id = any (v_person_calls) and x.call_id is not null)
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full))
    || array(select a::uuid from pg_catalog.unnest(v_part_audit) a);
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  delete from public.activities x
   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('notes', v_n);

  -- What the Co-pilot wrote goes with its call, or with its enquiry when it names no call.
  delete from public.copilot_notes x
   where x.provider_call_id = any (v_person_calls) or x.opportunity_id = any (v_full_leads)
      or (x.opportunity_id = any (v_leads) and x.provider_call_id is null);

  update public.agent_actions x
     set input_json = x.input_json - array['note', 'title'],
         decided_input_json = x.decided_input_json - array['note', 'title']
   where x.input_json ->> 'opportunityId' = any (array(select l::text from pg_catalog.unnest(v_leads) l))
     and (x.input_json ?| array['note', 'title']
          or coalesce(x.decided_input_json ?| array['note', 'title'], false));

  update public.inbox_items x
     set note = null, updated_by = v_actor
   where (x.subject_id = any (v_full_leads) or x.subject_id = any (v_full)
          or x.id = any (v_shared.enquiry_notes))
     and x.note is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('enquiry_notes', v_n);

  update public.tasks x
     set title = null, updated_by = v_actor
   where (x.opportunity_id = any (v_full_leads) or x.account_id = any (v_full)
          or x.id = any (v_shared.tasks))
     and x.title is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('tasks', v_n, 'calls', v_calls);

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

  -- A chat that stays because the number is another person's too is theirs from here on. A call's
  -- number is only ever cleared: app.privacy_shared_records() goes by the choice that kept it.
  update public.whatsapp_threads x
     set contact_phone_id = o.id, updated_by = v_actor
    from (select distinct on (th.id) th.id as thread_id, p.id
            from public.whatsapp_threads th
            join public.contact_phones mine on mine.id = th.contact_phone_id
            join public.contact_phones p on p.e164 = mine.e164 and not (p.contact_id = any (v_contacts))
            join public.account_contacts ac on ac.contact_id = p.contact_id
             and (ac.account_id = any (v_person_only) or ac.account_id = th.account_id)
           where th.contact_phone_id = any (v_phone_ids) and not (th.id = any (v_threads))
           order by th.id, p.created_at, p.id) o
   where x.id = o.thread_id;
  delete from public.contact_phones x where x.id = any (v_phone_ids);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('phones', v_n);

  update public.provider_calls x
     set provider_call_sid = null
   where x.id = any (v_person_calls) and x.provider_call_sid is not null;

  update public.whatsapp_threads x
     set wa_id = null, needs_reply = false, updated_by = v_actor
   where x.id = any (v_threads) and x.wa_id is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('chats', v_n);
  update public.whatsapp_messages x
     set body_masked = null, button_payload = null
   where x.thread_id = any (v_threads) and x.direction = 'inbound'
     and (x.body_masked is not null or x.button_payload is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('messages', v_n);

  update public.contacts x
     set name = '', email = null,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   -- One erased before is not counted again.
   where x.id = any (v_contacts) and (x.name <> '' or x.email is not null);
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
   where x.id = any (v_sites)
     and (x.archived_at is null or x.address is not null or x.village is not null or x.pin is not null
          or x.lat is not null or x.technical_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sites', v_n);

  v_n := app.privacy_name_by_who_stays(v_renamed, v_person_only);
  if v_n <> pg_catalog.cardinality(v_renamed) then
    raise exception 'privacy request %: a customer chosen to lose its name has no one to be called by', p_request
      using errcode = 'data_exception';
  end if;
  -- A customer that loses its name but still holds a kept record of one joined into it is archived,
  -- not marked anonymised: an order under way there goes on, and app.refuse_anonymised_customer()
  -- would refuse its next step.
  v_n := (select pg_catalog.count(*) from public.accounts x
           where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
             and x.name <> '');
  update public.accounts x
     set name = '', gstin = null,
         anonymised_at = case when x.id = any (v_holding) then x.anonymised_at
                              else coalesce(x.anonymised_at, v_now) end,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
     and (x.name <> '' or x.gstin is not null or x.anonymised_at is null);
  -- Every customer the erasure reached, the kept ones and the ones the person left too: no merge
  -- or undoing touches one again (docs/07-security.md §5).
  update public.accounts x
     set erasure_reached_at = v_now, updated_by = v_actor
   where x.id = any (v_full || v_person_only) and x.erasure_reached_at is null;
  -- One that only loses the name the asker had given it stays, and is told apart.
  v_counts := v_counts || pg_catalog.jsonb_build_object(
    'customers', v_n, 'customer_names', pg_catalog.cardinality(v_renamed));

  update public.opportunities x
     set campaign_json = '{}'::jsonb, anonymised_at = coalesce(x.anonymised_at, v_now),
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_leads) and (x.anonymised_at is null or x.campaign_json <> '{}'::jsonb);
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
            and (app.privacy_words_name(ir.raw_json::text, v_told.asker_names, v_told.asker_numbers,
                                        v_told.other_names)
                 or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                             where ir.raw_json::text ilike '%' || g || '%')))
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
                  = any (array(select s::text from pg_catalog.unnest(
                                 v_leads || v_full || v_own || v_contacts || v_shared.sites || v_shared.tasks
                                 || v_shared.enquiry_notes || v_shared.calls) s))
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
           select x.id, x.created_at from public.audit_logs x where x.id = any (v_audit_rows));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- Notices to staff about what was erased on a customer others share.
  delete from public.notifications x
   where x.subject_id = any (v_shared.tasks || v_shared.enquiry_notes);

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    -- A customer with other people stays theirs, and so does one joined into it that had them.
    (select pg_catalog.jsonb_build_object('record', 'shared_customer', 'count', pg_catalog.count(*), 'reason', 'other_people')
       from public.accounts a
      where a.id = any (v_person_only) and not (a.id = any (v_own))
        -- One an earlier request blanked is nobody's now, and was told then (N3).
        and a.name <> '' having pg_catalog.count(*) > 0),
    -- The asker's name on a customer that stays, which its invoices name.
    (select pg_catalog.jsonb_build_object('record', 'customer', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.accounts a
      where a.id = any (app.tax_record_customers(v_person_only)) and not (a.id = any (v_own))
        and not (a.id = any (v_waited_names))
        and app.privacy_words_name(a.name, v_told.asker_names || v_told.asker_parts, '{}', v_told.other_names)
     having pg_catalog.count(*) > 0),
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
       from public.customer_loans cl
      where cl.account_id = any (v_full) or cl.id = any (v_shared.loans) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'projects', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.projects pj where pj.id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'warranty_claims', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.warranty_claims w
      where w.account_id = any (v_full) or w.id = any (v_shared.claims) having pg_catalog.count(*) > 0),
    case when pg_catalog.cardinality(v_shared.may_claims) > 0 then pg_catalog.jsonb_build_object(
      'record', 'warranty_claims', 'count', pg_catalog.cardinality(v_shared.may_claims),
      'reason', 'may_be_others') end,
    (select pg_catalog.jsonb_build_object('record', 'serials', 'count', pg_catalog.count(*), 'reason', 'stock_ledger')
       from public.serials s
      where s.account_id = any (v_full) or s.id = any (v_shared.serials) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'consents', 'count', pg_catalog.count(*), 'reason', 'consent_proof')
       from public.consents k where k.contact_id = any (v_contacts) having pg_catalog.count(*) > 0),
    -- On another customer, by a number the asker and somebody else both have.
    case when pg_catalog.cardinality(v_kept_chats) > 0 then pg_catalog.jsonb_build_object(
      'record', 'chats', 'count', pg_catalog.cardinality(v_kept_chats), 'reason', 'may_be_others') end,
    case when pg_catalog.cardinality(v_kept_calls) > 0 then pg_catalog.jsonb_build_object(
      'record', 'calls', 'count', pg_catalog.cardinality(v_kept_calls), 'reason', 'may_be_others') end
  ], null))::jsonb
    || (select coalesce(pg_catalog.jsonb_agg(k.value order by p.n, k.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) with ordinality p(value, n),
               pg_catalog.jsonb_array_elements(p.value -> 'kept') with ordinality k(value, n))
    -- What nothing showed to be the asker's, and the person who handled the request chose to keep.
    || (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'record', k.record, 'count', k.n, 'reason', 'may_be_others') order by k.at), '[]'::jsonb)
          from (select case i.kind when 'customer' then 'customer' when 'lead' then 'leads'
                                   when 'site' then 'sites' when 'note' then 'notes'
                                   when 'task' then 'tasks' when 'document' then 'documents'
                                   when 'upload' then 'uploads' when 'chat' then 'chats'
                                   when 'call' then 'calls' else 'enquiry_notes' end as record,
                       pg_catalog.array_position(app.privacy_asked_kinds(), i.kind) as at,
                       pg_catalog.count(*) as n
                  from public.privacy_request_items i
                 where i.request_id = p_request and i.choice = 'keep'
                   and i.record_id = any (v_kept_by_choice)
                 group by i.kind) k)
    || pg_catalog.jsonb_build_array(
         pg_catalog.jsonb_build_object('record', 'audit_trail', 'count', 1, 'reason', 'audit_trail'));
  v_counts := v_counts
    || (select coalesce(pg_catalog.jsonb_object_agg(e.key, e.value), '{}'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) p,
               pg_catalog.jsonb_each(p.value -> 'erased') e);

  -- One line for each record and reason. Looking again counts everything anew, but what only the
  -- erasure itself could still see: that is told as it was then, and what went is added up.
  v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
               from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                            pg_catalog.sum((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                       from pg_catalog.jsonb_array_elements(v_kept) with ordinality k(value, at)
                      group by 1, 2) l);
  if v_again then
    v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
                 from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                              pg_catalog.max((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                         from pg_catalog.jsonb_array_elements(r.erasure_json -> 'kept' || v_kept)
                                with ordinality k(value, at)
                        group by 1, 2) l);
    v_counts := (select pg_catalog.jsonb_object_agg(n.key, n.n)
                   from (select e.key, pg_catalog.sum((e.value #>> '{}')::integer) as n
                           from (select * from pg_catalog.jsonb_each(r.erasure_json -> 'erased')
                                 union all select * from pg_catalog.jsonb_each(v_counts)) e
                          group by e.key) n);
  end if;
  v_waiting := app.privacy_waiting(p_request);
  v_result := pg_catalog.jsonb_build_object('erased', v_counts, 'kept', v_kept, 'waiting', v_waiting,
    'seen', v_seen, 'files', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', f.id, 'entityId', f.entity_id) order by f.entity_id, f.id),
                              '[]'::jsonb)
                from public.files f where f.id = any (v_files)));
  -- While something waits, whom and what this reached is written down by id: the person is off their
  -- customers from here on, and what is written about them until the order closes is looked for then.
  v_near := v_shared.near;
  update public.privacy_requests
     set erased_at = coalesce(erased_at, v_now), updated_by = v_actor, ready_at = null,
         erasure_json = v_result - array['files', 'seen']
           || case when pg_catalog.jsonb_array_length(v_waiting) = 0 then '{}'::jsonb
              else pg_catalog.jsonb_build_object('reach', pg_catalog.jsonb_build_object(
                'at', v_now - interval '1 minute', 'full', v_full, 'shared', v_person_only,
                'own', v_reach.own_accounts, 'people', v_contacts, 'kept', v_kept_by_choice, 'near', v_near,
                'keptChats', v_kept_chats, 'keptCalls', v_kept_calls,
                -- How the customers and the sites that stay were left, by which one that is written
                -- over is told: not what goes, or waits to go, without being asked about.
                'request', p_request, 'left', (
                  select pg_catalog.jsonb_object_agg(x.id, app.privacy_item_said(p_request, x.kind, x.id))
                    from (select 'customer' as kind, a as id from pg_catalog.unnest(v_person_only) a
                           where not (a = any (v_wait_accounts || v_own))
                          union all
                          select 'site', s.id from public.customer_sites s
                           where s.account_id = any (v_person_only)
                             and not (s.id = any (v_sites || v_wait_sites || v_kept_sites || v_shared.sites))) x),
                'theirs', v_leads || v_orders || v_projects || v_sites || v_wait_sites || v_kept_sites
                  || v_shared.sites || v_shared.documents || v_wait_documents || v_shared.loans
                  || v_shared.claims || v_shared.serials)) end
   where id = p_request;
  -- What a record said is needed only until it is erased or kept.
  update public.privacy_request_items i set said = null
   where i.said is not null
     and (i.request_id = p_request
          or i.record_id in (select (x.value ->> 'record_id')::uuid from pg_catalog.jsonb_array_elements(v_told_all) x));
  return v_result;
end
$$;
--> statement-breakpoint

-- 6. The request's guard as it stood: it stays in hand while anything waits, and its record of the
--    erasure changes only to settle that.
create or replace function app.privacy_requests_guard()
  returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_allowed text[];
  v_changed text[];
begin
  if old.state in ('answered', 'refused') then
    raise exception 'privacy request % is %', old.id, old.state
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  -- What waits for an order under way keeps the request in hand.
  if new.state in ('answered', 'refused')
     and pg_catalog.jsonb_array_length(coalesce(old.erasure_json -> 'waiting', '[]'::jsonb)) > 0 then
    raise exception 'privacy request % still waits for an order', old.id
      using errcode = 'check_violation', constraint = 'privacy_erasure_waiting';
  end if;
  -- A request whose records were erased is answered with what was done, never refused.
  if new.state = 'refused' and old.erased_at is not null then
    raise exception 'privacy request % was erased', old.id
      using errcode = 'check_violation', constraint = 'privacy_erased_not_refused';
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
                         'export_expires_at', 'export_counts', 'erased_at', 'erasure_json',
                         'ready_at', 'due_on'];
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
    case when new.erasure_json is distinct from old.erasure_json then 'erasure_json' end,
    case when new.ready_at is distinct from old.ready_at then 'ready_at' end
  ], null);
  if not (v_changed <@ v_allowed) then
    raise exception 'privacy request %: the step to % changes only its own columns', old.id, new.state
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  -- The day it is due by moves only when an order it waited for has closed
  -- (app.notice_erasures_ready()), and never to an earlier one.
  if new.due_on is distinct from old.due_on
     and (new.due_on < old.due_on or old.ready_at is not null or new.ready_at is null) then
    raise exception 'privacy request %: its due day is counted anew only when an order closed', old.id
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  if old.erased_at is not null
     and (new.erased_at is distinct from old.erased_at
          -- But what waited for an order is settled once it closes, by app.erase_privacy_subject() too.
          or (new.erasure_json is distinct from old.erasure_json
              and pg_catalog.jsonb_array_length(coalesce(old.erasure_json -> 'waiting', '[]'::jsonb)) = 0)) then
    raise exception 'privacy request %: an erasure stands once recorded', old.id
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- The erasures of a company that can be finished since the last look, for the notice scan: the case
-- says so from here on (ready_at) and is due by p_due_on, and whoever may finish it is told, once.
-- An order taken back from its dispatch is waited for again. A case that is being erased just now is
-- left for the next look.
create or replace function app.notice_erasures_ready(p_entity smallint, p_due_on date)
  returns table (request_id uuid, due_on date, user_ids uuid[], dedupe_key text)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_waiting uuid[];
  v_people uuid[];
begin
  perform app.require_notice_sender(p_entity);
  v_waiting := array(select r.id from public.privacy_requests r
                      where r.entity_id = p_entity and r.state = 'in_progress' and r.kind = 'erasure'
                        and pg_catalog.jsonb_array_length(coalesce(r.erasure_json -> 'waiting', '[]'::jsonb)) > 0
                      order by r.id for update skip locked);
  if pg_catalog.cardinality(v_waiting) = 0 then
    return;
  end if;
  v_people := array(select distinct uer.user_id
                      from public.user_entity_roles uer
                      join public.role_permissions rp on rp.role_id = uer.role_id
                     where uer.entity_id = p_entity and rp.permission_key = 'privacy.write'
                       and app.notice_recipient_ok(uer.user_id, p_entity)
                     order by uer.user_id);
  return query
    with stands as materialized (
      select w.id, app.privacy_can_finish(w.id) as ready from pg_catalog.unnest(v_waiting) w(id)),
    told as (
      update public.privacy_requests r
         set ready_at = case when s.ready then pg_catalog.now() end,
             due_on = case when s.ready then greatest(p_due_on, r.due_on) else r.due_on end,
             updated_by = app.user_id()
        from stands s
       where r.id = s.id and s.ready <> (r.ready_at is not null)
      returning r.id, r.due_on, r.ready_at)
    select t.id, t.due_on, v_people,
           'erasure_ready:' || t.id::text || ':' || pg_catalog.floor(extract(epoch from t.ready_at))::bigint::text
      from told t where t.ready_at is not null order by t.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_erasures_ready(smallint, date) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_erasures_ready(smallint, date) to app_user;
--> statement-breakpoint

-- 7. A person's own copy, as it stood, without what is shown to be somebody else's, and
--    with what is shown to be theirs on a customer others share.

-- Whether a number is this person's alone among everyone still known who has it.
create or replace function app.privacy_number_of(p_phone uuid, p_wa_id text, p_people uuid[])
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(app.privacy_whose(array(
           select p.contact_id from public.contact_phones p
            where p.id = p_phone or p.e164 = '+' || p_wa_id
               or p.e164 = (select l.e164 from public.contact_phones l where l.id = p_phone)),
           p_people) = 'asker', false)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_number_of(uuid, text, uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint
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
  -- What is shown to be another person's.
  v_others uuid[] := '{}';
  -- On a customer others share: what is shown to be the person's own, and what is not shown to be.
  -- With the second, on any customer, a chat or a call of a number somebody else has too.
  v_own uuid[] := '{}';
  v_unshown uuid[] := '{}';
  v_own_orders uuid[] := '{}';
  v_own_names text[] := '{}';
  -- Something that may be the person's is not in the copy, which its note says.
  v_left_out boolean;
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
                  'askedAt', l.created_at, 'approvedToDate', l.approved_to_date,
                  'cancelledAt', l.withdrawn_at, 'cancelReason', l.withdraw_reason) order by l.from_date, l.id), '[]'::jsonb)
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
  -- Whose each record is, by the data (PRIVACY_SHARED, packages/contracts/src/privacy/shared.ts).
  -- Nothing shown to be somebody else's is in the copy, on a customer of theirs alone too: what was
  -- another's before it was joined into this one. On a customer others share, only what is shown to
  -- be the person's own is, never what may be. For a lead whose customer has several people no one
  -- is named, so nothing is shown either way.
  if v_customer_wide then
    select coalesce(pg_catalog.array_agg(s.record_id) filter (where s.whose = 'other'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id) filter (where s.shared and s.whose = 'asker'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where (s.shared and s.whose in ('unclear', 'held'))
                                or (s.kind in ('chat', 'call') and s.whose = 'unclear')), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.shared and s.whose = 'asker' and s.kind = 'order'), '{}'::uuid[])
      into v_others, v_own, v_unshown, v_own_orders
      from (select x.kind, x.record_id, x.whose, not (x.account_id = any (v_accounts)) as shared
              from app.privacy_shared_records(
                     array(select distinct a from pg_catalog.unnest(v_accounts || v_people) a), v_contacts) x) s;
    -- The names that tell the person from the customers' other people.
    v_own_names := (select n.asker_names from app.privacy_telling(v_people, v_contacts) n);
  else
    select coalesce(pg_catalog.array_agg(s.record_id) filter (where s.whose = 'other'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.kind in ('chat', 'call') and s.whose = 'unclear'), '{}'::uuid[])
      into v_others, v_unshown
      from app.privacy_shared_records(v_accounts, v_contacts) s;
  end if;
  -- A paper a chat brought is no more shown to be theirs than the chat.
  v_unshown := v_unshown || array(select i.document_id from public.document_intakes i
                                   where i.thread_id = any (v_unshown) and i.document_id is not null);
  v_leads := array(select l from pg_catalog.unnest(v_leads) l where not (l = any (v_others))
                   union
                   select o.id from public.opportunities o where o.id = any (v_own) and o.entity_id = p_entity);
  -- A site is of no company itself: of the customers that deal with this one.
  v_sites := array(select x from pg_catalog.unnest(v_sites) x where not (x = any (v_others))
                   union
                   select c.id from public.customer_sites c
                     join public.account_entities ae
                       on ae.account_id = c.account_id and ae.entity_id = p_entity
                    where c.id = any (v_own));
  -- A chat by the person's number, unless somebody else has the number too.
  v_threads := array(select h.id from public.whatsapp_threads h
                      where h.entity_id = p_entity
                        and ((h.id = any (v_threads) and not (h.id = any (v_others || v_unshown))
                              and (not v_customer_wide or h.account_id = any (v_accounts || v_people)
                                   or app.privacy_number_of(h.contact_phone_id, h.wa_id, v_contacts)))
                             or h.id = any (v_own)));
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
                     where so.entity_id = p_entity
                       and (so.opportunity_id = any (v_leads) or so.id = any (v_own))
                       and not (so.id = any (v_others || v_unshown)));
  v_projects := array(select pj.id from public.projects pj
                       where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders));
  -- The calls: those of the leads but to another person's number, and those to the person's.
  v_calls := array(select k.id from public.calls k
                    where k.entity_id = p_entity and k.opportunity_id = any (v_leads)
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.contact_phone_id is not null
                                         and not (pc.contact_phone_id = any (v_phones)))
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.id = any (v_others || v_unshown))
                   union
                   select pc.call_id from public.provider_calls pc
                     left join public.opportunities o on o.id = pc.opportunity_id
                    where pc.entity_id = p_entity and pc.call_id is not null
                      and pc.contact_phone_id = any (v_phones)
                      and not (pc.id = any (v_others || v_unshown))
                      and (o.account_id = any (v_accounts || v_people)
                           or app.privacy_number_of(pc.contact_phone_id, null, v_contacts)));
  -- For a lead, one whose customer has several people names no one. What is on somebody else's
  -- enquiry is not in the copy either.
  v_left_out := pg_catalog.cardinality(v_unshown) > 0 or pg_catalog.cardinality(v_contacts) = 0
    or (v_customer_wide
        and (exists (select 1 from public.activities t
                      where t.entity_id = p_entity and t.type = 'note' and t.opportunity_id = any (v_others)
                        and t.account_id = any (v_accounts) and not (t.id = any (v_others)))
             or exists (select 1 from public.tasks t
                         where t.entity_id = p_entity and t.title is not null and t.opportunity_id = any (v_others)
                           and t.account_id = any (v_accounts) and not (t.id = any (v_others)))
             or exists (select 1 from public.whatsapp_threads h
                      where h.entity_id = p_entity and h.contact_phone_id = any (v_phones)
                        and h.wa_id is not null and not (h.id = any (v_threads)))
             or exists (select 1 from public.provider_calls pc
                         where pc.entity_id = p_entity and pc.contact_phone_id = any (v_phones)
                           and pc.call_id is not null and not (pc.call_id = any (v_calls)))));
  return jsonb_build_object(
    'leftOut', v_left_out,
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
                  where t.entity_id = p_entity and not (t.id = any (v_others || v_unshown))
                    and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                    and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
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
               where t.entity_id = p_entity and not (t.id = any (v_others || v_unshown))
                 and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                 and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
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
                           and (w.account_id = any (v_accounts) or w.id = any (v_own))
                           and not (w.id = any (v_others))),
    'serials', (select coalesce(jsonb_agg(jsonb_build_object(
                  'product', i.name, 'serialNo', s.serial_no, 'deliveredAt', s.delivered_at,
                  'warrantyUntil', s.warranty_until) order by s.delivered_at, s.id), '[]'::jsonb)
                  from public.serials s join public.items i on i.id = s.item_id
                 where v_customer_wide and s.entity_id = p_entity
                   and (s.account_id = any (v_accounts) or s.id = any (v_own))
                   and not (s.id = any (v_others))),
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
    -- one person (review 3: a signer may be another person of the customer), and on a customer
    -- others share, only one that bears the person's name and nobody else's there.
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'signer', g.signer_name, 'at', g.created_at) order by g.created_at, g.id),
                     '[]'::jsonb)
                     from public.project_signatures g
                    where g.entity_id = p_entity and g.project_id = any (v_projects)
                      and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                      and (app.person_name_key(g.signer_name) = any (v_own_names)
                           or not exists (select 1 from public.projects pj
                                           where pj.id = g.project_id
                                             and pj.sales_order_id = any (v_own_orders)))),
    -- Each paper asked for, each paper the person sent on their chats, each paper filed, and an
    -- identity paper by its kind and last four digits (for a lead, only when its customer has the
    -- one person). On a customer others share a project's identity paper may be anyone's, so only
    -- one filed for the customer itself and shown to be the person's is told. Never a file, and
    -- never a bank detail.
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
                     and not (d.id = any (v_others || v_unshown))
                     and (d.project_id = any (v_projects) or d.id = any (v_own)
                          or (v_customer_wide and d.account_id = any (v_accounts))))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'identity_paper',
                    'kind', case x.kind when 'pan' then 'PAN' else x.kind end, 'lastFour', x.last4,
                    'at', x.created_at) order by x.created_at, x.id), '[]'::jsonb)
                    from public.identity_documents x
                    join public.documents d on d.id = x.document_id and d.entity_id = x.entity_id
                   where x.entity_id = p_entity and x.kind <> 'bank_proof' and d.unfiled_at is null
                     and not (d.id = any (v_unshown))
                     and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                     and not (d.id = any (v_others))
                     and ((d.project_id = any (v_projects)
                           and not exists (select 1 from public.projects pj
                                            where pj.id = d.project_id
                                              and pj.sales_order_id = any (v_own_orders)))
                          or d.id = any (v_own)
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
