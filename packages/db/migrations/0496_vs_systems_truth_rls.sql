-- "Is everything working?" says Yes only for what is shown to work (docs/runs/phase7/
-- vs-settings-systems.md, the fix round), so the health check answers what it left out: when each
-- system's messages last went through, every failure by its cause however old, since when Tally is
-- closed on a computer, who stopped an assistant and whether the group's limit is spent. And a form
-- that is connected has the leads that waited for it read, and one let go leaves none behind.

-- 1. Who switched a setting of the assistants off, and when: written here for every writer, kept
--    while it stays off and gone once it is on again. No request role may write the two columns.
create or replace function app.agent_configs_stopped() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.enabled then
    new.stopped_at := null;
    new.stopped_by := null;
  elsif tg_op = 'INSERT' or old.enabled then
    new.stopped_at := pg_catalog.now();
    new.stopped_by := app.user_id();
  else
    new.stopped_at := old.stopped_at;
    new.stopped_by := old.stopped_by;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_configs_stopped() from public, readonly_reporter;
--> statement-breakpoint
create trigger agent_configs_stopped before insert or update on agent_configs
  for each row execute function app.agent_configs_stopped();
--> statement-breakpoint

--    When its daily limit was last raised or first given, in the same way: a run refused for the
--    limit before that no longer says that it is off for the day. A limit made lower, or left as it
--    is by a change of something else, keeps the moment it had.
create or replace function app.agent_configs_limit_raised() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.limit_raised_at := case when new.daily_spend_cap_paise is not null then pg_catalog.now() end;
  elsif new.daily_spend_cap_paise is distinct from old.daily_spend_cap_paise
        and (old.daily_spend_cap_paise is null or new.daily_spend_cap_paise is null
             or new.daily_spend_cap_paise > old.daily_spend_cap_paise) then
    new.limit_raised_at := pg_catalog.now();
  else
    new.limit_raised_at := old.limit_raised_at;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_configs_limit_raised() from public, readonly_reporter;
--> statement-breakpoint
create trigger agent_configs_limit_raised before insert or update on agent_configs
  for each row execute function app.agent_configs_limit_raised();
--> statement-breakpoint

--    The assistants whose limit for all companies together is spent today (IST), by their names
--    alone. The spend is every company's, so a request of one company is told yes or no and never
--    an amount, nor whose it is; the day and the limit are read here, not taken from the caller.
create or replace function app.agent_group_limits_spent() returns text[]
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_today timestamptz := pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'Asia/Kolkata')
                         at time zone 'Asia/Kolkata';
begin
  if app.user_id() is null
     or not (app.has_perm('agents.killswitch:all') or app.has_perm('agents.autonomy.write:all')) then
    raise exception 'agents.killswitch:all or agents.autonomy.write:all is required'
      using errcode = '42501';
  end if;
  return (
    select coalesce(pg_catalog.array_agg(c.agent order by c.agent), '{}'::text[])
      from public.agent_configs c
     where c.agent is not null and c.action_type is null and c.entity_id is null
       and c.daily_spend_cap_paise is not null
       and c.daily_spend_cap_paise <= (
         select coalesce(pg_catalog.sum(d.paise), 0)
           from public.entities e
           cross join lateral (
             select pg_catalog.sum(r.cost_paise) as paise from public.agent_runs r
              where r.agent = c.agent and r.entity_id = e.id and r.created_at >= v_today) d));
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_group_limits_spent() from public, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.agent_group_limits_spent() to app_user, app_reader;
--> statement-breakpoint

-- 2. Since when Tally is closed for a company, as its computer's signs say: from the first sign
--    that says so to the first that says otherwise. A company closed already counts from its last
--    sign, the earliest anybody knows of.
update tally_connector_companies set unreachable_since = reported_at where reachable is false;
--> statement-breakpoint
create or replace function app.tally_company_unreachable() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.reachable is distinct from false then
    new.unreachable_since := null;
  elsif tg_op = 'INSERT' or old.reachable is distinct from false then
    new.unreachable_since := pg_catalog.now();
  else
    new.unreachable_since := old.unreachable_since;
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_company_unreachable() from public, readonly_reporter;
--> statement-breakpoint
create trigger tally_company_unreachable before insert or update on tally_connector_companies
  for each row execute function app.tally_company_unreachable();
