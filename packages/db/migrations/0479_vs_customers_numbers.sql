-- The fix round of the leads and customers screens (docs/runs/phase7/vs-customers.md). First two
-- questions the screens ask before a press, each a definer answering one boolean, since the rows that
-- decide it may be a colleague's customer's or another company's, which the reader's own policies hide.

-- 1. Whether a number may not be called because it is on the do-not-disturb list. The register
--    answers for a number, and its answer is kept on the one phone row a call asked it for, so the
--    same number on another record would still be offered. As `app.call_opt_out()` does for consent,
--    this asks every holder of the number: it is on the list when a row says so and no row has a
--    later answer that it is not. It never says whose row that was. For a phone of a customer
--    related to a company of the request, to a principal who reads leads or customers or logs calls;
--    anyone else, or another phone, is refused (42501), never answered "not on the list".
create or replace function app.phone_on_dnd(p_phone uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('crm.lead.read:own') or app.has_perm('crm.account.read:own')
             or app.has_perm('calls.log:own')) then
    raise exception 'crm.lead.read, crm.account.read or calls.log is required'
      using errcode = '42501';
  end if;
  if not exists (select 1
                   from public.contact_phones p
                   join public.account_contacts ac on ac.contact_id = p.contact_id
                   join public.account_entities ae on ae.account_id = ac.account_id
                  where p.id = p_phone
                    and ae.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'phone % is of no customer of a company of the request', p_phone
      using errcode = '42501';
  end if;
  return exists (
    select 1
      from public.contact_phones mine
      join public.contact_phones listed on listed.e164 = mine.e164 and listed.is_dnd
     where mine.id = p_phone
       and not exists (select 1 from public.contact_phones later
                        where later.e164 = mine.e164 and not later.is_dnd
                          and later.dnd_checked_at > listed.dnd_checked_at));
end
$$;
--> statement-breakpoint
revoke execute on function app.phone_on_dnd(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.phone_on_dnd(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. Whether a pair of customers is one the join would refuse with `other_company`
--    (`app.merge_customers()`): one of the two is with a company outside the request. The pair's page
--    says so in the place of its button. It answers those who may join customers and tells them no
--    more than the refused join does; a pair with neither customer in a company of the request is
--    refused (42501).
create or replace function app.pair_needs_other_company(p_first uuid, p_second uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null or not app.request_is_person()
     or not app.has_perm('crm.lead.merge:team') or not app.has_perm('crm.account.write:own') then
    raise exception 'a person holding crm.lead.merge is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.account_entities ae
                  where ae.account_id in (p_first, p_second) and ae.entity_id = any (v_entities)) then
    raise exception 'the pair is of no company of the request' using errcode = '42501';
  end if;
  return exists (select 1 from public.account_entities ae
                  where ae.account_id in (p_first, p_second)
                    and not (ae.entity_id = any (v_entities)))
      or exists (select 1 from public.opportunities o
                  where o.account_id in (p_first, p_second)
                    and not (o.entity_id = any (v_entities)));
end
$$;
--> statement-breakpoint
revoke execute on function app.pair_needs_other_company(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.pair_needs_other_company(uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 3. app.dial_facts() as it stood, but that the do-not-disturb state is the number's and no longer
--    the one phone row's: whether it is on the list as section 1 says, and when the register was last
--    asked for it by any record. Of two records with one number, one checked clean five days ago and
--    one found on the list yesterday, the first was dialled, since its own check was still fresh.
create or replace function app.dial_facts(p_opportunity uuid, p_contact_phone uuid)
  returns table (
    entity_id smallint,
    source_channel text,
    has_open_callback boolean,
    has_order boolean,
    phone_e164 text,
    phone_is_dnd boolean,
    phone_dnd_checked_at timestamptz,
    has_service_consent boolean,
    call_consent_withdrawn boolean,
    promo_number text,
    service_number text
  )
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null or not app.request_is_person() or not app.has_perm('calls.dial:own') then
    raise exception 'a person holding calls.dial is required' using errcode = '42501';
  end if;
  return query
    with lead as (
      select o.id, o.entity_id, o.account_id, o.source_id
        from public.opportunities o
       where o.id = p_opportunity
         and o.archived_at is null
         and o.entity_id = any (v_entities)
         and app.scope_ok('crm.lead.read', o.owner_id, o.team_id)),
    phone as (
      select cp.id, cp.contact_id, cp.e164, app.phone_on_dnd(cp.id) as is_dnd,
             (select pg_catalog.max(same.dnd_checked_at) from public.contact_phones same
               where same.e164 = cp.e164) as dnd_checked_at
        from public.contact_phones cp
        join public.account_contacts ac on ac.contact_id = cp.contact_id
        join lead l on l.account_id = ac.account_id
       where cp.id = p_contact_phone),
    withdrawn_contacts as (
      select ac.contact_id from public.account_contacts ac join lead l on l.account_id = ac.account_id
      union
      select cp.contact_id from public.contact_phones cp join phone p on p.e164 = cp.e164)
    select l.entity_id,
           ls.channel,
           exists (select 1 from public.tasks t
                    where t.opportunity_id = l.id and t.entity_id = l.entity_id
                      and t.kind = 'callback' and t.state = 'open'),
           exists (select 1 from public.sales_orders so
                    where so.opportunity_id = l.id and so.state <> 'cancelled'),
           p.e164,
           p.is_dnd,
           p.dnd_checked_at,
           exists (select 1 from public.consents c
                    where c.contact_id = p.contact_id and c.channel = 'call'
                      and c.purpose = 'service' and c.withdrawn_at is null),
           exists (select 1 from withdrawn_contacts wc
                     join public.consents w on w.contact_id = wc.contact_id
                    where w.channel = 'call' and w.withdrawn_at is not null
                      and not exists (select 1 from public.consents g
                                       where g.contact_id = w.contact_id and g.channel = 'call'
                                         and g.withdrawn_at is null
                                         and g.given_at > w.withdrawn_at)),
           (select ec.number_e164 from public.entity_channels ec
             where ec.entity_id = l.entity_id and ec.channel = 'call_promo_140' and ec.is_active),
           (select ec.number_e164 from public.entity_channels ec
             where ec.entity_id = l.entity_id and ec.channel = 'call_service_160' and ec.is_active)
      from lead l
      join phone p on true
      left join public.lead_sources ls on ls.id = l.source_id;
end
$$;
--> statement-breakpoint

-- 4. app.hold_customer() as it stood, for the platform's lead intake too (`crm.ingest.run`), which
--    writes an enquiry on a customer it found by the number: without the hold, one that came in while
--    the customer was being joined with another made its lead on the customer joined away. It answers
--    nothing to whoever holds one.
create or replace function app.hold_customer(p_account uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('crm.account.write:own') or app.has_perm('crm.lead.write:own')
             or app.has_perm('crm.ingest.run:entity')) then
    raise exception 'a customer or lead writer or the lead intake is required' using errcode = '42501';
  end if;
  perform 1 from public.accounts a where a.id = p_account for key share;
end
$$;
