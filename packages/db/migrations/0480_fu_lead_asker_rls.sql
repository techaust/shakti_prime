-- The person who asked (opportunities.contact_id): one of the lead's own customer whenever it is
-- written, named by the intake where the number and the name say who it is, moved with a merge's
-- undoing and an erasure, and the first thing that says whose an enquiry is when a person asks to
-- be erased or for their copy (docs/runs/phase7/fu-lead-asker.md). No request role updates it.

-- 1. A lead names one of its own customer's people. One who is someone else's and one who does not
--    exist are refused alike.
create or replace function app.ensure_account_entity() returns trigger
language plpgsql security definer
set search_path = pg_catalog, public, app, pg_temp as $$
begin
  if not exists (select 1 from account_entities ae
                  where ae.account_id = new.account_id and ae.entity_id = new.entity_id) then
    raise exception 'account % has no relationship with entity %', new.account_id, new.entity_id
      using errcode = 'foreign_key_violation', constraint = 'opportunities_account_entity_check';
  end if;
  if new.site_id is not null and not exists (select 1 from customer_sites s
                  where s.id = new.site_id and s.account_id = new.account_id) then
    raise exception 'site % does not belong to account %', new.site_id, new.account_id
      using errcode = 'foreign_key_violation', constraint = 'opportunities_site_account_check';
  end if;
  -- The person is asked about when they or the customer change, not when only the site does: an
  -- erasure takes a person off their customer and leaves the lead it erased with them. The customer
  -- is held before the person, the order a merge and an erasure lock them in.
  if new.contact_id is not null
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id
          or new.account_id is distinct from old.account_id) then
    perform 1 from accounts a where a.id = new.account_id for key share;
    perform 1 from account_contacts ac
      where ac.account_id = new.account_id and ac.contact_id = new.contact_id
        for key share;
    if not found then
      raise exception 'contact % does not belong to account %', new.contact_id, new.account_id
        using errcode = 'foreign_key_violation', constraint = 'opportunities_contact_account_check';
    end if;
  end if;
  return new;
end
$$;
--> statement-breakpoint
drop trigger opportunities_account_entity on opportunities;
--> statement-breakpoint
create trigger opportunities_account_entity
  before insert or update of account_id, entity_id, site_id, contact_id
  on opportunities for each row execute function app.ensure_account_entity();
--> statement-breakpoint
-- Nor does a request part the two afterwards: it changes what a person is to a customer, never
-- which person or which customer. Only a merge, its undoing and an erasure move someone.
revoke update on account_contacts from app_user;
--> statement-breakpoint
grant update (role, updated_at, updated_by) on account_contacts to app_user;
--> statement-breakpoint

-- 2. An enquiry from an integration.
-- Who an enquiry on a known number is by, of the people of its customer; nothing where that would
-- be a guess. The records with the number and one name, on whichever customer, are one person.
--   One person has the number: them, unless a form gave somebody else's name (a son writes from his
--   father's phone). A record under the name of a customer who came with none contradicts no name.
--   Several have it: the one of this customer whose name the form gave.
-- Which of the answers that an erasure takes a lead holds, by their names as the contracts have them.
create or replace function app.lead_facts_held(p_lead uuid) returns text
  language sql stable set search_path = '' as $$
  select coalesce((select pg_catalog.concat_ws(',',
                            case when q.discom_consumer_no is not null then 'discomConsumerNo' end,
                            case when q.monthly_bill_rupees is not null then 'monthlyBillRupees' end)
                     from public.lead_qualifications q where q.opportunity_id = p_lead), '')
