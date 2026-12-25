-- fu-chat-readers: a customer's chat is read by who works with their leads, writes to them or
-- handles their privacy case; whoever only opens the customer has the times of it, never the words.

-- 1. app.privacy_case_customer(customer, company): whether a person of that customer has a privacy
--    case in hand in the company, for whoever handles its cases (privacy.write). The policy below
--    asks it. False for everybody else, for a case that is closed and with no context.
create function app.privacy_case_customer(p_account uuid, p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(app.user_id() is not null
     and app.has_perm('privacy.write:entity')
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.privacy_requests r
                  where r.entity_id = p_entity and r.state in ('received', 'in_progress')
                    and (exists (select 1 from public.account_contacts ac
                                  where ac.contact_id = r.contact_id and ac.account_id = p_account)
                      or exists (select 1 from public.opportunities o
                                  where o.id = r.opportunity_id and o.account_id = p_account))), false)
$$;
--> statement-breakpoint
revoke execute on function app.privacy_case_customer(uuid, smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_case_customer(uuid, smallint) to app_user, app_reader;
--> statement-breakpoint

-- 2. The chats. Whoever may open the customer in the company, as before, and besides reads one of
--    their leads there that is not put away (the leads' own rule), or may write to them. Or whoever
--    handles a privacy case of theirs. A chat with no
--    customer stays with messaging.send for the company. The messages, the files in them and the
--    visit times offered in a chat follow the chat. What a request may do is asked once; only then
--    is a row looked at. Each exists also tests the row's own account_id, so it stays an index
--    probe rather than a hashed plan over every customer or lead.
drop policy whatsapp_threads_read on whatsapp_threads;
--> statement-breakpoint
create policy whatsapp_threads_read on whatsapp_threads for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (id = (select app.agent_thread_id())
    or ((select app.agent_thread_id()) is null and not (select app.is_agent_request())))
  and case when account_id is null then (select app.has_perm('messaging.send:entity'))
      else (exists (select 1 from account_entities ae
                     where ae.account_id = whatsapp_threads.account_id
                       and ae.entity_id = whatsapp_threads.entity_id
                       and whatsapp_threads.account_id is not null)
            and ((select app.has_perm('messaging.send:entity'))
              or (select app.is_agent_request())
              or ((select app.has_perm('crm.lead.read:own'))
                  and exists (select 1 from opportunities o
                               where o.account_id = whatsapp_threads.account_id
                                 and o.entity_id = whatsapp_threads.entity_id
                                 and o.archived_at is null
                                 and whatsapp_threads.account_id is not null))
              or ((select app.has_perm('messaging.send:own'))
                  and app.whatsapp_send_scope_ok(entity_id, account_id, opportunity_id))))
        or ((select app.has_perm('privacy.write:entity'))
            and app.privacy_case_customer(account_id, entity_id))
      end);
--> statement-breakpoint

-- 3. app.whatsapp_customer_facts(company, customer): when a customer last wrote on WhatsApp, when
--    the company last wrote to them and how far that got: for a person who may open the customer and
--    not their chats. Times and a delivery state; never a word, a number, a name or what a message
--    was about. No row when there is no chat, or for a customer the person may not open. A message
--    WhatsApp was given and never answered for is not delivered, as the chat itself shows it.
create function app.whatsapp_customer_facts(p_entity smallint, p_account uuid)
  returns table (customer_wrote_at timestamptz, we_wrote_at timestamptz, status text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('crm.account.read:own') or app.has_perm('crm.lead.read:own')) then
    raise exception 'crm.account.read, by a person, is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.account_entities ae
                  where ae.account_id = p_account and ae.entity_id = p_entity
                    and (app.scope_ok('crm.account.read', ae.owner_id, ae.team_id)
                      or exists (select 1 from public.opportunities o
                                  where o.account_id = ae.account_id and o.entity_id = ae.entity_id
                                    and o.archived_at is null
                                    and app.scope_ok('crm.lead.read', o.owner_id, o.team_id)))) then
    return;
  end if;
  return query
    with chats as (
      select t.id, t.entity_id, t.last_inbound_at from public.whatsapp_threads t
       where t.account_id = p_account and t.entity_id = p_entity),
    ours as (
      select l.created_at, l.status
        from chats c
       cross join lateral (
         select m.created_at,
                case when m.status = 'queued'
                      and m.send_attempted_at < pg_catalog.now() - interval '2 minutes'
                     then 'failed' else m.status end as status
           from public.whatsapp_messages m
          where m.thread_id = c.id and m.entity_id = c.entity_id and m.direction = 'outbound'
          order by m.created_at desc, m.id desc
          limit 1) l
       order by l.created_at desc
       limit 1)
    select (select max(c.last_inbound_at) from chats c),
           (select o.created_at from ours o), (select o.status from ours o)
     where exists (select 1 from chats);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_customer_facts(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_customer_facts(smallint, uuid) to app_user, app_reader;
