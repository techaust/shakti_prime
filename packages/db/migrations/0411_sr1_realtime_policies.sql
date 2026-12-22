-- SR1-L12 (docs/04-architecture-appendix/asvs-l2.md, SECURITY §11 item 5): the Realtime channel
-- policies of docs/04-architecture-appendix/realtime/realtime-policies.sql, as a migration, so no
-- environment drifts from them. Supabase's Realtime schema exists only on a hosted project: where
-- `realtime.messages` is absent (the local Postgres, CI), this migration does nothing. Everything
-- runs through `execute`, since the policies name `realtime.topic()` and `auth.jwt()`, which exist
-- only beside that table.
--
-- Channels are private broadcast channels, and clients only listen:
--   user:{uuid}              one person's notifications       only that person may listen
--   entity:{id}:queue        an entity's call and work queue  anyone whose token names the entity
--   entity:{id}:board        an entity's boards               anyone whose token names the entity
-- Broadcasts are sent after commit by the notify worker (ADR 0005), never by a browser, so the
-- spike-only send policy (realtime/spike-only-latency.sql) is dropped wherever it was left, and
-- readiness is down while it exists (`checkRealtimePoliciesReady`).
do $migration$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;

  execute 'drop policy if exists bos_spike_self_send on realtime.messages';

  -- The helpers live in their own schema, outside `public`, so the Data API never exposes them.
  execute 'create schema if not exists bos_realtime';
  execute 'revoke all on schema bos_realtime from public, anon';
  execute 'grant usage on schema bos_realtime to authenticated';

  -- A token counts only when it is a BOS Realtime token: the audience is checked here as well as
  -- by the signature check, so a mobile or voice token (their own audiences) opens no channel.
  execute $sql$
    create or replace function bos_realtime.claims_ok()
    returns boolean
    language sql
    stable
    set search_path = ''
    as $fn$
      select coalesce(
        (auth.jwt() -> 'aud') @> '"shakti-realtime"'::jsonb
          and (auth.jwt() ->> 'role') = 'authenticated'
          and jsonb_typeof(auth.jwt() -> 'entity_ids') = 'array',
        false
      )
    $fn$
  $sql$;

  -- The entity named by an `entity:{id}:queue` or `entity:{id}:board` topic, or null for any other
  -- topic. The pattern is anchored, so `entity:1:queue:x` or `entity:01:queue` name nothing.
  execute $sql$
    create or replace function bos_realtime.topic_entity(topic text)
    returns int
    language sql
    immutable
    set search_path = ''
    as $fn$
      select case
        when topic ~ '^entity:[1-9][0-9]{0,4}:(queue|board)$'
          then split_part(topic, ':', 2)::int
      end
    $fn$
  $sql$;

  execute 'revoke all on function bos_realtime.claims_ok() from public, anon, service_role';
  execute 'revoke all on function bos_realtime.topic_entity(text) from public, anon, service_role';
  execute 'grant execute on function bos_realtime.claims_ok() to authenticated';
  execute 'grant execute on function bos_realtime.topic_entity(text) to authenticated';

  execute 'drop policy if exists bos_user_channel_listen on realtime.messages';
  execute $sql$
    create policy bos_user_channel_listen
    on realtime.messages
    for select
    to authenticated
    using (
      realtime.messages.extension = 'broadcast'
      and (select bos_realtime.claims_ok())
      and (select realtime.topic()) = 'user:' || (select auth.jwt() ->> 'sub')
    )
  $sql$;

  execute 'drop policy if exists bos_entity_channel_listen on realtime.messages';
  execute $sql$
    create policy bos_entity_channel_listen
    on realtime.messages
    for select
    to authenticated
    using (
      realtime.messages.extension = 'broadcast'
      and (select bos_realtime.claims_ok())
      and (select bos_realtime.topic_entity((select realtime.topic()))) in (
        select value::int
        from jsonb_array_elements_text((select auth.jwt() -> 'entity_ids'))
      )
    )
  $sql$;
end
$migration$;