--> statement-breakpoint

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
--      or for a WhatsApp number of no company alone, went nowhere and shows nothing;
--    - `forms`, how many lead forms are connected (null for a system that has none);
--    - `failures`, every failed message by its cause, whatever its age and place in the list, with
--      the oldest, and the newest 50 that this request may put back. A lead form's own causes count
--      the leads in the messages, and any other the messages. A message whose form has been
--      connected since is no longer one of a form nobody connected. Beside them, as
--      `number_unknown`, the WhatsApp messages of the last day to a number no company has, which
--      nobody saw though their delivery was handled;
--    - `unknownNumber`, those messages for as long as their payload is kept, newest first.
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
  v_unknown jsonb;
  v_unknown_day jsonb;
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
  with unknown as (
    -- Of a delivery that reached one company as well, only the messages to the other numbers.
    select w.id, w.received_at, m.n
      from public.webhook_inbox w
      cross join lateral (
        select count(*)::integer as n
          from jsonb_path_query(w.payload_json, 'lax $.entry[*].changes[*].value'::jsonpath) as v(value)
          cross join lateral jsonb_path_query(v.value, 'lax $.messages[*]'::jsonpath) as one(message)
         where w.entity_id is null
            or not exists (select 1 from public.entity_channels ec
                            where ec.channel = 'whatsapp' and ec.is_active
                              and ec.provider_ref = v.value #>> '{metadata,phone_number_id}')) m
     where w.error_code = 'whatsapp_number_unknown' and m.n > 0
  )
  select jsonb_build_object(
           'total', coalesce(pg_catalog.sum(u.n), 0)::integer,
           'items', (select coalesce(jsonb_agg(jsonb_build_object(
                              'inboxId', l.id, 'receivedAt', l.received_at, 'messages', l.n)
                              order by l.received_at desc, l.id desc), '[]'::jsonb)
                       from (select * from unknown order by received_at desc, id desc limit v_limit) l)),
         case when pg_catalog.count(*) filter (where u.received_at >= v_since) > 0 then
           jsonb_build_array(jsonb_build_object(
             'cause', 'number_unknown',
             'count', (pg_catalog.sum(u.n) filter (where u.received_at >= v_since))::integer,
             'oldestAt', pg_catalog.min(u.received_at) filter (where u.received_at >= v_since),
             'again', '[]'::jsonb))
         else '[]'::jsonb end
    into v_unknown, v_unknown_day
    from unknown u;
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
                                  and (w.error_code is null or w.entity_id is not null
                                       or w.error_code not in ('no_handler', 'whatsapp_number_unknown'))
                                order by w.processed_at desc limit 1),
           'forms', case when p.provider in ('meta_leadgen', 'google_leadform')
                         then (select count(*)::integer from public.ingest_sources s
                                where s.provider = p.provider and s.archived_at is null) end,
           'failures', coalesce(v_failures -> p.provider, '[]'::jsonb)
                       || case p.provider when 'meta_whatsapp' then v_unknown_day
                               else '[]'::jsonb end) order by p.ord), '[]'::jsonb)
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
                            'unknownNumber', v_unknown);
end
$$;
--> statement-breakpoint

-- 5. A lead form belongs to one company or to nobody, and its messages follow it: disconnected, it is
--    nobody's again, and so are the messages of it that still wait. A message being read, a form
--    connected and a form let go at the same moment are put one after the other by a lock on the
--    form, taken by all three before they look at the form or at its messages.
create or replace function app.webhook_form_lock(p_provider text, p_forms text[]) returns void
  language plpgsql volatile set search_path = '' as $$
declare
  v_form text;
begin
  -- In one order, so that two messages with several forms never wait for each other.
  for v_form in select distinct f.id from unnest(p_forms) f(id) where f.id is not null order by 1 loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('lead_form:' || p_provider || ':' || v_form, 0));
  end loop;
end
$$;
--> statement-breakpoint
revoke execute on function app.webhook_form_lock(text, text[]) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

