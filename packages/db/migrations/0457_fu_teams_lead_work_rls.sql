-- Work about a lead goes with the lead (docs/05-database.md §4.1). A task or an inbox item was on the
-- team of the person it is for, while it is read only with its lead: once the two stood in different
-- teams, no team lead read it. It now carries its lead's team, whoever holds it and whoever writes it.
--
-- 1. An open task, and an open inbox item about a lead, take the lead's team as they are written.
--    The lead is held `for share`, so a change of its team under way finishes first, and one that
--    comes after waits and then finds the work here. A definer, since the writer (an agent, the
--    workers) may not read the lead's team; it reads nothing else and answers nothing.
create function app.team_of_the_lead() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_lead uuid;
  v_team uuid;
begin
  if tg_table_name = 'tasks' then
    v_lead := new.opportunity_id;
  else
    v_lead := new.subject_id;
  end if;
  select o.team_id into v_team
    from public.opportunities o where o.id = v_lead and o.entity_id = new.entity_id for share;
  if found then
    new.team_id := v_team;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.team_of_the_lead() from public, readonly_reporter;
--> statement-breakpoint
create trigger team_of_the_lead before insert or update of opportunity_id, team_id on tasks
  for each row when (new.state = 'open') execute function app.team_of_the_lead();
--> statement-breakpoint
create trigger team_of_the_lead before insert or update of subject_id, team_id on inbox_items
  for each row when (new.state = 'open' and new.subject_type = 'opportunity')
  execute function app.team_of_the_lead();
--> statement-breakpoint
-- 2. A lead that changes team takes what is open on it along: with its owner's change of team, given
--    to somebody of another team, or handed over. A definer, since whoever gives the lead away may
--    not write the work of the person who holds it; it writes the team alone, on that lead alone.
create function app.lead_takes_its_work() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks t set team_id = new.team_id
   where t.opportunity_id = new.id and t.entity_id = new.entity_id and t.state = 'open'
     and t.team_id is distinct from new.team_id;
  update public.inbox_items i set team_id = new.team_id
   where i.subject_id = new.id and i.subject_type = 'opportunity' and i.entity_id = new.entity_id
     and i.state = 'open' and i.team_id is distinct from new.team_id;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.lead_takes_its_work() from public, readonly_reporter;
--> statement-breakpoint
create trigger lead_takes_its_work after update of team_id on opportunities
  for each row when (old.team_id is distinct from new.team_id)
  execute function app.lead_takes_its_work();
--> statement-breakpoint
-- 3. A person's work follows them into their team: the leads they own, each with what is open on it
--    (2, above), the customers they look after, and the open inbox items of theirs that are about no
--    lead. A task or item of theirs on somebody else's lead stays with that lead. The team is held
--    first, as before; then the leads, their tasks and items, and the customers, each by id.
create or replace function app.move_work_to_team(p_user uuid, p_entity smallint)
  returns table (leads integer, customers integer, tasks integer, inbox_items integer)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_team uuid;
  v_other integer;
