-- A record many companies use is written only by a request entitled to all of them, a record of one
-- company only by a request that holds that company (ADR 0016, SECURITY §3.2). These writers asked
-- for a permission alone, so an Executive acting in one company reached the others' records. Each
-- rule is main's latest text with the missing check added; reads do not change, and `alter policy`
-- and `create or replace` keep the roles and the grants.
--
-- 1. Records of the whole group: a request for every active company, as the catalogue and the tax
--    tables need.
alter policy lead_sources_insert on lead_sources
  with check ((select app.has_perm('admin.entities.write:all'))
              and (select app.request_covers_group()));
--> statement-breakpoint
alter policy lead_sources_update on lead_sources
  using ((select app.has_perm('admin.entities.write:all'))
         and (select app.request_covers_group()))
  with check ((select app.has_perm('admin.entities.write:all'))
              and (select app.request_covers_group()));
--> statement-breakpoint
alter policy price_tiers_insert on price_tiers
  with check ((select app.has_perm('pricing.write:entity'))
              and (select app.request_covers_group()));
--> statement-breakpoint
alter policy price_tiers_update on price_tiers
  using ((select app.has_perm('pricing.write:entity'))
         and (select app.request_covers_group()))
  with check ((select app.has_perm('pricing.write:entity'))
              and (select app.request_covers_group()));
--> statement-breakpoint
alter policy warehouses_insert on warehouses
  with check ((select app.has_perm('inventory.stock.adjust:all'))
              and (select app.request_covers_group())
              and created_by = (select app.user_id()));
--> statement-breakpoint
alter policy warehouses_update on warehouses
  using ((select app.has_perm('inventory.stock.adjust:all'))
         and (select app.request_covers_group()))
  with check ((select app.has_perm('inventory.stock.adjust:all'))
              and (select app.request_covers_group()));
--> statement-breakpoint
alter policy bins_insert on bins
  with check ((select app.has_perm('inventory.stock.adjust:all'))
              and (select app.request_covers_group())
              and created_by = (select app.user_id()));
--> statement-breakpoint
alter policy bins_update on bins
  using ((select app.has_perm('inventory.stock.adjust:all'))
         and (select app.request_covers_group()))
  with check ((select app.has_perm('inventory.stock.adjust:all'))
              and (select app.request_covers_group()));
--> statement-breakpoint
-- A new company joins the group; an existing one is changed under its own rule (entities_update).
alter policy entities_insert on entities
  with check ((select app.has_perm('admin.entities.write:all'))
              and (select app.request_covers_group()));
--> statement-breakpoint
-- 2. Records of one company: a team belongs to its company, and one of no company to the group.
alter policy teams_insert on teams
  with check ((select app.has_perm('admin.users.write:all'))
              and (entity_id = any ((select app.entity_ids())::int[])
                   or (entity_id is null and (select app.request_covers_group()))));
--> statement-breakpoint
alter policy teams_update on teams
  using ((select app.has_perm('admin.users.write:all'))
         and (entity_id = any ((select app.entity_ids())::int[])
              or (entity_id is null and (select app.request_covers_group()))))
  with check ((select app.has_perm('admin.users.write:all'))
              and (entity_id = any ((select app.entity_ids())::int[])
                   or (entity_id is null and (select app.request_covers_group()))));
--> statement-breakpoint
-- 3. People. An agent's, a job's or a connector's principal serves the group. A person's follows
--    their `users` row (users_update): changed only by themselves or where every company they work
--    in is in the request. A person who is only now invited has no role yet, so their two rows need
--    a company in the request, and the role that follows needs its own (user_entity_roles_insert).
alter policy principals_insert on principals
  with check ((select app.has_perm('admin.users.write:all'))
              and ((select app.request_covers_group())
                   or (kind = 'user' and cardinality((select app.entity_ids())) > 0)));
--> statement-breakpoint
alter policy principals_update on principals
  using (case when not (select app.has_perm('admin.users.write:all')) then false
              when kind = 'user'
                then id = (select app.user_id()) or app.user_roles_outside_request(id) = '{}'
              else (select app.request_covers_group()) end)
  with check (case when not (select app.has_perm('admin.users.write:all')) then false
                   when kind = 'user'
                     then id = (select app.user_id()) or app.user_roles_outside_request(id) = '{}'
                   else (select app.request_covers_group()) end);
--> statement-breakpoint
alter policy users_insert on users
  with check ((select app.has_perm('admin.users.write:all'))
              and cardinality((select app.entity_ids())) > 0);