--    The guard of 0161 kept, with one way more: a message not handled yet may lose the company it
--    was filed under, only to none and only by the two functions below, which say so for their own
--    statement.
create or replace function app.webhook_inbox_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if pg_catalog.current_setting('app.webhook_retention', true) = 'purge' then
      return old;
    end if;
    raise exception 'webhook_inbox rows are removed only by the purge'
      using errcode = 'insufficient_privilege';
  end if;
  if (new.id, new.provider, new.provider_event_id, new.received_at, new.signature_ok,
      new.payload_sha256)
     is distinct from
     (old.id, old.provider, old.provider_event_id, old.received_at, old.signature_ok,
      old.payload_sha256) then
    raise exception 'only the delivery and purge columns of webhook_inbox may change'
      using errcode = 'insufficient_privilege';
  end if;
  if new.payload_json is distinct from old.payload_json
     and not (new.payload_json is null and new.payload_purged_at is not null) then
    raise exception 'a stored payload is only ever removed' using errcode = 'insufficient_privilege';
  end if;
  if old.payload_purged_at is not null and new.payload_purged_at is distinct from old.payload_purged_at then
    raise exception 'a purge is never undone' using errcode = 'insufficient_privilege';
  end if;
  if old.processed_at is not null
     and (new.processed_at, new.failed_at, new.error_code)
         is distinct from (old.processed_at, old.failed_at, old.error_code) then
    raise exception 'a processed delivery stays processed' using errcode = 'insufficient_privilege';
  end if;
  if old.entity_id is not null and new.entity_id is distinct from old.entity_id
     and not (new.entity_id is null and new.processed_at is null
              and coalesce(pg_catalog.current_setting('app.webhook_form_let_go', true), '') = 'yes') then
    raise exception 'a delivery keeps the company its handler named'
      using errcode = 'insufficient_privilege';
  end if;
  if new.attempts < old.attempts or new.attempts_at_replay < old.attempts_at_replay then
    raise exception 'attempts are only ever counted up' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint

--    The outcome of one row, as 0161 left it, but for a lead form's message that is set aside: its
--    forms are looked at once more, under their lock. Filed under a company that has let the form go
--    meanwhile, it is filed under none; and where the form has been connected while it was read, so
--    that what it was set aside for no longer holds, it waits to be read again at once (within its
--    ten tries) instead of failing.
create or replace function app.webhook_mark(p_id uuid, p_lease text, p_outcome text,
                                            p_error_code text, p_entity smallint)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_changed integer;
  v_provider text;
  v_forms text[];
  v_filed smallint;
  v_unconnected boolean;
  v_let_go boolean := false;
  v_again boolean := false;
begin
  if not app.has_perm('webhooks.process:all') then
    raise exception 'webhooks.process:all is required' using errcode = '42501';
  end if;
  if p_outcome not in ('processed', 'failed', 'released') then
    raise exception 'unknown outcome %', p_outcome using errcode = '22023';
  end if;
  if p_outcome = 'failed' and p_error_code is null then
    raise exception 'a failure has a code' using errcode = '22023';
  end if;
  if p_lease is null and p_outcome <> 'failed' then
    raise exception 'only a failure is recorded without a lease' using errcode = '22023';
  end if;
  if p_entity is not null
     and not exists (select 1 from public.entities e where e.id = p_entity) then
    raise exception 'no such company' using errcode = '23503';
  end if;
  if p_outcome = 'failed' then
    select w.provider, app.webhook_form_ids(w.provider, w.payload_json) into v_provider, v_forms
      from public.webhook_inbox w where w.id = p_id;
    if pg_catalog.cardinality(v_forms) > 0 then
      perform app.webhook_form_lock(v_provider, v_forms);
      select coalesce(w.entity_id, p_entity) into v_filed
        from public.webhook_inbox w where w.id = p_id;
      v_let_go := v_filed is not null and not exists (
        select 1 from public.ingest_sources s
         where s.provider = v_provider and s.external_id = any (v_forms)
           and s.archived_at is null and s.entity_id = v_filed);
      v_unconnected := exists (
        select 1 from unnest(v_forms) f(id)
         where not exists (select 1 from public.ingest_sources s
                            where s.provider = v_provider and s.external_id = f.id
                              and s.archived_at is null));
      v_again := p_lease is not null and not v_unconnected
                 and (v_let_go or p_error_code = 'form_unmapped');
      if v_let_go then
        perform pg_catalog.set_config('app.webhook_form_let_go', 'yes', true);
      end if;
    end if;
  end if;
  update public.webhook_inbox w
     set processed_at = case when p_outcome = 'processed' then pg_catalog.now() end,
         failed_at = case when p_outcome = 'failed' and not v_again then pg_catalog.now() end,
         error_code = case when p_outcome = 'released' or v_again then w.error_code
                           when v_let_go and v_unconnected then 'form_unmapped'
                           else p_error_code end,
         entity_id = case when not v_let_go then coalesce(w.entity_id, p_entity) end,
         claimed_until = null,
         retry_at = case when v_again then pg_catalog.now()
                         when p_outcome = 'released'
                         then pg_catalog.now()
                              + least(30, pg_catalog.power(2, least(greatest(
                                  w.attempts - w.attempts_at_replay - 1, 0), 5))::integer)
                                * interval '1 minute' end
   where w.id = p_id and w.processed_at is null and w.failed_at is null
     and case when p_lease is null
              then w.claimed_until is null or w.claimed_until <= pg_catalog.now()
              else w.claimed_until = p_lease::timestamptz end;
  get diagnostics v_changed = row_count;
  if v_let_go then
    perform pg_catalog.set_config('app.webhook_form_let_go', '', true);
  end if;
  return v_changed = 1;