begin
  leads := 0;
  customers := 0;
  tasks := 0;
  inbox_items := 0;
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if not app.request_is_person() then
    raise exception 'only a person changes who is in a team' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('team-of:' || p_entity::text || ':' || p_user::text, 0));
  select r.team_id into v_team
    from public.user_entity_roles r where r.user_id = p_user and r.entity_id = p_entity;
  if not found then
    return next;
    return;
  end if;

  perform 1 from public.opportunities o
    where o.entity_id = p_entity and o.owner_id = p_user
      and o.anonymised_at is null and o.team_id is distinct from v_team
    order by o.id for no key update;
  -- What goes along, held in the order of its id and counted, before the leads take it.
  perform 1 from public.tasks t
    join public.opportunities o on o.id = t.opportunity_id
    where o.entity_id = p_entity and o.owner_id = p_user
      and o.anonymised_at is null and o.team_id is distinct from v_team
      and t.entity_id = p_entity and t.state = 'open' and t.team_id is distinct from v_team
    order by t.id for no key update of t;
  get diagnostics tasks = row_count;
  perform 1 from public.inbox_items i
    join public.opportunities o on o.id = i.subject_id
    where o.entity_id = p_entity and o.owner_id = p_user
      and o.anonymised_at is null and o.team_id is distinct from v_team
      and i.subject_type = 'opportunity' and i.entity_id = p_entity and i.state = 'open'
      and i.team_id is distinct from v_team
    order by i.id for no key update of i;
  get diagnostics inbox_items = row_count;
  update public.opportunities o set team_id = v_team
   where o.entity_id = p_entity and o.owner_id = p_user
     and o.anonymised_at is null and o.team_id is distinct from v_team;
  get diagnostics leads = row_count;

  perform 1 from public.inbox_items i
    where i.assignee_id = p_user and i.state = 'open' and i.entity_id = p_entity
      and i.subject_type <> 'opportunity' and i.team_id is distinct from v_team
    order by i.id for no key update;
  update public.inbox_items i set team_id = v_team
   where i.assignee_id = p_user and i.state = 'open' and i.entity_id = p_entity
     and i.subject_type <> 'opportunity' and i.team_id is distinct from v_team;
  get diagnostics v_other = row_count;
  inbox_items := inbox_items + v_other;

  perform 1 from public.account_entities ae
    where ae.entity_id = p_entity and ae.owner_id = p_user and ae.team_id is distinct from v_team
      and not exists (select 1 from public.accounts a
                       where a.id = ae.account_id and a.anonymised_at is not null)
    order by ae.id for no key update;
  update public.account_entities ae set team_id = v_team
   where ae.entity_id = p_entity and ae.owner_id = p_user and ae.team_id is distinct from v_team
     and not exists (select 1 from public.accounts a
                      where a.id = ae.account_id and a.anonymised_at is not null);
  get diagnostics customers = row_count;
  return next;