$$;
--> statement-breakpoint
revoke execute on function app.lead_facts_held(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.lead_facts_held(uuid) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.ingest_person(p_account uuid, p_contact uuid, p_phone uuid,
                                             p_named text, p_unnamed text[]) returns uuid
  language sql stable set search_path = '' as $$
  with holder as (
    select c.id, app.person_name_key(c.name) as key
      from public.contact_phones cp
      join public.contacts c on c.id = cp.contact_id and c.archived_at is null and c.name <> ''
     where cp.e164 = (select l.e164 from public.contact_phones l where l.id = p_phone)),
  told as (
    select pg_catalog.count(distinct case when h.key = '' then h.id::text else h.key end) = 1 as alone
      from holder h)
  select h.id
    from holder h
    join public.account_contacts ac on ac.contact_id = h.id and ac.account_id = p_account
    cross join told t
   where (t.alone and (coalesce(p_named, '') = '' or h.key = p_named or h.key = ''
                       or h.key = any (p_unnamed)))
      or (not t.alone and p_named <> '' and h.key = p_named)
   order by (h.id = p_contact) desc, h.id
   limit 1
$$;
--> statement-breakpoint
revoke execute on function app.ingest_person(uuid, uuid, uuid, text, text[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint
-- It answers the person too, so it is made anew with the rights it had.
drop function app.ingest_lead_write(smallint, jsonb);
--> statement-breakpoint
create function app.ingest_lead_write(p_entity smallint, p jsonb)
  returns table (outcome text, opportunity_id uuid, account_id uuid, contact_id uuid,
                 contact_phone_id uuid, owner_id uuid, team_id uuid, inbox_item_id uuid,
                 consent_ids uuid[], site_district text, pipeline_key text, source_code text,
                 person_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_actor uuid := app.user_id();
  v_mode text := p ->> 'mode';
  v_channel text := p ->> 'channel';
  v_lead uuid;
  v_account uuid := (p ->> 'accountId')::uuid;
  v_contact uuid := (p ->> 'contactId')::uuid;
  v_phone_id uuid := (p ->> 'contactPhoneId')::uuid;
  v_owner uuid := (p ->> 'ownerId')::uuid;
  v_team uuid;
  v_pipeline uuid;
  v_pipeline_key text;
  v_segment text;
  v_stage uuid;
  v_source uuid;
  v_source_code text;
  v_ingest_source uuid := (p ->> 'sourceId')::uuid;
  v_site uuid;
  v_district text;
  v_item uuid;
  v_consents uuid[] := '{}'::uuid[];
  v_consent uuid;
  v_consent_channel text;
  v_q jsonb := coalesce(p -> 'qualification', '{}'::jsonb);
  v_existing boolean := (p ->> 'accountId') is not null;
  v_given timestamptz;
  -- The name a form gave; a WhatsApp profile name is a nickname, so there the number decides.
  v_named text := case when p ->> 'channel' in ('website', 'meta_ads', 'google_ads')
                       then app.person_name_key(p #>> '{contact,name}') end;
  -- What a customer who came without a name is called until staff change it.
  v_unnamed text[] := array(select app.person_name_key(n)
                              from jsonb_array_elements_text(coalesce(p -> 'unnamedNames', '[]'::jsonb)) n);
  v_person uuid;
  -- Of an enquiry nobody can be named for: `other` when the name given is nobody's of the customer
  -- with the number, `unknown` when several people have it and none was told.
  v_asker text;
  -- The answers of a form that were on the lead before this enquiry (app.privacy_answers_since()).
  v_facts_before text;
begin
  perform app.require_ingest(p_entity);
  if v_mode is null or v_mode not in ('attach', 'create') then
    raise exception 'an ingest write is an attach or a create' using errcode = 'check_violation';
  end if;
  -- Only the channels a lead comes by from an integration; a walk-in, a referral, an import or
  -- manual entry is a person's, through crm.lead.create.
  if v_channel is null
     or v_channel not in ('meta_ads', 'google_ads', 'website', 'whatsapp', 'ivr', 'missed_call') then
    raise exception 'channel % is not an integration''s', v_channel using errcode = 'check_violation';
  end if;
  select ls.id, ls.code into v_source, v_source_code
    from public.lead_sources ls
   where ls.code = v_channel and ls.is_active and ls.archived_at is null;
  if v_source is null then
    raise exception 'channel % has no lead source', v_channel using errcode = 'check_violation';
  end if;

  -- The customer is held before its leads and people, the order a merge and an erasure lock them in.
  if v_account is not null then
    perform 1 from public.accounts a where a.id = v_account for key share;
  end if;

  if v_mode = 'attach' then
    select o.id, o.account_id, o.owner_id, o.team_id, pl.key
      into v_lead, v_account, v_owner, v_team, v_pipeline_key
      from public.opportunities o
      join public.pipelines pl on pl.id = o.pipeline_id
     where o.id = (p ->> 'leadId')::uuid
       and o.entity_id = p_entity
       and o.archived_at is null
       and o.state in ('open', 'nurture')
       for update of o;
    if v_lead is null then
      raise exception 'the lead to attach to is not open in the company'
        using errcode = 'no_data_found';
    end if;
    if not exists (select 1
                     from public.account_contacts ac
                     join public.contact_phones cp on cp.contact_id = ac.contact_id
                    where ac.account_id = v_account and ac.contact_id = v_contact
                      and cp.id = v_phone_id) then
      raise exception 'the contact is not the lead''s customer''s' using errcode = 'check_violation';
    end if;
    v_person := app.ingest_person(v_account, v_contact, v_phone_id, v_named, v_unnamed);
    v_facts_before := app.lead_facts_held(v_lead);
  else
    -- The lead's pipeline (app.ingest_pipeline()) and its first live open stage, held until the
    -- lead is written.
    select ip.pipeline_id, ip.pipeline_key, ip.segment into v_pipeline, v_pipeline_key, v_segment
      from app.ingest_pipeline(p_entity, v_ingest_source, p ->> 'pipelineKey') ip;
    if v_pipeline is null then
      raise exception 'the pipeline is not offered in the company'
        using errcode = 'check_violation', hint = 'lead_pipeline_missing';
    end if;
    select st.id into v_stage
      from public.pipeline_stages st
     where st.pipeline_id = v_pipeline and st.kind = 'open' and st.archived_at is null
     order by st.position
     limit 1
       for share;
    if v_stage is null then
      raise exception 'the pipeline has no open stage'
        using errcode = 'check_violation', hint = 'lead_pipeline_missing';
    end if;
    -- The owner works on leads in the company, and their team there is the lead's; with nobody
    -- to take it, the lead waits unassigned for whoever reads the company's leads.
    if v_owner is not null then
      perform pg_catalog.pg_advisory_xact_lock_shared(
        pg_catalog.hashtextextended('team-of:' || p_entity::text || ':' || v_owner::text, 0));
      select uer.team_id into v_team
        from public.user_entity_roles uer
        join public.role_permissions rp on rp.role_id = uer.role_id
                                       and rp.permission_key = 'crm.lead.write'
        join public.users u on u.id = uer.user_id and u.status = 'active'
       where uer.user_id = v_owner and uer.entity_id = p_entity;
      if not found then
        raise exception 'the owner does not work on leads in the company'
          using errcode = 'check_violation', hint = 'assignee_not_eligible';
      end if;
    end if;

    if v_existing then
      if not exists (select 1
                       from public.account_entities ae
                       join public.accounts a on a.id = ae.account_id and a.archived_at is null
                       join public.account_contacts ac on ac.account_id = ae.account_id
                       join public.contact_phones cp on cp.contact_id = ac.contact_id
                      where ae.account_id = v_account and ae.entity_id = p_entity
                        and ac.contact_id = v_contact and cp.id = v_phone_id) then
        raise exception 'the customer is not the company''s' using errcode = 'check_violation';
      end if;
      v_person := app.ingest_person(v_account, v_contact, v_phone_id, v_named, v_unnamed);
    else
      v_account := app.new_uuid7();
      v_contact := app.new_uuid7();
      v_phone_id := app.new_uuid7();
      insert into public.accounts (id, type, name, created_by)
        values (v_account, p ->> 'accountType', p #>> '{contact,name}', v_actor);
      insert into public.account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (app.new_uuid7(), v_account, p_entity, v_owner, v_team, v_actor);
      insert into public.contacts (id, name, preferred_language, created_by)
        values (v_contact, p #>> '{contact,name}',
                coalesce(p #>> '{contact,preferredLanguage}', 'hinglish'), v_actor);
      insert into public.account_contacts (account_id, contact_id, role, created_by)
        values (v_account, v_contact, 'owner', v_actor);
      insert into public.contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
        values (v_phone_id, v_contact, p #>> '{contact,phone}', true, true, v_actor);
      v_person := v_contact;
    end if;

    if jsonb_typeof(p -> 'site') = 'object' then
      v_site := app.new_uuid7();
      insert into public.customer_sites (id, account_id, type, village, pin, created_by)
        values (v_site, v_account, p #>> '{site,type}', p #>> '{site,village}',
                p #>> '{site,pin}', v_actor)
        returning district into v_district;
    end if;

    v_lead := app.new_uuid7();
    insert into public.opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                                      owner_id, team_id, source_id, contact_id, campaign_json, created_by)
      values (v_lead, p_entity, v_account, v_site, v_pipeline, v_stage, v_owner, v_team, v_source,
              v_person, coalesce(p -> 'attribution', '{}'::jsonb), v_actor);
  end if;

  -- The consent the form recorded, one row per channel, given when the person ticked it.
  if jsonb_typeof(p -> 'consent') = 'object' then
    v_given := least((p #>> '{consent,givenAt}')::timestamptz, pg_catalog.now());
    for v_consent_channel in select jsonb_array_elements_text(p #> '{consent,channels}') loop
      v_consent := app.new_uuid7();
      insert into public.consents (id, contact_id, channel, purpose, source, text_version, given_at,
                                   created_by)
        values (v_consent, coalesce(v_person, v_contact), v_consent_channel, p #>> '{consent,purpose}', 'web_form',
                p #>> '{consent,textVersion}', v_given, v_actor);
      v_consents := v_consents || v_consent;
    end loop;
  end if;

  -- The facts the form answered; on a lead that already has some, only those it lacks.
  if v_q <> '{}'::jsonb then
    insert into public.lead_qualifications as lq (opportunity_id, entity_id, pump_depth_ft,
        required_hp, monthly_bill_rupees, roof_area_sq_ft, sanctioned_load_kw, discom_consumer_no,
        updated_by)
      values (v_lead, p_entity, (v_q ->> 'pumpDepthFt')::integer, (v_q ->> 'requiredHp')::numeric,
              (v_q ->> 'monthlyBillRupees')::numeric, (v_q ->> 'roofAreaSqFt')::integer,
              (v_q ->> 'sanctionedLoadKw')::numeric, v_q ->> 'discomConsumerNo', v_actor)
      on conflict on constraint lead_qualifications_pkey do update
        set pump_depth_ft = coalesce(lq.pump_depth_ft, excluded.pump_depth_ft),
            required_hp = coalesce(lq.required_hp, excluded.required_hp),
            monthly_bill_rupees = coalesce(lq.monthly_bill_rupees, excluded.monthly_bill_rupees),
            roof_area_sq_ft = coalesce(lq.roof_area_sq_ft, excluded.roof_area_sq_ft),
            sanctioned_load_kw = coalesce(lq.sanctioned_load_kw, excluded.sanctioned_load_kw),
            discom_consumer_no = coalesce(lq.discom_consumer_no, excluded.discom_consumer_no),
            updated_by = excluded.updated_by;
  end if;

  -- What an enquiry on a known number brings when nobody can be named says so on its entry, with the
  -- number it came on: it is not the lead's person's (app.privacy_asked_since()). A call or a chat
  -- that adds nothing of its own to a lead there says nothing.
  v_asker := case when v_person is not null then null
                  when v_named <> '' then 'other'
                  when v_mode = 'create' or p ->> 'message' is not null
                       or (jsonb_typeof(v_q) = 'object' and v_q <> '{}'::jsonb)
                       or pg_catalog.cardinality(v_consents) > 0 then 'unknown' end;

  -- The timeline: the lead made or the enquiry repeated, each consent, the name given when it is
  -- nobody's here, and the form's message.
  insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                 actor_principal_id, payload_json)
    values (app.new_uuid7(), p_entity, v_lead, v_account,
            case v_mode when 'attach' then 'enquiry_repeated' else 'lead_created' end, v_actor,
            case v_mode
              when 'attach' then pg_catalog.jsonb_build_object(
                'pipelineKey', v_pipeline_key, 'sourceCode', v_source_code,
                'consent', pg_catalog.cardinality(v_consents) > 0,
                -- `none`, or an entry that says nothing of it.
                'factsBefore', coalesce(nullif(v_facts_before, ''), 'none'))
              else pg_catalog.jsonb_build_object(
                'pipelineKey', v_pipeline_key, 'sourceCode', v_source_code,
                'existingAccount', v_existing)
            end
            -- Who asked, by id, wherever the customer was known before: a join and its undoing may
            -- take the person off the lead, and the entry still says whose it was.
            || case when v_person is null or not (v_existing or v_mode = 'attach') then '{}'::jsonb
                    else pg_catalog.jsonb_build_object('contactId', v_person) end
            || case when v_asker is null then '{}'::jsonb
                    else pg_catalog.jsonb_build_object('asker', v_asker, 'askedOn', v_phone_id) end);
  insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                 actor_principal_id, payload_json)
    select app.new_uuid7(), p_entity, null, v_account, 'consent_recorded', v_actor,
           pg_catalog.jsonb_build_object('consentId', c.id, 'channel', c.channel,
                                         'purpose', c.purpose, 'source', c.source)
      from public.consents c
     where c.id = any (v_consents);
  -- A note, so it goes as every note does: with its lead, its customer or an erasure.
  if v_asker = 'other' then
    insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                   actor_principal_id, payload_json, body)
      values (app.new_uuid7(), p_entity, v_lead, v_account, 'note', v_actor,
              '{"nameGiven": true}'::jsonb, p #>> '{contact,name}');
  end if;
  if p ->> 'message' is not null then
    insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                   actor_principal_id, body)
      values (app.new_uuid7(), p_entity, v_lead, v_account, 'note', v_actor, p ->> 'message');
  end if;

  -- The website key the lead came with, stamped as used.
  if p ->> 'ingestKeyId' is not null then
    update public.ingest_keys k
       set last_used_at = pg_catalog.now()
     where k.id = (p ->> 'ingestKeyId')::uuid and k.entity_id = p_entity and k.revoked_at is null;
  end if;

  if v_mode = 'create' and v_owner is not null
     and coalesce((p ->> 'routeWork')::boolean, false) then
    v_item := app.new_uuid7();
    insert into public.inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type,
                                    subject_id, state, segment, created_by)
      values (v_item, p_entity, 'routed_work', v_owner, v_team, 'opportunity', v_lead, 'open',
              v_segment, v_actor);
  end if;

  return query
    select case v_mode when 'attach' then 'attached' else 'created' end, v_lead, v_account,
           v_contact, v_phone_id, v_owner, v_team, v_item, v_consents, v_district,
           v_pipeline_key, v_source_code, v_person;
end
$$;
--> statement-breakpoint
revoke execute on function app.ingest_lead_write(smallint, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.ingest_lead_write(smallint, jsonb) to app_user;
--> statement-breakpoint

-- 3. The undoing of a merge.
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

  -- The people before their leads, as in app.merge_customers(): a lead names one of its own
  -- customer's people (app.ensure_account_entity()).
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

  with moved as (
    update public.opportunities
       set account_id = m.merged_account_id, updated_by = v_actor
     where account_id = m.kept_account_id and id = any (v_leads)
    returning id)
  select coalesce(jsonb_agg(moved.id order by moved.id), '[]'::jsonb)
    into v_back_leads from moved;

  -- A lead that stays, made since by a person who goes back, names nobody.
  update public.opportunities o
     set contact_id = null, updated_by = v_actor
   where o.account_id = m.kept_account_id
     and o.contact_id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_contacts) x);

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

-- 4. Whose each record of a customer with several people is, the erasure of one of them and their
--    copy: the erasure's own text of each function, with the lines about who asked. A record of an
--    enquiry from after another person asked on it, or somebody nobody can name, is `asked`: left out
--    of a copy, and asked about at an erasure, on a customer that is one person's alone too.
-- Who asked on these enquiries, and who was said to: the one place that says it, for the erasure, the
-- copy, the case and the lead's page alike. Read as the caller reads the history; what they may not
-- read answers nothing. One row for each thing an enquiry's history says:
--   asked     its entry names the person;
--   other     its entry says that the name given is nobody's of the customer (`asked_on`: the number);
--   unknown   its entry says that nobody could be told;
--   answered  one of those two, once somebody who works the lead has said who that was;
--   named     somebody said that this person asked on the lead;
--   before    whom the lead named until then.
-- An entry is answered only by a `person_set` that says so itself (`answers`: the entries' ids,
-- app.set_lead_person()) and that changed whom the lead names. One that says nothing of it, as those
-- written before it did, answers none: the words stay somebody else's, and are asked about.
-- `since`: from when that person's words may stand on the enquiry; one said to be somebody's may hold
-- them from its start.
create or replace function app.lead_asked(p_leads uuid[])
  returns table (entry_id uuid, opportunity_id uuid, how text, person uuid, asked_on uuid,
                 at timestamptz, since timestamptz)
  language sql stable set search_path = '' as $$
  with entry as materialized (
    select a.id, a.opportunity_id, a.created_at, a.type, a.payload_json as said
      from public.activities a
     where a.opportunity_id = any (p_leads) and a.type in ('lead_created', 'enquiry_repeated', 'person_set')),
  who as materialized (
    select e.id, e.opportunity_id, e.created_at, (e.said ->> 'contactId')::uuid as person,
           (e.said ->> 'personBefore')::uuid as before, pg_catalog.string_to_array(e.said ->> 'answers', ',') as answers,
           coalesce((select o.created_at from public.opportunities o where o.id = e.opportunity_id),
                    '-infinity'::timestamptz) as started
      from entry e
     where e.type = 'person_set' and e.said ->> 'contactId' is distinct from e.said ->> 'personBefore')
  select e.id, e.opportunity_id,
         case when e.said ? 'contactId' then 'asked' when w.person is not null then 'answered'
              when e.said ->> 'asker' = 'other' then 'other' else 'unknown' end,
         coalesce((e.said ->> 'contactId')::uuid, w.person), (e.said ->> 'askedOn')::uuid, e.created_at, e.created_at
    from entry e
    left join lateral (
      select x.person from who x
       where not (e.said ? 'contactId') and x.opportunity_id = e.opportunity_id and e.id::text = any (x.answers)
       order by x.created_at desc, x.id desc limit 1) w on true
   where e.type <> 'person_set' and e.said ?| array['contactId', 'asker']
  union all
  select w.id, w.opportunity_id, 'named', w.person, null, w.created_at, w.started from who w
  union all
  select w.id, w.opportunity_id, 'before', w.before, null, w.created_at, w.started
    from who w where w.before is not null
$$;
--> statement-breakpoint
revoke execute on function app.lead_asked(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.lead_asked(uuid[]) to app_user, app_reader;
--> statement-breakpoint
-- Whether an enquiry names somebody who stays when these people are erased: it is theirs, and never
-- goes whole with another who asked on it.
create or replace function app.privacy_lead_of_other(p_lead uuid, p_people uuid[]) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.opportunities o join public.contacts c on c.id = o.contact_id
                  where o.id = p_lead and c.name <> '' and not (c.id = any (p_people)))
$$;
--> statement-breakpoint
revoke execute on function app.privacy_lead_of_other(uuid, uuid[]) from public, readonly_reporter, app_user;
--> statement-breakpoint
-- Of the answers an erasure takes, those written on the enquiry since: what it holds, without what
-- the entry of that moment says it held before (`factsBefore`). An entry that says nothing of it, as
-- those written before it did, leaves all of them to be asked about. Read as the caller reads.
create or replace function app.privacy_facts_since(p_lead uuid, p_since timestamptz) returns text[]
  language sql stable set search_path = '' as $$
  select array(
    select f from public.lead_qualifications q
      cross join lateral pg_catalog.unnest(pg_catalog.string_to_array(app.lead_facts_held(q.opportunity_id), ',')) f
     where q.opportunity_id = p_lead and q.updated_at >= p_since
       and not exists (select 1 from public.activities e
                        where e.opportunity_id = p_lead and e.type = 'enquiry_repeated' and e.created_at = p_since
                          and f = any (pg_catalog.string_to_array(e.payload_json ->> 'factsBefore', ',')))
     order by f)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_facts_since(uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_facts_since(uuid, timestamptz) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.privacy_answered_since(p_lead uuid, p_since timestamptz) returns boolean
  language sql stable set search_path = '' as $$
  select pg_catalog.cardinality(app.privacy_facts_since(p_lead, p_since)) > 0
      or exists (select 1 from public.sizings z
                  where z.opportunity_id = p_lead and z.created_at >= p_since and z.inputs_json <> '{}'::jsonb)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_answered_since(uuid, timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint
-- What this person, or somebody on a number of theirs whom nobody could name, asked on an enquiry of
-- a customer they are not on: one a join brought them to and its undoing took them from again, or
-- one whose person has the same number. The words written on it since, its answers and its site are
-- asked about as they stand, in the shape of app.privacy_erasure_items(), and the enquiry itself
-- only where it names nobody who stays; `asked_since` tells each, for the copy. p_accounts: the
-- customers looked at already (app.privacy_shared_records()).
create or replace function app.privacy_asked_elsewhere(p_accounts uuid[], p_people uuid[])
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean)
  language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  t record;
  v_held uuid[];
  v_near uuid[];
begin
  v_held := array(select p.id from public.contact_phones p
                   where p.e164 in (select m.e164 from public.contact_phones m where m.contact_id = any (p_people)));
  v_near := array(
    with recursive parted(id) as (
      select a from pg_catalog.unnest(p_accounts) a
      union select ac.account_id from public.account_contacts ac where ac.contact_id = any (p_people)
      union
      select case when cm.kept_account_id = x.id then cm.merged_account_id else cm.kept_account_id end
        from parted x
        join public.customer_merges cm
          on x.id in (cm.kept_account_id, cm.merged_account_id) and cm.undone_at is not null)
    select x.id from parted x
    union
    select ac.account_id from public.contact_phones p
      join public.account_contacts ac on ac.contact_id = p.contact_id where p.id = any (v_held));
  v_near := array(select n from pg_catalog.unnest(v_near) n where not (n = any (p_accounts)));
  if pg_catalog.cardinality(v_near) = 0 then
    return;
  end if;
  select * into t from app.privacy_telling(v_near, p_people);
  return query
  with asked as materialized (
    select x.opportunity_id as id, pg_catalog.min(x.since) as since
      from app.lead_asked(array(select o.id from public.opportunities o where o.account_id = any (v_near))) x
     where x.person = any (p_people)
        or (x.how in ('other', 'unknown') and x.asked_on = any (v_held))
     group by x.opportunity_id),
  enquiry as materialized (
    select o.id, o.entity_id, o.created_at, o.site_id, x.since, app.privacy_lead_of_other(o.id, p_people) as of_other
      from asked x join public.opportunities o on o.id = x.id
     where o.anonymised_at is null and not coalesce(o.contact_id = any (p_people), false))
  select 'asked_since'::text, e.id, e.entity_id, e.since, false from enquiry e
  union all
  select 'lead', e.id, e.entity_id, e.created_at, false from enquiry e where not e.of_other
  union all
  select 'answers', e.id, e.entity_id, e.since, false
    from enquiry e where e.of_other and app.privacy_answered_since(e.id, e.since)
  union all
  -- A place given with it, unless other work stands at it.
  select 'site', s.id, null, s.created_at,
         app.privacy_words_name(pg_catalog.concat_ws(' ', s.address, s.village),
                                t.asker_names, t.asker_numbers, t.other_names)
    from public.customer_sites s
   where exists (select 1 from enquiry e where e.site_id = s.id and s.created_at >= e.since)
     and (s.address is not null or s.village is not null or s.pin is not null
          or s.lat is not null or s.technical_json <> '{}'::jsonb)
     and not exists (select 1 from public.opportunities o
                      where o.site_id = s.id and o.id not in (select e.id from enquiry e))
     and not exists (select 1 from public.sales_orders so where so.site_id = s.id and so.state <> 'cancelled')
     and not exists (select 1 from public.projects pj where pj.site_id = s.id)
     and not exists (select 1 from public.warranty_claims w where w.site_id = s.id)
  union all
  select 'note', a.id, a.entity_id, a.created_at,
         app.privacy_words_name(a.body, t.asker_names, t.asker_numbers, t.other_names)
    from asked x join public.activities a on a.opportunity_id = x.id and a.type = 'note' and a.created_at >= x.since
  union all
  select 'task', k.id, k.entity_id, k.created_at,
         app.privacy_words_name(k.title, t.asker_names, t.asker_numbers, t.other_names)
    from asked x join public.tasks k on k.opportunity_id = x.id and k.title is not null and k.created_at >= x.since
  union all
  select 'enquiry_note', i.id, i.entity_id, i.created_at,
         app.privacy_words_name(i.note, t.asker_names, t.asker_numbers, t.other_names)
    from asked x join public.inbox_items i on i.subject_id = x.id and i.note is not null and i.created_at >= x.since;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_asked_elsewhere(uuid[], uuid[])
  from public, readonly_reporter, app_user;
--> statement-breakpoint
-- Whether a record of an enquiry is from after somebody else asked on it (p_since: the time by the
-- enquiry's id, as app.privacy_shared_records() tells it).
create or replace function app.privacy_asked_then(p_since jsonb, p_lead uuid, p_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(p_at >= (p_since ->> p_lead::text)::timestamptz, false)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_asked_then(jsonb, uuid, timestamptz)
  from public, readonly_reporter, app_user;
--> statement-breakpoint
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
  -- An enquiry: of the person it names, and where it names none, of the customer it was made for,
  -- then of the person saved in the same step.
  lead_shown as materialized (
    select o.id, o.entity_id, o.account_id, o.created_at, o.contact_id,
           case when o.id = any (v_theirs) then 'asker' when o.id = any (v_kept) then null else coalesce(
             case when o.contact_id is not null then app.privacy_whose(array[o.contact_id], p_people) end,
             app.privacy_whose_then(
               app.customer_of_record(o.account_id, 'leads', o.id), o.created_at, p_people, v_since),
             app.privacy_whose(array(
               select ac.contact_id from public.account_contacts ac
                where ac.account_id = any (p_accounts) and ac.created_at = o.created_at), p_people)) end as w
      from public.opportunities o where o.account_id = any (p_accounts)),
  -- Who asked on an enquiry, and from when their words may stand on it (app.lead_asked()): read once
  -- for all the customer's.
  asked as materialized (
    select x.opportunity_id, x.since, x.how in ('other', 'unknown') as unnamed,
           app.privacy_whose(array[x.person], p_people) as w
      from app.lead_asked(array(select o.id from public.opportunities o where o.account_id = any (p_accounts))) x),
  -- One that names none and that a chat or a call of someone else is on since is no longer shown to
  -- be anyone's alone: a chat goes on the customer's newest enquiry, whoever wrote it, so it says
  -- nothing against a name (before). One that another person asked again on, or somebody nobody can
  -- name, whether or not they are on the customer now, is asked about from then on (since).
  lead_told as materialized (
    select l.*,
           case when l.contact_id is null and exists (
                  select 1 from chat x where x.opportunity_id = l.id
                     and x.by_phone = case l.w when 'asker' then 'other' when 'other' then 'asker' end
                  union all
                  select 1 from call x where x.opportunity_id = l.id
                     and x.by_phone = case l.w when 'asker' then 'other' when 'other' then 'asker' end)
                then null else l.w end as before,
           (select pg_catalog.min(x.since) from asked x
             where x.opportunity_id = l.id
               and (x.unnamed
                    or x.w = case l.w when 'asker' then 'other' when 'other' then 'asker' end)) as since
      from lead_shown l),
  lead as materialized (
    select l.id, l.entity_id, l.account_id, l.created_at, l.before, l.since,
           case when l.since is null then l.before end as w
      from lead_told l),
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
             (select case when o.created_at >= l.since then 'asked' else l.before end
                from lead l where l.id = o.opportunity_id),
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
    select 'lead' as kind, l.id, l.entity_id, l.account_id, l.created_at as at,
           case when l.since is not null then 'asked' else l.w end as w, null::text as words
      from lead l
      join public.opportunities o on o.id = l.id where o.anonymised_at is null or l.w = 'other'
    union all
    -- What was answered on one since, where it is somebody's who stays and never goes whole.
    select 'answers', l.id, l.entity_id, l.account_id, l.since, 'asked', null
      from lead l
     where l.since is not null and app.privacy_lead_of_other(l.id, p_people)
       and app.privacy_answered_since(l.id, l.since)
    union all
    select 'site', s.id, null, s.account_id, case when s.changed then s.updated_at else s.created_at end,
           -- Written over since the erasure, it may name the person by now, whoever's it was.
           case when exists (select 1 from public.opportunities x join lead l on l.id = x.id
                              where x.site_id = s.id and s.created_at >= l.since) then 'asked'
                when s.changed then null
                when s.w = 'other' then 'other' when s.held then 'held'
                when s.w = 'asker' and s.others_lead then null else s.w end, s.words
      from site s
    union all
    select 'note', a.id, a.entity_id, a.account_id, a.created_at,
           case when a.created_at >= (select l.since from lead l where l.id = a.opportunity_id)
                then 'asked' else coalesce(app.privacy_whose_then(
                      app.customer_of_record(a.account_id, 'activities', a.id), a.created_at, p_people, v_since),
                    (select l.before from lead l where l.id = a.opportunity_id)) end, a.body
      from public.activities a where a.account_id = any (p_accounts) and a.type = 'note'
    union all
    select 'task', k.id, k.entity_id, k.account_id, k.created_at,
           case when k.created_at >= (select l.since from lead l where l.id = k.opportunity_id)
                then 'asked' else coalesce(app.privacy_whose_then(
                      app.customer_of_record(k.account_id, 'tasks', k.id), k.created_at, p_people, v_since),
                    (select l.before from lead l where l.id = k.opportunity_id)) end, k.title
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
           case when i.created_at >= l.since then 'asked' else coalesce(l.before, app.privacy_whose_then(
             app.customer_of_record(i.subject_id, 'inboxItems', i.id), i.created_at, p_people, v_since)) end, i.note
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
  -- From when what stands on an enquiry is asked about, for the copy.
  select 'asked_since', l.id, l.entity_id, l.account_id, l.since, 'asked', false
    from lead l where l.since is not null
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
create or replace function app.privacy_asked_kinds() returns text[]
  language sql immutable set search_path = '' as $$
  select array['customer', 'lead', 'answers', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call',
               'enquiry_note']
$$;
--> statement-breakpoint
create or replace function app.privacy_item_said(p_request uuid, p_kind text, p_id uuid) returns text
  language sql stable set search_path = '' as $$
  select pg_catalog.md5(pg_catalog.concat_ws('|', p_request, p_id, case p_kind
    when 'customer' then (select pg_catalog.jsonb_build_array(a.name, a.gstin) from public.accounts a where a.id = p_id)
    when 'lead' then (select pg_catalog.jsonb_build_array(o.campaign_json, o.site_id, q.discom_consumer_no, q.monthly_bill_rupees)
                        from public.opportunities o
                        left join public.lead_qualifications q on q.opportunity_id = o.id where o.id = p_id)
    -- With who has asked, which says since when an answer is asked about.
    when 'answers' then (select pg_catalog.jsonb_build_array(
                                  (select pg_catalog.jsonb_build_array(q.discom_consumer_no, q.monthly_bill_rupees)
                                     from public.lead_qualifications q where q.opportunity_id = p_id),
                                  (select pg_catalog.jsonb_agg(z.id order by z.id) from public.sizings z
                                    where z.opportunity_id = p_id and z.inputs_json <> '{}'::jsonb),
                                  (select pg_catalog.jsonb_agg(x.entry_id order by x.entry_id, x.how)
                                     from app.lead_asked(array[p_id]) x)))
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
-- It tells one thing more, so it is made anew with the rights it had.
drop function app.privacy_erasure_items(smallint, uuid);
--> statement-breakpoint
-- `archives`: an enquiry that names or named the person and that, chosen to be kept, has nobody left
-- to call, so it is archived with its customer (app.erase_privacy_subject()).
create function app.privacy_erasure_items(p_entity smallint, p_request uuid)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean,
                 choice text, uploaded_by uuid, joined_into uuid, whose text, order_id uuid,
                 order_no text, said text, archives boolean, version text)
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
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker,
             case s.whose when 'asked' then 'unclear' else s.whose end
        from app.privacy_shared_records(v.person_accounts, v.people, v.before) s
       where s.whose in ('unclear', 'asker', 'asked')
         -- An enquiry of somebody who stays never goes whole: what stands on it since does.
         and not (s.kind = 'lead' and s.whose = 'asked' and app.privacy_lead_of_other(s.record_id, v.people))
      union all
      -- On a customer that is theirs alone, everything, but what somebody else asked there.
      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker,
             case when s.whose = 'asked' and s.kind = any (app.privacy_asked_kinds()) then 'unclear'
                  else 'asker' end
        from app.privacy_shared_records(v.full_accounts, v.people, v.before) s
       where s.kind <> 'customer'
         and (s.kind <> 'lead' or exists (select 1 from public.opportunities o
                                           where o.id = s.record_id and o.anonymised_at is null))
         and not (s.kind = 'lead' and s.whose = 'asked' and app.privacy_lead_of_other(s.record_id, v.people))
      union all
      select 'customer', a.id, null, a.created_at, false, 'asker'
        from public.accounts a where a.id = any (v.full_accounts) and a.name <> ''
      union all
      -- On any other, what they or somebody on a number of theirs asked there.
      select e.kind, e.record_id, e.entity_id, e.at, e.names_asker, 'unclear'
        from app.privacy_asked_elsewhere(v.full_accounts || v.person_accounts, v.people) e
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
      select l.*, case when l.whose = 'unclear' then app.privacy_item_said(p_request, l.kind, l.record_id) end as said,
             l.kind = 'lead' and l.whose = 'unclear'
               and exists (select 1 from public.opportunities o
                            where o.id = l.record_id and o.account_id = any (v.full_accounts)) as archives
        from listed l)
    select l.kind, l.record_id, l.entity_id, l.at,
           -- An enquiry's words name nobody: it says whose it is itself.
           l.names_asker or (l.kind = 'lead' and exists (
             select 1 from public.opportunities o where o.id = l.record_id and o.contact_id = any (v.people))),
           i.choice,
           case l.kind when 'upload' then (select f.created_by from public.files f where f.id = l.record_id) end,
           case l.kind when 'customer' then
             (select a from pg_catalog.unnest(v.person_accounts) a
               where l.record_id = any (app.joined_customers(array[a]))
                 and not exists (select 1 from public.customer_merges cm
                                  where cm.merged_account_id = a and cm.undone_at is null)
               order by a limit 1) end,
           l.whose, l.order_id, so.so_no, l.said, l.archives,
           pg_catalog.md5(pg_catalog.string_agg(
             pg_catalog.concat_ws(':', l.kind, l.record_id, l.whose, l.order_id, l.said, l.archives), ' ')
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
  -- The customers whose audit rows and imports go by their words, not whole.
  v_by_words uuid[];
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
  -- The answers chosen to go from an enquiry of somebody who stays: [{lead, since, facts}].
  v_answers jsonb;
  v_answer_sizings uuid[];
  -- The enquiries that named the person and were chosen to stay: somebody else asked on them too.
  v_kept_named uuid[];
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

  -- A request by lead is about its customer: with several people on it, it would take them all,
  -- whoever the lead names.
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
                             where x.value ->> 'choice' = 'keep' and x.value ->> 'kind' <> 'answers')
    -- What was kept before stays kept, unless it was asked about again and chosen to go.
    || array(select k from pg_catalog.unnest(app.privacy_ids(v_before, 'kept')) k
              where not exists (select 1 from pg_catalog.jsonb_array_elements(v_told_all) x
                                 where (x.value ->> 'record_id')::uuid = k and x.value ->> 'choice' = 'erase'));
  -- On a customer of their own, what somebody else asked and was chosen to stay does.
  v_full_leads := array(select l from pg_catalog.unnest(v_full_leads) l where not (l = any (v_kept_by_choice)));
  v_by_words := v_person_only || array(select o.account_id from public.opportunities o
                                        where o.id = any (v_kept_by_choice) and o.account_id = any (v_full));
  v_theirs := app.privacy_ids(v_before, 'theirs');
  v_kept_named := app.privacy_ids(v_before, 'keptNamed') || array(
    select (x.value ->> 'record_id')::uuid from pg_catalog.jsonb_array_elements(v_told_all) x
     where x.value ->> 'kind' = 'lead' and x.value ->> 'choice' = 'keep' and (x.value ->> 'names_asker')::boolean);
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
    -- What somebody else asked, on a customer of theirs or on another's.
    union select t.kind, t.record_id from told t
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
  perform 1 from public.opportunities o
   where o.id = any (v_shared.leads)
      or (o.account_id = any (v_full || v_person_only) and o.contact_id = any (v_contacts))
      -- One of somebody who stays, whose answers go: none is written meanwhile.
      or o.id in (select x.record_id from pg_catalog.jsonb_to_recordset(v_told_all)
                    as x(kind text, record_id uuid, choice text) where x.kind = 'answers' and x.choice = 'erase')
   order by o.id for update;
  v_leads := v_full_leads || v_shared.leads;
  v_answers := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'lead', x.record_id, 'since', x.at,
                         'facts', app.privacy_facts_since(x.record_id, x.at))), '[]'::jsonb)
                  from pg_catalog.jsonb_to_recordset(v_told_all)
                         as x(kind text, record_id uuid, choice text, at timestamptz)
                 where x.kind = 'answers' and x.choice = 'erase');
  v_answer_sizings := array(select z.id from public.sizings z
                              join pg_catalog.jsonb_to_recordset(v_answers) as x(lead uuid, since timestamptz)
                                on z.opportunity_id = x.lead and z.created_at >= x.since);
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
                      and not (s.id = any (v_kept_by_choice))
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
  if pg_catalog.cardinality(v_by_words) > 0 then
    v_audit_rows := array(
      select x.id from app.privacy_customer_audit(v_by_words, null) x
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
  -- And of a note erased on an enquiry of a customer the person is not on, whose other rows stay;
  -- and what was written down when an answer that goes was given.
  v_audit_rows := v_audit_rows || array(
    select x.id from app.privacy_customer_audit(
             array(select distinct n.account_id from public.activities n
                    where n.id = any (v_shared.notes) and not (n.account_id = any (v_full || v_by_words))),
             (select pg_catalog.min(n.created_at) from public.activities n where n.id = any (v_shared.notes))) x
      join public.activities n on n.id = any (v_shared.notes) and n.created_at = x.created_at
     where x.command = 'crm.note.add'
       and n.body like pg_catalog.regexp_replace(pg_catalog.regexp_replace(
             x.input_json ->> 'body', '([\\%_])', '\\\1', 'g'), '[*]+', '%', 'g'))
    || array(
    select x.id from pg_catalog.jsonb_to_recordset(v_answers) as n(lead uuid, since timestamptz)
      join public.audit_logs x on x.aggregate_type = 'opportunity' and x.aggregate_id = n.lead::text
       and x.command = any (array['crm.lead.qualification.set', 'crm.lead.ingest']) and x.created_at >= n.since)
    -- The enquiry a site that goes came with was written down in the same step, with its place.
    || array(
    select x.id from public.customer_sites s
      join public.opportunities o on o.site_id = s.id
      join public.audit_logs x on x.aggregate_type = 'opportunity' and x.aggregate_id = o.id::text
       and x.created_at = s.created_at
     where s.id = any (v_shared.sites))
    || array(
    select x.id from public.audit_logs x
     where x.aggregate_type = 'sizing'
       and x.aggregate_id = any (array(select z::text from pg_catalog.unnest(v_answer_sizings) z)));
  -- A row crm.enquiry.take wrote before it stopped keeping the name and number names no lead: it
  -- is told by the row of crm.lead.create, written with it in one step of one request.
  v_audit_rows := v_audit_rows || array(
    select x.id from public.audit_logs y
      join public.audit_logs x on x.request_id = y.request_id and x.created_at = y.created_at
       and x.command = 'crm.enquiry.take'
     where y.aggregate_type = 'opportunity' and y.command = 'crm.lead.create'
       and y.aggregate_id = any (array(select l::text from pg_catalog.unnest(v_leads) l)));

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
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads)) || v_answer_sizings
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full))
    || array(select a::uuid from pg_catalog.unnest(v_part_audit) a);
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  delete from public.activities x
   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes))
     and not (x.id = any (v_kept_by_choice));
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
     and not (x.id = any (v_kept_by_choice))
     and x.note is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('enquiry_notes', v_n);

  update public.tasks x
     set title = null, updated_by = v_actor
   where (x.opportunity_id = any (v_full_leads) or x.account_id = any (v_full)
          or x.id = any (v_shared.tasks))
     and not (x.id = any (v_kept_by_choice))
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
  -- On an enquiry of somebody who stays, only what was answered since the person asked.
  update public.lead_qualifications q
     set discom_consumer_no = case when not (x.facts ? 'discomConsumerNo') then q.discom_consumer_no end,
         monthly_bill_rupees = case when not (x.facts ? 'monthlyBillRupees') then q.monthly_bill_rupees end,
         updated_by = v_actor
    from pg_catalog.jsonb_to_recordset(v_answers) as x(lead uuid, facts jsonb)
   where q.opportunity_id = x.lead and pg_catalog.jsonb_array_length(x.facts) > 0;
  get diagnostics v_n = row_count;
  v_n := v_n + (v_counts ->> 'qualifications')::integer;
  v_counts := v_counts || pg_catalog.jsonb_build_object('qualifications', v_n);
  update public.sizings z set inputs_json = '{}'::jsonb
   where (z.opportunity_id = any (v_leads) or z.id = any (v_answer_sizings)) and z.inputs_json <> '{}'::jsonb;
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

  -- An erased enquiry of theirs keeps the link to them, so a later request reads it as somebody
  -- else's; one of a person who stays, chosen to be erased, names nobody.
  update public.opportunities x
     set campaign_json = '{}'::jsonb, anonymised_at = coalesce(x.anonymised_at, v_now),
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor,
         contact_id = case when x.contact_id = any (v_contacts) then x.contact_id end
   where x.id = any (v_leads) and (x.anonymised_at is null or x.campaign_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('leads', v_n);
  -- And one of theirs that stays, chosen to be kept, no longer says it was theirs.
  update public.opportunities x
     set contact_id = null, updated_by = v_actor
   where x.account_id = any (v_full || v_person_only) and x.contact_id = any (v_contacts)
     and not (x.id = any (v_leads)) and x.anonymised_at is null;
  -- On a customer erased whole nobody is left to call, so the enquiry is no work for anybody: it is
  -- archived with its customer, and the question before the erasure said so (`archives`).
  update public.opportunities x
     set archived_at = v_now, updated_by = v_actor
   where x.account_id = any (v_full) and not (x.id = any (v_leads)) and x.archived_at is null;

  -- The import rows that made the leads or the customers erased; for one person of a customer
  -- with others, that customer's rows that hold their name or number (finding 3).
  with made as (
    update public.import_rows ir
       set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
           updated_by = v_actor
     where (ir.created_type = 'opportunity' and ir.created_id = any (v_leads))
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full || v_own))
        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_by_words))
             or (ir.created_type = 'opportunity'
                 and ir.created_id in (select o.id from public.opportunities o
                                         where o.account_id = any (v_by_words))))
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
                 'record', k.record, 'count', k.n, 'reason', k.reason) order by k.at), '[]'::jsonb)
          from (select case when i.kind = 'lead' and i.record_id = any (v_kept_named) then 'others_asked'
                            else 'may_be_others' end as reason,
                       case i.kind when 'customer' then 'customer' when 'lead' then 'leads'
                                   when 'answers' then 'answers'
                                   when 'site' then 'sites' when 'note' then 'notes'
                                   when 'task' then 'tasks' when 'document' then 'documents'
                                   when 'upload' then 'uploads' when 'chat' then 'chats'
                                   when 'call' then 'calls' else 'enquiry_notes' end as record,
                       pg_catalog.array_position(app.privacy_asked_kinds(), i.kind) as at,
                       pg_catalog.count(*) as n
                  from public.privacy_request_items i
                 where i.request_id = p_request and i.choice = 'keep'
                   and case i.kind when 'answers' then exists (
                              select 1 from pg_catalog.jsonb_array_elements(v_told_all) x
                               where x.value ->> 'kind' = 'answers' and x.value ->> 'choice' = 'keep'
                                 and x.value ->> 'record_id' = i.record_id::text)
                            else i.record_id = any (v_kept_by_choice) end
                 group by 1, 2, 3) k)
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
                'keptChats', v_kept_chats, 'keptCalls', v_kept_calls, 'keptNamed', v_kept_named,
                -- How the customers and the sites that stay were left, by which one that is written
                -- over is told: not what goes, or waits to go, without being asked about.
                'request', p_request, 'left', (
                  select pg_catalog.jsonb_object_agg(x.id, app.privacy_item_said(p_request, x.kind, x.id))
                    from (select 'customer' as kind, a as id from pg_catalog.unnest(v_person_only) a
                           where not (a = any (v_wait_accounts || v_own))
                          union all
                          select 'site', s.id from public.customer_sites s
                           where (s.account_id = any (v_person_only)
                                  or (s.account_id = any (v_full) and s.id = any (v_kept_by_choice)))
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
  -- From when somebody else has asked on an enquiry: what stands on it since is not in the copy.
  v_since jsonb := '{}';
  -- Something that may be the person's is not in the copy, which its note says.
  v_left_out boolean;
  -- The enquiries left out, or left out from a day on, because of who asked on them.
  v_asked uuid[];
  -- Of those, the ones in somebody else's name on which the person asked; and what stands with the
  -- person's own entry on any enquiry, which is in the copy whoever the enquiry names.
  v_asked_there uuid[];
  v_mine uuid[];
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
                                or (s.kind in ('chat', 'call') and s.whose = 'unclear')
                                or s.whose = 'asked'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.shared and s.whose = 'asker' and s.kind = 'order'), '{}'::uuid[]),
           coalesce(pg_catalog.jsonb_object_agg(s.record_id, s.at)
                      filter (where s.kind = 'asked_since'), '{}'::jsonb)
      into v_others, v_own, v_unshown, v_own_orders, v_since
      from (select x.kind, x.record_id, x.at, x.whose, not (x.account_id = any (v_accounts)) as shared
              from app.privacy_shared_records(
                     array(select distinct a from pg_catalog.unnest(v_accounts || v_people) a), v_contacts) x) s;
    -- The names that tell the person from the customers' other people.
    v_own_names := (select n.asker_names from app.privacy_telling(v_people, v_contacts) n);
  else
    select coalesce(pg_catalog.array_agg(s.record_id) filter (where s.whose = 'other'), '{}'::uuid[]),
           coalesce(pg_catalog.array_agg(s.record_id)
                      filter (where s.whose = 'asked' or (s.kind in ('chat', 'call') and s.whose = 'unclear')),
                    '{}'::uuid[]),
           coalesce(pg_catalog.jsonb_object_agg(s.record_id, s.at)
                      filter (where s.kind = 'asked_since'), '{}'::jsonb)
      into v_others, v_unshown, v_since
      from app.privacy_shared_records(v_accounts, v_contacts) s;
  end if;
  -- A paper a chat brought is no more shown to be theirs than the chat.
  v_unshown := v_unshown || array(select i.document_id from public.document_intakes i
                                   where i.thread_id = any (v_unshown) and i.document_id is not null);
  -- An enquiry that names the person is theirs, whoever asked on it since; one that somebody nobody
  -- can name made is not.
  v_leads := array(select o.id from public.opportunities o
                    where o.id = any (v_leads) and not (o.id = any (v_others))
                      and not app.privacy_asked_then(v_since, o.id, o.created_at)
                   union
                   select o.id from public.opportunities o
                    where o.contact_id = any (v_contacts) and o.entity_id = p_entity
                      and v_since ? o.id::text
                   union
                   select o.id from public.opportunities o where o.id = any (v_own) and o.entity_id = p_entity);
  -- A site is of no company itself: of the customers that deal with this one.
  v_sites := array(select x from pg_catalog.unnest(v_sites) x where not (x = any (v_others || v_unshown))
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
                      and not app.privacy_asked_then(v_since, k.opportunity_id, k.started_at)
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
  v_asked := array(select o.id from public.opportunities o where o.entity_id = p_entity and v_since ? o.id::text
                   union
                   select e.record_id from app.privacy_asked_elsewhere(v_accounts || v_people, v_contacts) e
                    where e.kind = 'asked_since' and e.entity_id = p_entity);
  select coalesce(pg_catalog.array_agg(distinct x.opportunity_id)
                    filter (where not coalesce(o.contact_id = any (v_contacts), false)), '{}'::uuid[]),
         coalesce(pg_catalog.array_agg(n.id) filter (where n.id is not null), '{}'::uuid[])
    into v_asked_there, v_mine
    from app.lead_asked(v_asked) x
    join public.opportunities o on o.id = x.opportunity_id and o.anonymised_at is null
    left join public.activities n on n.opportunity_id = x.opportunity_id and n.type = 'note' and n.created_at = x.at
   where x.how in ('asked', 'answered') and x.person = any (v_contacts);
  -- For a lead, one whose customer has several people names no one. What is on somebody else's
  -- enquiry is not in the copy either.
  v_left_out := pg_catalog.cardinality(v_unshown) > 0 or pg_catalog.cardinality(v_contacts) = 0
    or exists (select 1 from app.privacy_asked_elsewhere(v_accounts || v_people, v_contacts))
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
    -- Enquiries another person made, or somebody nobody can name, are not in the copy; its note says
    -- so. On one in somebody else's name that the person asked on, it says that instead, unless one
    -- nobody can name came there on a number of theirs too.
    'askedByOthers', pg_catalog.cardinality(array(
        select a from pg_catalog.unnest(v_asked) a where not (a = any (v_asked_there)))) > 0
      or exists (select 1 from app.lead_asked(v_asked_there) x
                   join public.contact_phones p on p.id = x.asked_on
                   join public.contact_phones m on m.e164 = p.e164 and m.contact_id = any (v_contacts)
                  where x.how in ('other', 'unknown')),
    'askedOnOthers', pg_catalog.cardinality(v_asked_there) > 0,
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
                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)
                          and not app.privacy_asked_then(v_since, q.opportunity_id, q.updated_at)),
    'sizings', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', z.kind, 'inputs', z.inputs_json::text, 'withinLimits', z.in_bounds,
                  'at', z.created_at) order by z.created_at, z.id), '[]'::jsonb)
                  from public.sizings z
                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)
                   and not app.privacy_asked_then(v_since, z.opportunity_id, z.created_at)),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                   'type', t.type, 'note', t.body, 'at', t.created_at)
                   order by t.created_at, t.id), '[]'::jsonb)
                   from public.activities t
                  where t.entity_id = p_entity and (t.id = any (v_mine) or (not (t.id = any (v_others || v_unshown))
                    and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                    and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
                         or (v_customer_wide and t.account_id = any (v_accounts))
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
                    -- Since somebody else asked on an enquiry, only an entry naming the person.
                    and (not app.privacy_asked_then(v_since, t.opportunity_id, t.created_at)
                         or t.id = any (v_own)
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
                    -- An entry naming another person is theirs.
                    and (t.payload_json ->> 'contactId' is null
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))))),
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
                 and not app.privacy_asked_then(v_since, t.opportunity_id, t.created_at)
                 and (t.opportunity_id is null or not (t.opportunity_id = any (v_others)))
                 and (t.opportunity_id = any (v_leads) or t.id = any (v_own)
                      or (v_customer_wide and t.account_id = any (v_accounts)))),
    'quotes', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', q.quote_no, 'state', q.state, 'total', q.grand_total,
                 'createdAt', q.created_at, 'validUntil', q.valid_until)
                 order by q.created_at, q.id), '[]'::jsonb)
                 from public.quotes q
                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)
                  and not app.privacy_asked_then(v_since, q.opportunity_id, q.created_at)),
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
--> statement-breakpoint