end
$$;
--> statement-breakpoint

--    A form that was just disconnected, in the transaction that disconnects it (`crm.source.archive`,
--    `crm.sources.write:all`): the messages of it that wait or were set aside, filed under the
--    company that lets it go, go back to nobody and to `form_unmapped`, so the next company that
--    connects it has them read. One that also names a form this company still has stays as it is. Only
--    a form of a company of the request, only once it is disconnected, and never a message filed
--    under another company. Answers how many.
create or replace function app.ingest_source_let_go(p_source uuid) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_source public.ingest_sources%rowtype;
  v_changed integer;
begin
  if app.user_id() is null or not app.has_perm('crm.sources.write:all') then
    raise exception 'crm.sources.write:all is required' using errcode = '42501';
  end if;
  select s.* into v_source from public.ingest_sources s
   where s.id = p_source and s.archived_at is not null
     and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_source.provider not in ('meta_leadgen', 'google_leadform') then
    return 0;
  end if;
  perform app.webhook_form_lock(v_source.provider, array[v_source.external_id]);
  perform pg_catalog.set_config('app.webhook_form_let_go', 'yes', true);
  update public.webhook_inbox w
     set error_code = case when w.failed_at is not null then 'form_unmapped' else w.error_code end,
         entity_id = null
   where w.processed_at is null and w.provider = v_source.provider
     and w.entity_id = v_source.entity_id
     and v_source.external_id = any (app.webhook_form_ids(w.provider, w.payload_json))
     and not exists (
       select 1 from public.ingest_sources s
        where s.provider = w.provider and s.archived_at is null and s.entity_id = w.entity_id
          and s.external_id = any (app.webhook_form_ids(w.provider, w.payload_json)));
  get diagnostics v_changed = row_count;
  perform pg_catalog.set_config('app.webhook_form_let_go', '', true);
  return v_changed;
end
$$;
--> statement-breakpoint
revoke execute on function app.ingest_source_let_go(uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.ingest_source_let_go(uuid) to app_user;
--> statement-breakpoint

-- 6. The messages set aside for one lead form are put back to be read, in the transaction that
--    connects it or mends what held them up (`crm.source.set`, `crm.sources.write:all`): only those
--    that name this very form, only while it is connected to a company of the request, and never one
--    already filed under another company. Of the causes named, only these four are a form's own; any
--    other failure is Process again's (`app.webhook_replay()`). At most 1,000 at a time, oldest
--    first, whose ids it answers; the caller has them read, and the sweep reads what it does not.
create or replace function app.ingest_source_release(p_source uuid, p_causes text[])
  returns table (inbox_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_source public.ingest_sources%rowtype;
begin
  if app.user_id() is null or not app.has_perm('crm.sources.write:all') then
    raise exception 'crm.sources.write:all is required' using errcode = '42501';
  end if;
  select s.* into v_source from public.ingest_sources s
   where s.id = p_source and s.archived_at is null
     and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_source.provider not in ('meta_leadgen', 'google_leadform') then
    return;
  end if;
  -- One being set aside this moment is waited for, and found.
  perform app.webhook_form_lock(v_source.provider, array[v_source.external_id]);
  return query
    with due as (
      select w.id from public.webhook_inbox w
       where w.failed_at is not null and w.payload_json is not null
         and w.provider = v_source.provider
         and w.error_code = any (p_causes)
         and w.error_code in ('form_unmapped', 'form_map_incomplete', 'page_token_missing',
                              'page_token_refused')
         and (w.entity_id is null or w.entity_id = v_source.entity_id)
         and v_source.external_id = any (app.webhook_form_ids(w.provider, w.payload_json))
       order by w.received_at, w.id
       limit 1000
         for update),
    put_back as (
      update public.webhook_inbox w
         set failed_at = null, error_code = null, claimed_until = null,
             retry_at = pg_catalog.now(), attempts_at_replay = w.attempts
        from due where w.id = due.id
      returning w.id, w.received_at)
    select p.id from put_back p order by p.received_at, p.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.ingest_source_release(uuid, text[]) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.ingest_source_release(uuid, text[]) to app_user;
--> statement-breakpoint

-- 7. What became of messages put back for a form (`crm.sources.write:all`, the form's own company in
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
