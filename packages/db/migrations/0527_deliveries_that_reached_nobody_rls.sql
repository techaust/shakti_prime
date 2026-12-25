-- "Is everything working?" said Yes while customers' calls to a number no company has here were
-- dropped (docs/runs/phase7/fu-systems-last.md): they counted as handled, and nothing named them.
--
-- app.webhook_health() as `vs_systems_truth_rls` left it, but for three things. The codes are those of `WEBHOOK_NOTES`,
-- and `webhooks.test.ts` tries each of them here.
-- - `processed24h` and `lastProcessedAt` count a delivery noted with a code only where it reached a
--   company, whatever the code, so that a reason nobody thought of is never taken for one handled.
-- - `failures` names, of the last three days and not one, what reached nobody at every system: messages
--   and calls to a number no company has here, calls to one that two companies have, and calls that do
--   not say what was called.
-- - `reachedNobody`, in place of `unknownNumber`, lists them for as long as their payload is kept,
--   each with its system and why, and beside them the calls whose caller hid the number.
create or replace function app.webhook_health(p_limit integer)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := pg_catalog.now() - interval '24 hours';
  -- How long what was lost is told on the first page (`LOST_FOR_DAYS`).
  v_lost_since timestamptz := pg_catalog.now() - interval '3 days';
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  v_providers jsonb;
  v_failures jsonb;
  v_total integer;
  v_items jsonb;
  v_nobody jsonb;
  v_lost jsonb;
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
  with nobody as (
    select w.id, w.provider, w.received_at, m.n,
           case w.error_code when 'call_number_shared' then 'number_shared'
                             when 'call_unreadable' then 'call_unreadable'
                             when 'caller_number_unreadable' then 'caller_hidden'
                             else 'number_unknown' end as cause
      from public.webhook_inbox w
      cross join lateral (
        -- A call each; of a WhatsApp delivery that reached one company as well, only the messages to
        -- the other numbers.
        select case when w.error_code <> 'whatsapp_number_unknown' then 1 else (
          select count(*)::integer
            from jsonb_path_query(w.payload_json, 'lax $.entry[*].changes[*].value'::jsonpath) as v(value)
            cross join lateral jsonb_path_query(v.value, 'lax $.messages[*]'::jsonpath) as one(message)
           where w.entity_id is null
              or not exists (select 1 from public.entity_channels ec
                              where ec.channel = 'whatsapp' and ec.is_active
                                and ec.provider_ref = v.value #>> '{metadata,phone_number_id}')) end as n) m
     where w.error_code in ('whatsapp_number_unknown', 'call_number_unknown', 'call_number_shared',
                            'call_unreadable', 'caller_number_unreadable')
       and w.payload_json is not null and m.n > 0
       -- The one that came to a company's own number is told to whoever views that company.
       and (w.error_code <> 'caller_number_unreadable'
            or w.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
  )
  select jsonb_build_object(
           'total', (select coalesce(pg_catalog.sum(u.n), 0)::integer from nobody u),
           'items', (select coalesce(jsonb_agg(jsonb_build_object(
                              'inboxId', l.id, 'provider', l.provider, 'cause', l.cause,
                              'receivedAt', l.received_at, 'messages', l.n)
                              order by l.received_at desc, l.id desc), '[]'::jsonb)
                       from (select * from nobody order by received_at desc, id desc limit v_limit) l)),
         (select coalesce(jsonb_object_agg(g.provider, g.causes), '{}'::jsonb)
            from (select c.provider,
                         jsonb_agg(jsonb_build_object('cause', c.cause, 'count', c.n,
                                                      'oldestAt', c.oldest, 'again', '[]'::jsonb)
                                   order by c.cause) as causes
                    from (select u.provider, u.cause, pg_catalog.sum(u.n)::integer as n,
                                 pg_catalog.min(u.received_at) as oldest
                            from nobody u
                           where u.received_at >= v_lost_since and u.cause <> 'caller_hidden'
                           group by u.provider, u.cause) c
                   group by c.provider) g)
    into v_nobody, v_lost;
  select coalesce(jsonb_agg(jsonb_build_object(
           'provider', p.provider,
           'received24h', (select count(*)::integer from public.webhook_inbox w
                            where w.provider = p.provider and w.received_at >= v_since),
           'processed24h', (select count(*)::integer from public.webhook_inbox w
                             where w.provider = p.provider and w.processed_at >= v_since
                               and (w.error_code is null or w.entity_id is not null)),
           'failed24h', (select count(*)::integer from public.webhook_inbox w
                          where w.provider = p.provider and w.failed_at >= v_since),
           'waiting', q.waiting,
           'oldestWaitingAt', q.oldest,
           'lastReceivedAt', (select pg_catalog.max(w.received_at) from public.webhook_inbox w
                               where w.provider = p.provider),
           'lastProcessedAt', (select w.processed_at from public.webhook_inbox w
                                where w.provider = p.provider and w.processed_at is not null
                                  and (w.error_code is null or w.entity_id is not null)
                                order by w.processed_at desc limit 1),
           'forms', case when p.provider in ('meta_leadgen', 'google_leadform')
                         then (select count(*)::integer from public.ingest_sources s
                                where s.provider = p.provider and s.archived_at is null) end,
           'failures', coalesce(v_failures -> p.provider, '[]'::jsonb)
                       || coalesce(v_lost -> p.provider, '[]'::jsonb)) order by p.ord), '[]'::jsonb)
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
                            'failed', jsonb_build_object('total', v_total, 'items', v_items),
                            'reachedNobody', v_nobody);
end
$$;
--> statement-breakpoint
revoke execute on function app.webhook_health(integer) from public, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.webhook_health(integer) to app_user, app_reader;
