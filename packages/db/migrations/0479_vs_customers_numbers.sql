-- Two questions the leads and customers screens ask before a press (docs/runs/phase7/vs-customers.md,
-- the fix round), each a definer answering one boolean, since the rows that decide it may be a
-- colleague's customer's or another company's, which the reader's own policies hide.

-- 1. Whether a number may not be called because it is on the do-not-disturb list. The register
--    answers for a number, and its answer is kept on the one phone row a call asked it for, so the
--    same number on another record would still be offered. As `app.call_opt_out()` does for consent,
--    this asks every holder of the number: it is on the list when a row says so and no row has a
--    later answer that it is not. It never says whose row that was. For a phone of a customer
--    related to a company of the request, to a principal who reads leads or customers or logs calls;
--    anyone else, or another phone, is refused (42501), never answered "not on the list". The dial
--    still asks the register itself (`app.dial_facts()`).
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
