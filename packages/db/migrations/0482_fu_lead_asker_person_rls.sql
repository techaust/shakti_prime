-- fu-lead-asker, the lead's word of 24-12-2026: who asked on a lead, said by the person who works it
-- (crm.lead.person.set). No request role may change whom a lead names, so this function does, for a
-- person who may work the lead: one of its customer's people, with a number when they have none, or a
-- new person of that customer. A WhatsApp message about the lead that is still on its way to another
-- number is not sent; one already handed to WhatsApp cannot be called back.
create or replace function app.set_lead_person(
  p_entity smallint,
  p_lead uuid,
  p_contact uuid,
  p_name text,
  p_role text,
  p_e164 text
) returns table (outcome text, person uuid, person_before uuid, not_sent int, answers uuid[])
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_lead public.opportunities;
  v_person uuid := p_contact;
  v_not_sent int := 0;
  v_answers uuid[] := '{}';
begin
  if v_actor is null or not app.request_is_person() then
    raise exception 'a person says who asked' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  -- One at a time on a customer, held before its people and their numbers are read, so that two who
  -- add the same person or number at once, on two of its leads, do not both add them.
  perform 1 from public.accounts a
   where a.id = (select o.account_id from public.opportunities o
                  where o.id = p_lead and o.entity_id = p_entity)
     for no key update;
  select * into v_lead from public.opportunities o
   where o.id = p_lead and o.entity_id = p_entity and o.archived_at is null and o.anonymised_at is null
     for update;
  if not found or not app.scope_ok('crm.lead.write', v_lead.owner_id, v_lead.team_id) then
    raise exception 'the lead is not one the caller works' using errcode = '42501';
  end if;
  if (p_contact is null) = (p_name is null) then
    raise exception 'one of the customer''s people, or a new one' using errcode = 'check_violation';
  end if;
  -- One of the customer's people, still known by a name; held, so that nobody takes them off now.
  if p_contact is not null then
    perform 1 from public.account_contacts ac
      join public.contacts c on c.id = ac.contact_id
     where ac.account_id = v_lead.account_id and ac.contact_id = p_contact
       and c.archived_at is null and c.name <> ''
       for key share of ac, c;
    if not found then
      return query select 'not_theirs'::text, null::uuid, null::uuid, 0, null::uuid[];
      return;
    end if;
  -- One name twice is one person, unless their numbers tell a father from his son.
  elsif exists (select 1 from public.account_contacts ac join public.contacts c on c.id = ac.contact_id
                 where ac.account_id = v_lead.account_id and c.archived_at is null
                   and app.match_text(c.name) = app.match_text(p_name)
                   and (p_e164 is null
                        or not exists (select 1 from public.contact_phones n where n.contact_id = c.id)
                        or exists (select 1 from public.contact_phones n
                                    where n.contact_id = c.id and n.e164 = p_e164))) then
    return query select 'known_name'::text, null::uuid, null::uuid, 0, null::uuid[];
    return;
  end if;
  if p_e164 is not null then
    if p_contact is not null
       and exists (select 1 from public.contact_phones n where n.contact_id = p_contact) then
      return query select 'has_number'::text, null::uuid, null::uuid, 0, null::uuid[];
      return;
    end if;
    -- A number of a customer a colleague looks after is that customer's, as on the lead form.
    if app.contact_phone_status(p_e164, v_lead.account_id) = 'held_by_other' then
      return query select 'held_by_other'::text, null::uuid, null::uuid, 0, null::uuid[];
      return;
    end if;
  end if;
  if p_contact is null then
    v_person := app.uuid_v7();
    insert into public.contacts (id, name, created_by) values (v_person, p_name, v_actor);
    insert into public.account_contacts (account_id, contact_id, role, created_by)
    values (v_lead.account_id, v_person, p_role, v_actor);
  end if;
  if p_e164 is not null then
    -- A number on the do-not-disturb list stays on it, whoever has it.
    insert into public.contact_phones (id, contact_id, e164, is_primary, is_whatsapp, is_dnd,
                                       dnd_checked_at, created_by)
    select app.uuid_v7(), v_person, p_e164, true, true,
           coalesce(pg_catalog.bool_or(n.is_dnd), false), pg_catalog.max(n.dnd_checked_at), v_actor
      from public.contact_phones n where n.e164 = p_e164;
  end if;
  if v_lead.contact_id is distinct from v_person then
    -- Which of the enquiries nobody could name this answers (app.lead_asked()); naming the person the
    -- lead has already, or giving them a number, answers none. Those under this very name, unless
    -- another of the customer's people has it too; and, on a lead that named nobody, the one that made
    -- it, since a lead names who that was. Any other stays somebody else's.
    v_answers := array(
      select x.entry_id
        from app.lead_asked(array[p_lead]) x
        join public.activities e on e.id = x.entry_id
       where (x.how = 'unknown' and e.type = 'lead_created' and v_lead.contact_id is null)
          or (x.how = 'other'
              and exists (
                select 1 from public.activities g
                 where g.opportunity_id = p_lead and g.type = 'note' and g.created_at = x.at
                   and g.payload_json ->> 'nameGiven' = 'true' and app.person_name_key(g.body) <> ''
                   and app.person_name_key(g.body) = (select app.person_name_key(c.name)
                                                        from public.contacts c where c.id = v_person))
              and not exists (
                select 1 from public.account_contacts ac
                  join public.contacts c on c.id = ac.contact_id
                  join public.contacts said on said.id = v_person
                 where ac.account_id = v_lead.account_id and c.id <> v_person and c.archived_at is null
                   and app.person_name_key(c.name) = app.person_name_key(said.name)))
       order by x.at, x.entry_id);
    update public.opportunities o set contact_id = v_person, updated_by = v_actor where o.id = p_lead;
    -- A quote whose message is stopped keeps when and why, for whoever reads the quote: it stands as
    -- sent, and nobody got it.
    with stopped as (
    update public.whatsapp_messages m
       set status = 'refused', status_at = pg_catalog.now(), refusal = 'person_changed'
      from public.whatsapp_threads t
      join public.whatsapp_milestone_sends s on s.thread_id = t.id
     where t.entity_id = p_entity and t.account_id = v_lead.account_id
       and s.entity_id = p_entity and s.message_id = m.id
       and m.entity_id = p_entity and m.thread_id = t.id and m.direction = 'outbound'
       and m.status = 'queued' and m.send_attempted_at is null
       and not exists (select 1 from public.contact_phones n
                        where n.contact_id = v_person and n.e164 = '+' || t.wa_id)
       and s.subject_id in (
         select q.id from public.quotes q where q.opportunity_id = p_lead
         union all select so.id from public.sales_orders so where so.opportunity_id = p_lead
         union all select d.id from public.dispatches d
                     join public.sales_orders so on so.id = d.sales_order_id where so.opportunity_id = p_lead
         union all select p.id from public.projects p
                     join public.sales_orders so on so.id = p.sales_order_id where so.opportunity_id = p_lead)
    returning s.subject_kind, s.subject_id),
    quotes as (
    update public.quotes q
       set message_stopped_at = pg_catalog.now(), message_stopped_for = 'person_changed', updated_by = v_actor
     where q.id in (select x.subject_id from stopped x where x.subject_kind = 'quote'))
    select pg_catalog.count(*) into v_not_sent from stopped;
  end if;
  return query select 'set'::text, v_person, v_lead.contact_id, v_not_sent, v_answers;
