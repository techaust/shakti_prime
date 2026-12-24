-- The leads that wait are counted, not the messages that hold them (docs/runs/phase7/
-- vs-settings-systems.md, the fix round): Facebook may send several in one message.

-- 3. The form of each lead a lead form's message names, as its handler reads them
--    (`workers/webhooks/lead-forms.ts`): one for Google, and one for every lead of Facebook's list,
--    so their number is the number of leads.
create or replace function app.webhook_form_ids(p_provider text, p_payload jsonb) returns text[]
  language sql immutable set search_path = '' as $$
  select coalesce(array_agg(f.id #>> '{}'), '{}'::text[])
    from jsonb_path_query(p_payload, case p_provider
           when 'meta_leadgen' then 'lax $.entry[*].changes[*].value.form_id'
           else 'lax $.form_id' end::jsonpath) as f(id)
   where p_provider in ('meta_leadgen', 'google_leadform')
$$;
--> statement-breakpoint
revoke execute on function app.webhook_form_ids(text, jsonb) from public, readonly_reporter;
--> statement-breakpoint

-- 4. Integration Health's messages, as 0442 left it (counts of the last day, what waits, the newest
--    failures and whether this request may put each back), with what the answer rests on:
--    - `lastReceivedAt`, and `lastProcessedAt` of a message its handler took: one with no handler,
--      or for a WhatsApp number of no company, went nowhere and shows nothing;
--    - `forms`, how many lead forms are connected (null for a system that has none);
--    - `failures`, every failed message by its cause, whatever its age and place in the list, with
--      the oldest, and the newest 50 that this request may put back. A lead form's own causes count
--      the leads in the messages, and any other the messages. A message whose form has been
--      connected since is no longer one of a form nobody connected.
create or replace function app.webhook_health(p_limit integer)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := pg_catalog.now() - interval '24 hours';
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  v_providers jsonb;
  v_failures jsonb;
  v_total integer;
  v_items jsonb;
  v_group boolean;
begin
  if app.user_id() is null or not app.has_perm('admin.integrations.write:all') then
    raise exception 'admin.integrations.write:all is required' using errcode = '42501';
  end if;
  v_group := app.request_covers_group();
  with failed as (
    select w.id, w.provider, w.received_at, w.failed_at,
           v_group or coalesce(w.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])), false)
             as may,
           case when w.error_code in ('page_token_missing', 'page_token_refused') then 'page_access'
                when w.error_code = 'form_map_incomplete' then 'form_not_matched'
                when w.error_code = 'form_unmapped' and l.unconnected > 0 then 'form_not_connected'
                else 'other' end as cause,
           case when w.error_code = 'form_unmapped' and l.unconnected > 0 then l.unconnected
                when w.error_code in ('page_token_missing', 'page_token_refused',
                                      'form_map_incomplete') then greatest(l.leads, 1)
                else 1 end as n
      from public.webhook_inbox w
      cross join lateral (
        select count(*)::integer as leads,
               (count(*) filter (where not exists (
                  select 1 from public.ingest_sources s
                   where s.provider = w.provider and s.external_id = f.id
                     and s.archived_at is null)))::integer as unconnected
          from unnest(case when w.error_code in ('form_unmapped', 'form_map_incomplete',
                                                 'page_token_missing', 'page_token_refused')
                           then app.webhook_form_ids(w.provider, w.payload_json) end) f(id)) l
     where w.failed_at is not null
  ), by_cause as (
    select f.provider, f.cause, pg_catalog.sum(f.n)::integer as n, pg_catalog.min(f.received_at) as oldest,
           coalesce((pg_catalog.array_agg(f.id order by f.failed_at desc, f.id desc)
                       filter (where f.may))[1:50], '{}'::uuid[]) as again
      from failed f group by f.provider, f.cause
  )
  select coalesce(jsonb_object_agg(g.provider, g.failures), '{}'::jsonb) into v_failures
    from (select c.provider,
                 jsonb_agg(jsonb_build_object('cause', c.cause, 'count', c.n, 'oldestAt', c.oldest,
                                              'again', to_jsonb(c.again)) order by c.cause) as failures
            from by_cause c group by c.provider) g;
  select coalesce(jsonb_agg(jsonb_build_object(
           'provider', p.provider,
           'received24h', (select count(*)::integer from public.webhook_inbox w
                            where w.provider = p.provider and w.received_at >= v_since),
           'processed24h', (select count(*)::integer from public.webhook_inbox w
                             where w.provider = p.provider and w.processed_at >= v_since),
           'failed24h', (select count(*)::integer from public.webhook_inbox w
                          where w.provider = p.provider and w.failed_at >= v_since),
           'waiting', q.waiting,
           'oldestWaitingAt', q.oldest,
           'lastReceivedAt', (select pg_catalog.max(w.received_at) from public.webhook_inbox w
                               where w.provider = p.provider),
           'lastProcessedAt', (select w.processed_at from public.webhook_inbox w
                                where w.provider = p.provider and w.processed_at is not null
                                  and (w.error_code is null
                                       or w.error_code not in ('no_handler', 'whatsapp_number_unknown'))
                                order by w.processed_at desc limit 1),
           'forms', case when p.provider in ('meta_leadgen', 'google_leadform')
                         then (select count(*)::integer from public.ingest_sources s
                                where s.provider = p.provider and s.archived_at is null) end,
           'failures', coalesce(v_failures -> p.provider, '[]'::jsonb)) order by p.ord), '[]'::jsonb)
    into v_providers
    from unnest(array['meta_whatsapp', 'meta_leadgen', 'google_leadform', 'exotel_status',
                      'exotel_incoming', 'livekit']) with ordinality as p(provider, ord)
    cross join lateral (
      select count(*)::integer as waiting, pg_catalog.min(w.received_at) as oldest
        from public.webhook_inbox w
       where w.provider = p.provider and w.processed_at is null and w.failed_at is null) q;
  select count(*)::integer into v_total from public.webhook_inbox w where w.failed_at is not null;
  select coalesce(jsonb_agg(jsonb_build_object(
           'inboxId', f.id, 'provider', f.provider, 'errorCode', f.error_code,
           'attempts', f.attempts, 'receivedAt', f.received_at, 'failedAt', f.failed_at,
           'canProcessAgain', v_group or coalesce(
             f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])), false))
           order by f.failed_at desc, f.id desc), '[]'::jsonb)
    into v_items
    from (select w.id, w.provider, w.error_code, w.attempts, w.received_at, w.failed_at,
                 w.entity_id
            from public.webhook_inbox w
           where w.failed_at is not null
           order by w.failed_at desc, w.id desc
           limit v_limit) f;
  return jsonb_build_object('providers', v_providers,
                            'failed', jsonb_build_object('total', v_total, 'items', v_items));
