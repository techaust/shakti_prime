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