end
$$;
--> statement-breakpoint
-- 4. A team with open leads on it is not archived: somebody taken out of the company, or who has
--    left, leaves their leads on the team, and an archived team has no team lead to read them. Nor
--    is one with other work still open on it (a task on a won lead, an item about a customer).
--    `app.team_work_left()` counts both for the command's answer; the trigger holds the rule,
--    whoever archives, and as a definer, so work the caller cannot read counts too.
create function app.team_work_left(p_team uuid)
  returns table (leads integer, other_work integer)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all')
     or not app.request_is_person() then
    raise exception 'admin.users.write:all is required, from a person' using errcode = '42501';
  end if;
  if not exists (select 1 from public.teams t
                  where t.id = p_team
                    and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the team is outside the request' using errcode = '42501';
  end if;
  return query
    select (select count(*)::integer from public.opportunities o
             where o.team_id = p_team and o.state in ('open', 'nurture') and o.archived_at is null),
           (select count(*)::integer from public.tasks t
             where t.team_id = p_team and t.state = 'open')
           + (select count(*)::integer from public.inbox_items i
               where i.team_id = p_team and i.state = 'open');
end
$$;
--> statement-breakpoint
revoke execute on function app.team_work_left(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.team_work_left(uuid) to app_user;
--> statement-breakpoint
create function app.teams_work_left() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.opportunities o
              where o.team_id = new.id and o.state in ('open', 'nurture')
                and o.archived_at is null) then
    raise exception 'open leads are still on the team'
      using errcode = '23514', constraint = 'teams_archive_no_leads';
  end if;
  if exists (select 1 from public.tasks t where t.team_id = new.id and t.state = 'open')
     or exists (select 1 from public.inbox_items i
                 where i.team_id = new.id and i.state = 'open') then
    raise exception 'open work is still on the team'
      using errcode = '23514', constraint = 'teams_archive_no_work';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.teams_work_left() from public, readonly_reporter;
--> statement-breakpoint
-- After `people_in_the_team` by its name, so people are answered first.
create trigger work_on_the_team before update of archived_at on teams
  for each row when (new.archived_at is not null and old.archived_at is null)
  execute function app.teams_work_left();
--> statement-breakpoint
-- 5. The review of a sizing carries its lead's team like any task, so a reviewer who changes team
--    leaves it with the lead. Otherwise as it was.
create or replace function app.open_sizing_review(p_sizing uuid, p_task uuid, p_due timestamptz)
  returns table (task_id uuid, assignee_id uuid, team_id uuid, opened boolean, routed_reason text)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entity smallint;
  v_opportunity uuid;
  v_account uuid;
  v_team uuid;
  v_reviewer uuid;
  v_routed text;
  v_existing uuid;
begin
  if v_actor is null or not app.has_perm('crm.lead.write:own') then
    raise exception 'permission crm.lead.write:own required' using errcode = '42501';
  end if;
  -- A person as themselves: never an agent, the system or a voice session (app.request_is_person()).
  if not app.request_is_person() then
    raise exception 'a sizing review is opened by people only' using errcode = '42501';
  end if;
  -- The caller's own out-of-bounds sizing, on a lead that is not archived and that the caller may
  -- write (the scope opportunities_update asks).
  select s.entity_id, s.opportunity_id, o.account_id, o.team_id
    into v_entity, v_opportunity, v_account, v_team
    from public.sizings s
    join public.opportunities o on o.id = s.opportunity_id and o.entity_id = s.entity_id
   where s.id = p_sizing
     and s.created_by = v_actor
     and not s.in_bounds
     and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and o.archived_at is null
     and app.scope_ok('crm.lead.write', o.owner_id, o.team_id);
  if not found then
    raise exception 'sizing % is not an out-of-bounds sizing of the caller''s', p_sizing
      using errcode = '42501';
  end if;
  -- Two sizings of the lead recorded at once wait here for each other, so the second finds the
  -- review the first opened.
  perform 1 from public.opportunities where id = v_opportunity and entity_id = v_entity for update;
  -- The team lead: an active person with the Sales Team Lead role on the lead's team there, other
  -- than the recorder; else a General Manager of the company, else an Executive, by the same rule.
  -- The longest-serving first when there are two.
  select uer.user_id,
         case when r.key <> 'sales_team_lead' then 'no_team_lead' end
    into v_reviewer, v_routed
    from public.user_entity_roles uer
    join public.roles r on r.id = uer.role_id
     and ((r.key = 'sales_team_lead' and uer.team_id = v_team)
          or r.key in ('general_manager', 'executive'))
    join public.principals p on p.id = uer.user_id and p.kind = 'user'
    join public.users u on u.id = uer.user_id and u.status = 'active'
   where uer.entity_id = v_entity
     and uer.user_id <> v_actor
   order by case r.key when 'sales_team_lead' then 1 when 'general_manager' then 2 else 3 end,
            uer.created_at, uer.user_id
   limit 1;
  if not found then
    return;
  end if;
  select t.id
    into v_existing
    from public.tasks t
   where t.opportunity_id = v_opportunity
     and t.entity_id = v_entity
     and t.assignee_id = v_reviewer
     and t.kind = 'review'
     and t.state = 'open'
   limit 1;
  if found then
    return query select v_existing, v_reviewer, v_team, false, v_routed;
    return;
  end if;
  insert into public.tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                            routed_reason, due_at, created_by)
  values (p_task, v_entity, v_opportunity, v_account, v_reviewer, v_team, 'review',
          v_routed, p_due, v_actor);
  return query select p_task, v_reviewer, v_team, true, v_routed;