-- 5. One lead, one person told: the chat of a milestone is on a number of the person the work's lead
--    names, before the customer's newest. The queue and a person's check before they cancel a visit
--    both give the lead, so the two cannot differ. Every other line stays.
--    The customer's chat in the company: `p_thread` when it is theirs, else one on a number of the
--    person `p_lead` names, else the one with the latest message, unless its number stopped messages
--    (`opted_out`) or no person with that number at the customer agreed to WhatsApp (`no_consent`):
--    the message then goes to nobody else instead. A chat on a number the company no longer uses is
--    none. `queued` when a message may go. `p_lock` holds the chat for the message about to be queued.
drop function if exists app.whatsapp_customer_chat(smallint, uuid, uuid, boolean);
--> statement-breakpoint
create or replace function app.whatsapp_customer_chat(p_entity smallint, p_account uuid, p_thread uuid,
                                                      p_lead uuid, p_lock boolean)
  returns table (outcome text, thread_id uuid)
  language plpgsql volatile set search_path = '' as $$
declare
  v_thread public.whatsapp_threads;
  -- The numbers of the person the lead names.
  v_theirs text[];
begin
  -- Held for a message about to be queued: whoever names another person on the lead at the same
  -- moment waits, and then finds the message (app.set_lead_person()).
  if p_lock then
    perform 1 from public.opportunities o where o.id = p_lead for share;
  end if;
  v_theirs := array(
    select pg_catalog.substr(n.e164, 2) from public.opportunities o
      join public.contact_phones n on n.contact_id = o.contact_id where o.id = p_lead);
  if p_lock then
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
       and exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
     order by (t.id = p_thread) desc, (t.wa_id = any (v_theirs)) desc,
              t.last_inbound_at desc nulls last, t.id desc
     limit 1
       for update;
  else
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
       and exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
     order by (t.id = p_thread) desc, (t.wa_id = any (v_theirs)) desc,
              t.last_inbound_at desc nulls last, t.id desc
     limit 1;
  end if;
  if v_thread.id is null then
    return query select 'no_chat'::text, null::uuid;
  elsif app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    return query select 'opted_out'::text, v_thread.id;
  elsif not exists (select 1 from public.contact_phones cp
                      join public.account_contacts ac on ac.contact_id = cp.contact_id
                      join public.consents g on g.contact_id = cp.contact_id
                     where cp.e164 = '+' || v_thread.wa_id and ac.account_id = p_account
                       and g.channel = 'whatsapp' and g.withdrawn_at is null) then
    return query select 'no_consent'::text, v_thread.id;
  else
    return query select 'queued'::text, v_thread.id;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_customer_chat(smallint, uuid, uuid, uuid, boolean)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.whatsapp_queue_milestone(
  p_entity smallint,
  p_milestone text,
  p_subject_kind text,
  p_subject_id uuid,
  p_thread uuid,
  p_params jsonb,
  p_requested_by uuid default null,
  p_slot uuid default null,
  p_visit_at timestamptz default null,
  p_visit_who text default null,
  p_visit_times timestamptz[] default null
) returns table (outcome text, message_id uuid, thread_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_template public.whatsapp_templates;
  v_account uuid;
  v_lead uuid;
  v_state text;
  v_file uuid;
  v_project_state text;
  v_starts timestamptz;
  v_who text;
  v_occasion text := '';
  v_times timestamptz[];
  v_told timestamptz;
  v_reach text;
  v_thread uuid;
  v_send uuid := app.uuid_v7();
  v_message uuid := app.uuid_v7();
  v_recorded uuid;
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if (p_slot is not null and p_subject_kind <> 'project')
     or (p_subject_kind = 'project'
         and (p_slot is null) <> (p_milestone in ('installed', 'handover_kit'))) then
    raise exception 'a visit is named for a project''s visit milestone only' using errcode = 'check_violation';
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, p_milestone);
  if v_template.id is null then
    return query select 'not_mapped'::text, null::uuid, null::uuid;
    return;
  end if;
  if p_subject_kind = 'quote' then
    select q.account_id, q.opportunity_id, q.state, q.pdf_file_id into v_account, v_lead, v_state, v_file
      from public.quotes q where q.id = p_subject_id and q.entity_id = p_entity;
  elsif p_subject_kind = 'sales_order' then
    select so.account_id, so.opportunity_id, case when so.confirmed_at is null then 'draft' else 'confirmed' end
      into v_account, v_lead, v_state
      from public.sales_orders so where so.id = p_subject_id and so.entity_id = p_entity;
  elsif p_subject_kind = 'dispatch' then
    select so.account_id, so.opportunity_id, case when d.kind <> 'delivery' then 'not_delivery' else d.state end
      into v_account, v_lead, v_state
      from public.dispatches d
      join public.sales_orders so on so.id = d.sales_order_id
     where d.id = p_subject_id and d.entity_id = p_entity;
  elsif p_subject_kind = 'project' and p_slot is null then
    -- J11: installed once its install step is done or its PM Surya Ghar stage is past the
    -- installation; the handover kit once its PDF is attached and ready, carried as the file.
    select p.account_id, p.state,
           case when p_milestone = 'installed'
                 and ((p.flow = 'standard'
                       and exists (select 1 from public.project_milestones m
                                    where m.project_id = p.id and m.entity_id = p.entity_id
                                      and m.key = 'install' and m.state = 'done'))
                      or (p.flow = 'surya_ghar'
                          and exists (select 1 from public.subsidy_applications a
                                       where a.project_id = p.id and a.entity_id = p.entity_id
                                         and a.state in ('qc', 'net_metering', 'dbt_tracking',
                                                         'completed'))))
                then 'installed' end,
           (select f.id from public.project_handovers h
              join public.files f on f.id = h.kit_file_id and f.entity_id = h.entity_id
             where p_milestone = 'handover_kit' and h.project_id = p.id
               and h.entity_id = p.entity_id and f.status = 'ready')
      into v_account, v_project_state, v_state, v_file
      from public.projects p
     where p.id = p_subject_id and p.entity_id = p_entity;
  elsif p_subject_kind = 'project' then
    select p.account_id, p.state, s.state, s.starts_at,
           coalesce('e:' || s.engineer_id::text, 'c:' || s.crew_id::text)
      into v_account, v_project_state, v_state, v_starts, v_who
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot
       for share of s;
    v_occasion := case when p_milestone = 'visit_booked'
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
    if p_milestone = 'visit_cancelled' then
      v_times := array(select distinct t from pg_catalog.unnest(p_visit_times) t order by t);
      select coalesce(t.told_at, v_starts) into v_told
        from app.visits_told(p_subject_id, array[p_slot]) t;
    else
      v_times := array[v_starts];
    end if;
  else
    raise exception 'a milestone is of a quote, an order, a dispatch or a project' using errcode = 'check_violation';
  end if;
  if p_subject_kind = 'project' then
    v_lead := (select so.opportunity_id from public.projects p
                 join public.sales_orders so on so.id = p.sales_order_id where p.id = p_subject_id);
  end if;
  if v_account is null then
    raise exception 'the subject is not of the company' using errcode = '42501';
  end if;
  if (p_milestone = 'quote_sent' and (p_subject_kind <> 'quote' or v_state <> 'sent'))
     or (p_milestone = 'order_confirmed'
         and (p_subject_kind <> 'sales_order' or v_state <> 'confirmed'))
     or (p_milestone = 'dispatched'
         and (p_subject_kind <> 'dispatch' or v_state not in ('in_transit', 'delivered')))
     or (p_milestone = 'visit_booked'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or v_starts <= pg_catalog.now()
              or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who))
     or (p_milestone = 'visit_reminder'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who
              or (v_starts at time zone 'Asia/Kolkata')::date
                 <> (pg_catalog.now() at time zone 'Asia/Kolkata')::date + 1))
     or (p_milestone = 'visit_cancelled'
         and (p_subject_kind <> 'project' or p_slot is null
              or v_state <> 'cancelled' or v_times[1] is null
              or v_times[1] <= pg_catalog.now()
              or (v_told > pg_catalog.now() and v_told <> all (v_times))
              or exists (select 1 from pg_catalog.unnest(v_times) t
                          where app.visit_time_taken(p_subject_id, p_slot, t))))
     or (p_milestone = 'installed'
         and (p_subject_kind <> 'project' or p_slot is not null
              or v_project_state = 'cancelled' or v_state is distinct from 'installed'))
     or (p_milestone = 'handover_kit'
         and (p_subject_kind <> 'project' or p_slot is not null or v_file is null))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched', 'visit_booked',
                             'visit_reminder', 'visit_cancelled', 'installed',
                             'handover_kit') then
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_occasion is null
     or exists (select 1 from public.whatsapp_milestone_sends s
                 where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                   and s.subject_id = p_subject_id and s.occasion = v_occasion) then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  if v_template.status <> 'approved' then
    insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                                 occasion, outcome, requested_by, created_by)
    values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, 'held',
            p_requested_by, v_actor)
    on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
    returning id into v_recorded;
    return query select case when v_recorded is null
                             then app.whatsapp_milestone_repeat(p_milestone, p_subject_kind,
                                                                p_subject_id, v_occasion)
                             else 'held' end,
                        null::uuid, null::uuid;
    return;
  end if;
  if p_params is null or pg_catalog.jsonb_typeof(p_params) <> 'array'
     or pg_catalog.jsonb_array_length(p_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the milestone takes as many values as its template' using errcode = 'check_violation';
  end if;
  select r.outcome, r.thread_id into v_reach, v_thread
    from app.whatsapp_customer_chat(p_entity, v_account, p_thread, v_lead, true) r;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, v_thread;
    return;
  end if;
  -- A quote goes to the chat its page named. When another person was said to have asked since then
  -- (app.set_lead_person()) and the chat is not theirs, it goes to nobody, and whoever sent it is
  -- told. The seconds are for one said while the quote was being sent.
  if p_milestone = 'quote_sent'
     and exists (select 1 from public.quotes q
                   join public.activities a on a.opportunity_id = v_lead and a.type = 'person_set'
                    and a.created_at > q.sent_at - interval '10 seconds'
                    and a.payload_json ->> 'personBefore' is distinct from a.payload_json ->> 'contactId'
                  where q.id = p_subject_id)
     and not exists (select 1 from public.whatsapp_threads t
                       join public.contact_phones n on n.e164 = '+' || t.wa_id
                       join public.opportunities o on o.contact_id = n.contact_id
                      where t.id = v_thread and o.id = v_lead) then
    -- Kept on the quote, with when and why, for whoever reads it (app.set_lead_person()).
    update public.quotes q
       set message_stopped_at = pg_catalog.now(), message_stopped_for = 'person_changed', updated_by = v_actor
     where q.id = p_subject_id and q.message_stopped_at is null;
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  -- Asked with the chat held, so of two visits cancelled for one time only the first is told.
  if p_milestone = 'visit_cancelled'
     and app.visit_times_called_off(p_subject_id, v_thread, v_times) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, visit_times, thread_id, message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_times, v_thread,
          v_message, 'queued', p_requested_by, v_actor)
  on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, file_id, status, sent_by, created_at)
  values (v_message, p_entity, v_thread, 'outbound', 'template', v_template.name, p_params,
          case when p_subject_kind = 'quote' or p_milestone = 'handover_kit' then v_file end,
          'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread;
end
$$;
--> statement-breakpoint
create or replace function app.visit_cancel_check(p_entity smallint, p_project uuid,
                                                   p_visit uuid default null)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_lead uuid;
  v_visits uuid[];
  v_thread uuid;
  v_ahead boolean;
  v_template public.whatsapp_templates;
  v_outcome text;
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('projects.schedule.write:entity')
             or app.has_perm('projects.write:entity')) then
    raise exception 'projects.schedule.write or projects.write for the company, by a person, is required'
      using errcode = '42501';
  end if;
  select p.account_id, so.opportunity_id into v_account, v_lead
    from public.projects p
    left join public.sales_orders so on so.id = p.sales_order_id
   where p.id = p_project and p.entity_id = p_entity
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_account is null then
    return null;
  end if;
  v_visits := array(select s.id from public.schedule_slots s
                     where s.project_id = p_project and s.entity_id = p_entity
                       and s.state = 'confirmed'
                       and case when p_visit is null then s.starts_at > pg_catalog.now()
                                else s.id = p_visit end);
  with visit as (
    select t.thread_id, t.sent_at, coalesce(t.told_at, s.starts_at) > pg_catalog.now() as ahead
      from app.visits_told(p_project, v_visits) t
      join public.schedule_slots s on s.id = t.visit_id)
  select coalesce(pg_catalog.bool_or(v.ahead), true),
         (select l.thread_id from visit l where l.ahead and l.thread_id is not null
           order by l.sent_at desc limit 1)
    into v_ahead, v_thread
    from visit v;
  if not v_ahead then
    return 'not_due';
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_cancelled');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  select r.outcome into v_outcome
    from app.whatsapp_customer_chat(p_entity, v_account, v_thread, v_lead, false) r;
  return v_outcome;
end
$$;