--> statement-breakpoint
-- A phone is signed out from any company its person works in, whatever the scope of the grant; a
-- request for the whole group also reaches a person who works in none any more.
alter policy mobile_devices_revoke on mobile_devices
  using (((select app.has_perm('field.device.revoke:all'))
          and (select app.request_covers_group()))
         or (((select app.has_perm('field.device.revoke:all'))
              or (select app.has_perm('field.device.revoke:entity')))
             and exists (select 1 from user_entity_roles uer
                          where uer.user_id = mobile_devices.user_id
                            and uer.entity_id = any ((select app.entity_ids())::int[]))))
  with check (revoked_at is not null
              and (((select app.has_perm('field.device.revoke:all'))
                    and (select app.request_covers_group()))
                   or (((select app.has_perm('field.device.revoke:all'))
                        or (select app.has_perm('field.device.revoke:entity')))
                       and exists (select 1 from user_entity_roles uer
                                    where uer.user_id = mobile_devices.user_id
                                      and uer.entity_id = any ((select app.entity_ids())::int[])))));
--> statement-breakpoint
-- 4. Two definers that put a failed message back. A webhook delivery belongs to no company until
--    its handler names one, so it needs the whole group, or the company it was filed under; the
--    refusal names itself, so the command can say what to choose. An event is its company's: one
--    outside the request answers nothing, as an unknown one does.
create or replace function app.webhook_replay(p_id uuid)
returns table (provider text, attempts integer, error_code text)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_code text;
  v_entity smallint;
begin
  if app.user_id() is null or not app.has_perm('integrations.dlq.replay:all') then
    raise exception 'integrations.dlq.replay:all is required' using errcode = '42501';
  end if;
  select w.error_code, w.entity_id into v_code, v_entity
    from public.webhook_inbox w
   where w.id = p_id and w.failed_at is not null and w.payload_json is not null
     for update;
  if not found then
    return;
  end if;
  if not app.request_covers_group()
     and (v_entity is null
          or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[])))) then
    raise exception 'the delivery is outside the request'
      using errcode = '42501', constraint = 'webhook_outside_request';
  end if;
  return query
    update public.webhook_inbox w
       set failed_at = null, error_code = null, claimed_until = null,
           retry_at = pg_catalog.now(), attempts_at_replay = w.attempts
     where w.id = p_id
    returning w.provider, w.attempts, v_code;
end
$$;
--> statement-breakpoint
create or replace function app.replay_dead_letter(p_event uuid)
returns table (event_entity_id smallint, event_type text, previous_attempts integer,
               was_dead_lettered_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row public.outbox_events%rowtype;
begin
  if app.user_id() is null or not app.has_perm('integrations.dlq.replay:all') then
    raise exception 'integrations.dlq.replay:all is required' using errcode = '42501';
  end if;
  select o.* into v_row from public.outbox_events o
   where o.id = p_event
     and o.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    return;
  end if;
  if v_row.dead_lettered_at is not null then
    perform pg_catalog.set_config('app.dlq_replay', p_event::text, true);
    update public.outbox_events o
       set dead_lettered_at = null, attempts = 0, last_error = null,
           next_attempt_at = null, claimed_until = null,
           replays = o.replays operator(pg_catalog.+) 1
     where o.id = p_event;
    perform pg_catalog.set_config('app.dlq_replay', '', true);
  end if;
  return query select v_row.entity_id, v_row.type, v_row.attempts, v_row.dead_lettered_at;
end
$$;
--> statement-breakpoint
-- Integration Health lists every failed delivery as before, and says of each whether this request
-- may put it back, by the rule of `app.webhook_replay()`, so the page offers Process again only
-- where it can be finished.
create or replace function app.webhook_health(p_limit integer)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := pg_catalog.now() - interval '24 hours';
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
  v_providers jsonb;
  v_total integer;
  v_items jsonb;
  v_group boolean;
begin
  if app.user_id() is null or not app.has_perm('admin.integrations.write:all') then
    raise exception 'admin.integrations.write:all is required' using errcode = '42501';
  end if;
  v_group := app.request_covers_group();
  select coalesce(jsonb_agg(jsonb_build_object(
           'provider', p.provider,
           'received24h', (select count(*)::integer from public.webhook_inbox w
                            where w.provider = p.provider and w.received_at >= v_since),
           'processed24h', (select count(*)::integer from public.webhook_inbox w
                             where w.provider = p.provider and w.processed_at >= v_since),
           'failed24h', (select count(*)::integer from public.webhook_inbox w
                          where w.provider = p.provider and w.failed_at >= v_since),
           'waiting', q.waiting,
           'oldestWaitingAt', q.oldest) order by p.ord), '[]'::jsonb)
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