end
$$;
--> statement-breakpoint
revoke execute on function app.set_lead_person(smallint, uuid, uuid, text, text, text)
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.set_lead_person(smallint, uuid, uuid, text, text, text) to app_user;
--> statement-breakpoint
-- The enquiries a person's copy leaves out because somebody else asked on them, or somebody nobody
-- can name, for the case that made it: their ids only, which the caller then reads under their own
-- policies. The people and customers are those app.privacy_export_records() goes by.
create or replace function app.privacy_copy_left_out(p_entity smallint, p_request uuid)
  returns table (kind text, record_id uuid, entity_id smallint, at timestamptz, names_asker boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r public.privacy_requests%rowtype;
  v_people uuid[];
  v_accounts uuid[];
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state not in ('in_progress', 'answered')
     or r.subject_kind = 'employee' then
    return;
  end if;
  if r.subject_kind = 'lead' then
    v_accounts := array(select o.account_id from public.opportunities o
                         where o.id = r.opportunity_id and o.entity_id = p_entity);
    v_people := app.same_person(
      (select coalesce(o.contact_id, (select ac.contact_id from public.account_contacts ac
                                       where ac.account_id = o.account_id order by 1 limit 1))
         from public.opportunities o where o.id = r.opportunity_id), p_entity);
  else
    v_people := app.same_person(r.contact_id, p_entity);
    v_accounts := array(select distinct ac.account_id from public.account_contacts ac
                         where ac.contact_id = any (v_people));
  end if;
  return query
    select 'lead'::text, o.id, o.entity_id, o.created_at, coalesce(o.contact_id = any (v_people), false)
      from public.opportunities o
     where o.entity_id = p_entity and o.anonymised_at is null
       and (r.subject_kind <> 'lead' or o.id = r.opportunity_id)
       and (o.id in (select s.record_id from app.privacy_shared_records(v_accounts, v_people) s
                      where s.kind = 'asked_since')
            or o.id in (select e.record_id from app.privacy_asked_elsewhere(v_accounts, v_people) e
                         where e.kind = 'asked_since'))
     order by o.created_at, o.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_copy_left_out(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_copy_left_out(smallint, uuid) to app_user, app_reader;