end
$$;
--> statement-breakpoint
-- 6. A lead or a customer that arrives while its person changes team ends in the new team: the three
--    definers that write the team of the person taking it hold that team first, shared (the key of
--    `holdPersonsTeam()` in packages/domain), as an assign does. Otherwise each is as it was.
create or replace function app.attach_account_entity(p_account uuid, p_entity smallint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_inserted int;
  v_team uuid;
begin
  if app.user_id() is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'entity % outside the request scope', p_entity using errcode = 'insufficient_privilege';
  end if;
  if not app.has_perm('crm.lead.write:own') then
    raise exception 'permission crm.lead.write:own required' using errcode = 'insufficient_privilege';
  end if;
  if not app.has_perm('crm.account.write:own') then
    raise exception 'permission crm.account.write:own required' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.accounts a where a.id = p_account and a.archived_at is null for key share;
  if not found then
    return 'missing';
  end if;
  -- The caller's team as their role names it now: a request begun before a change of team still
  -- carries the old one. A caller with no role row there (a service principal) keeps the request's.
  perform pg_catalog.pg_advisory_xact_lock_shared(
    pg_catalog.hashtextextended('team-of:' || p_entity::text || ':' || app.user_id()::text, 0));
  select r.team_id into v_team
    from public.user_entity_roles r where r.user_id = app.user_id() and r.entity_id = p_entity;
  if not found then
    v_team := app.team_id();
  end if;
  insert into public.account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
  values (app.uuid_v7(), p_account, p_entity, app.user_id(), v_team, app.user_id())
  on conflict (account_id, entity_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    return 'attached';
  end if;
  if exists (select 1 from public.account_entities ae
              where ae.account_id = p_account and ae.entity_id = p_entity
                and app.scope_ok('crm.account.write', ae.owner_id, ae.team_id)) then
    return 'already_yours';
  end if;
  return 'held_by_other';
end
$$;
--> statement-breakpoint
create or replace function app.ingest_lead_write(p_entity smallint, p jsonb)
  returns table (outcome text, opportunity_id uuid, account_id uuid, contact_id uuid,
                 contact_phone_id uuid, owner_id uuid, team_id uuid, inbox_item_id uuid,
                 consent_ids uuid[], site_district text, pipeline_key text, source_code text)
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
                                      owner_id, team_id, source_id, campaign_json, created_by)
      values (v_lead, p_entity, v_account, v_site, v_pipeline, v_stage, v_owner, v_team, v_source,
              coalesce(p -> 'attribution', '{}'::jsonb), v_actor);
  end if;

  -- The consent the form recorded, one row per channel, given when the person ticked it.
  if jsonb_typeof(p -> 'consent') = 'object' then
    v_given := least((p #>> '{consent,givenAt}')::timestamptz, pg_catalog.now());
    for v_consent_channel in select jsonb_array_elements_text(p #> '{consent,channels}') loop
      v_consent := app.new_uuid7();
      insert into public.consents (id, contact_id, channel, purpose, source, text_version, given_at,
                                   created_by)
        values (v_consent, v_contact, v_consent_channel, p #>> '{consent,purpose}', 'web_form',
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

  -- The timeline: the lead made or the enquiry repeated, each consent, and the form's message.
  insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                 actor_principal_id, payload_json)
    values (app.new_uuid7(), p_entity, v_lead, v_account,
            case v_mode when 'attach' then 'enquiry_repeated' else 'lead_created' end, v_actor,
            case v_mode
              when 'attach' then pg_catalog.jsonb_build_object(
                'pipelineKey', v_pipeline_key, 'sourceCode', v_source_code,
                'consent', pg_catalog.cardinality(v_consents) > 0)
              else pg_catalog.jsonb_build_object(
                'pipelineKey', v_pipeline_key, 'sourceCode', v_source_code,
                'existingAccount', v_existing)
            end);
  insert into public.activities (id, entity_id, opportunity_id, account_id, type,
                                 actor_principal_id, payload_json)
    select app.new_uuid7(), p_entity, null, v_account, 'consent_recorded', v_actor,
           pg_catalog.jsonb_build_object('consentId', c.id, 'channel', c.channel,
                                         'purpose', c.purpose, 'source', c.source)
      from public.consents c
     where c.id = any (v_consents);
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
           v_pipeline_key, v_source_code;
end
$$;
--> statement-breakpoint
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
-- 7. Work already open takes its lead's team.
update tasks t set team_id = o.team_id from opportunities o
 where o.id = t.opportunity_id and t.state = 'open' and t.team_id is distinct from o.team_id;
--> statement-breakpoint
update inbox_items i set team_id = o.team_id from opportunities o
 where i.subject_type = 'opportunity' and o.id = i.subject_id and o.entity_id = i.entity_id
   and i.state = 'open' and i.team_id is distinct from o.team_id;