end
$$;
--> statement-breakpoint

-- 5. What became of messages put back for a form (`crm.sources.write:all`, the form's own company in
--    the request), so the page says how many came in from what is stored: `came_in` made or joined a
--    lead, `tests` are a provider's trial leads, `set_aside` still wait for a person, by their causes,
--    and `waiting` are not read yet. Each counts this form's leads in the message, so a
--    list of Facebook's counts every lead of it. An id that is not one of the form's is not counted.
create or replace function app.ingest_source_outcomes(p_source uuid, p_ids uuid[])
  returns table (came_in integer, tests integer, set_aside integer, causes text[], waiting integer)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_source public.ingest_sources%rowtype;
begin
  if app.user_id() is null or not app.has_perm('crm.sources.write:all') then
    raise exception 'crm.sources.write:all is required' using errcode = '42501';
  end if;
  select s.* into v_source from public.ingest_sources s
   where s.id = p_source and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  return query
    select coalesce(pg_catalog.sum(l.n) filter (where w.processed_at is not null
                      and w.error_code is distinct from 'test_lead'), 0)::integer,
           coalesce(pg_catalog.sum(l.n) filter (where w.processed_at is not null
                      and w.error_code = 'test_lead'), 0)::integer,
           coalesce(pg_catalog.sum(l.n) filter (where w.failed_at is not null), 0)::integer,
           coalesce(pg_catalog.array_agg(distinct w.error_code)
                      filter (where w.failed_at is not null), '{}'::text[]),
           coalesce(pg_catalog.sum(l.n) filter (where w.processed_at is null
                      and w.failed_at is null), 0)::integer
      from public.webhook_inbox w
      cross join lateral (
        select count(*) as n from unnest(app.webhook_form_ids(w.provider, w.payload_json)) f(id)
         where f.id = v_source.external_id) l
     where w.id = any (p_ids) and w.provider = v_source.provider and l.n > 0;
end
$$;
--> statement-breakpoint
revoke execute on function app.ingest_source_outcomes(uuid, uuid[]) from public, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.ingest_source_outcomes(uuid, uuid[]) to app_user, app_reader;
