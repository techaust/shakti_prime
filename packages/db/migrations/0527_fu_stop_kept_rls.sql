-- A STOP stays in force after its number is erased (docs/runs/phase7/fu-stop-kept.md). The app makes
-- a sign of a number, an HMAC under a secret the database never holds, and hands it over: the
-- database keeps the sign as the last row of a stopped number goes, and turns it back into a stopped
-- number as the number comes in again. No function here takes a number and answers whether it
-- stopped, and none makes a sign.
--
-- What is always so: `whatsapp_stops` holds the sign of a stopped number only while no phone and no
-- chat holds the number itself. While one does, the STOP is on that row: `opted_out_at` of a chat, a
-- withdrawn consent, or a row of `whatsapp_stopped_phones`.
--
-- What is trusted, and to whom: that a sign belongs to the row it is handed with is the app's word,
-- since the database cannot make one. It checks what it can: a sign for every row and every secret in
-- use, one sign for one number, and that no stopped number goes without one.

-- 1. The two tables: read and written only by the definers below; no request role has any right or
--    policy on them (docs/05-database.md §4).
alter table whatsapp_stops enable row level security;
--> statement-breakpoint
alter table whatsapp_stops force row level security;
--> statement-breakpoint
revoke all on whatsapp_stops from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
alter table whatsapp_stopped_phones enable row level security;
--> statement-breakpoint
alter table whatsapp_stopped_phones force row level security;
--> statement-breakpoint
revoke all on whatsapp_stopped_phones from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint

-- 2. The phones and chats whose number was looked at in this transaction before it goes, for the
--    trigger of step 6; as `app.lead_anonymise_scope` names subjects. Ids alone, never a number.
create table app.whatsapp_stop_scope (
  tx xid8 not null,
  row_id uuid not null,
  constraint whatsapp_stop_scope_pkey primary key (tx, row_id)
);
--> statement-breakpoint
revoke all on app.whatsapp_stop_scope from public;
--> statement-breakpoint

-- 3. Whether a number has opted out of WhatsApp, as 0188 answers it, and by the phones that stand as
--    stopped too. Every check before a send asks this one function.
create or replace function app.whatsapp_number_opted_out(p_e164 text, p_stopped_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  with stop as (
    select greatest(p_stopped_at,
                    (select pg_catalog.max(t.opted_out_at) from public.whatsapp_threads t
                      where t.wa_id = pg_catalog.ltrim(p_e164, '+')),
                    (select pg_catalog.max(s.stopped_at) from public.contact_phones cp
                       join public.whatsapp_stopped_phones s on s.contact_phone_id = cp.id
                      where cp.e164 = p_e164)) as at
  )
  select p_e164 is null
      or ((select s.at from stop s) is not null
          and not exists (select 1 from public.contact_phones cp
                            join public.consents g on g.contact_id = cp.contact_id
                           where cp.e164 = p_e164 and g.channel = 'whatsapp'
                             and g.withdrawn_at is null and g.given_at > (select s.at from stop s)))
      or exists (select 1 from public.contact_phones cp
                   join public.consents w on w.contact_id = cp.contact_id
                  where cp.e164 = p_e164 and w.channel = 'whatsapp' and w.withdrawn_at is not null
                    and not exists (select 1 from public.consents g
                                     where g.contact_id = w.contact_id and g.channel = 'whatsapp'
                                       and g.withdrawn_at is null and g.given_at > w.withdrawn_at))
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_number_opted_out(text, timestamptz) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- When the STOP in force on a number was said: the latest that is on record; null when none is.
create or replace function app.whatsapp_number_stopped_at(p_e164 text) returns timestamptz
  language sql stable set search_path = '' as $$
  select case when app.whatsapp_number_opted_out(p_e164, null) then
    greatest((select pg_catalog.max(t.opted_out_at) from public.whatsapp_threads t
               where t.wa_id = pg_catalog.ltrim(p_e164, '+')),
             (select pg_catalog.max(s.stopped_at) from public.contact_phones cp
                join public.whatsapp_stopped_phones s on s.contact_phone_id = cp.id
               where cp.e164 = p_e164),
             (select pg_catalog.max(w.withdrawn_at) from public.contact_phones cp
                join public.consents w on w.contact_id = cp.contact_id
               where cp.e164 = p_e164 and w.channel = 'whatsapp')) end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_number_stopped_at(text) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- The day a STOP was said, in India, and the last second of a day there: only the day is kept with a
-- sign, so a STOP that comes back is taken to have been said as late as it can have been.
create or replace function app.whatsapp_stop_day(p_at timestamptz) returns date
  language sql immutable set search_path = '' as $$
  select (p_at at time zone 'Asia/Kolkata')::date
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stop_day(timestamptz) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.whatsapp_stop_day_end(p_day date) returns timestamptz
  language sql immutable set search_path = '' as $$
  select ((p_day + 1)::timestamp at time zone 'Asia/Kolkata') - interval '1 second'
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stop_day_end(date) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- One change of a number's STOP at a time: whoever takes a stopped number away, brings one in, or
-- lifts a STOP holds the number to the end of its transaction, and looks again once it does.
create or replace function app.whatsapp_stop_lock(p_e164 text, p_wait boolean) returns boolean
  language plpgsql volatile set search_path = '' as $$
declare
  v_key bigint := pg_catalog.hashtextextended('whatsapp-stop:' || p_e164, 0);
begin
  if p_wait then
    perform pg_catalog.pg_advisory_xact_lock(v_key);
    return true;
  end if;
  return pg_catalog.pg_try_advisory_xact_lock(v_key);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stop_lock(text, boolean) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 4. A number about to go. For every stopped number of the phones and chats named, the STOP stays:
--    on another phone or chat that still has the number, or, when none does, as the sign the app
--    handed for it. False, with nothing written, when a sign is missing or the number is in use this
--    moment (`p_wait` false, the night's rounds): the caller then leaves the number where it is.
--    `p_signs` is `{"<phone or chat id>": [["<key id>", "<sign>"], ...]}`, the first pair by the
--    secret that signs today. Called by the definers that take a number away, under their locks.
create or replace function app.keep_whatsapp_stops(p_phones uuid[], p_threads uuid[], p_signs jsonb,
                                                   p_wait boolean) returns boolean
  language plpgsql volatile set search_path = '' as $$
declare
  v_number text;
  v_at timestamptz;
  v_rows uuid[];
  v_pair jsonb;
  v_signs jsonb := '[]'::jsonb;
  v_on_phone jsonb := '[]'::jsonb;
  v_on_chat jsonb := '[]'::jsonb;
begin
  for v_number in
    select n.e164
      from (select p.e164 from public.contact_phones p where p.id = any (p_phones)
            union
            select '+' || t.wa_id from public.whatsapp_threads t
             where t.id = any (p_threads) and t.wa_id is not null) n
     where app.whatsapp_number_opted_out(n.e164, null)
     order by n.e164
  loop
    if not app.whatsapp_stop_lock(v_number, p_wait) then
      return false;
    end if;
    -- Again, now that nobody else can change it: a START may have come first.
    v_at := app.whatsapp_number_stopped_at(v_number);
    continue when v_at is null;
    if exists (select 1 from public.contact_phones p
                where p.e164 = v_number and not (p.id = any (p_phones))) then
      v_on_phone := v_on_phone || pg_catalog.jsonb_build_object('number', v_number, 'at', v_at);
      continue;
    end if;
    if exists (select 1 from public.whatsapp_threads t
                where t.wa_id = pg_catalog.ltrim(v_number, '+') and not (t.id = any (p_threads))) then
      v_on_chat := v_on_chat || pg_catalog.jsonb_build_object('number', v_number, 'at', v_at);
      continue;
    end if;
    v_rows := array(select p.id from public.contact_phones p
                     where p.id = any (p_phones) and p.e164 = v_number
                    union all
                    select t.id from public.whatsapp_threads t
                     where t.id = any (p_threads) and t.wa_id = pg_catalog.ltrim(v_number, '+'));
    v_pair := (select p_signs -> r::text -> 0 from pg_catalog.unnest(v_rows) r
                where pg_catalog.jsonb_typeof(p_signs -> r::text -> 0) = 'array' limit 1);
    if v_pair ->> 1 is null then
      return false;
    end if;
    if exists (select 1 from pg_catalog.jsonb_array_elements(v_signs) x where x ->> 'sign' = v_pair ->> 1) then
      raise exception 'one sign was handed for two numbers'
        using errcode = 'check_violation', constraint = 'whatsapp_stop_sign_repeated';
    end if;
    v_signs := v_signs || pg_catalog.jsonb_build_object('key', v_pair ->> 0, 'sign', v_pair ->> 1,
                                                        'day', app.whatsapp_stop_day(v_at));
  end loop;

  insert into public.whatsapp_stopped_phones as s (contact_phone_id, stopped_at)
  select p.id, (x ->> 'at')::timestamptz
    from pg_catalog.jsonb_array_elements(v_on_phone) x
    join public.contact_phones p on p.e164 = x ->> 'number'
   where not (p.id = any (p_phones))
   order by p.id
  on conflict on constraint whatsapp_stopped_phones_pkey
  do update set stopped_at = greatest(s.stopped_at, excluded.stopped_at);
  update public.whatsapp_threads t
     set opted_out_at = greatest(t.opted_out_at, (x ->> 'at')::timestamptz), updated_by = app.user_id()
    from pg_catalog.jsonb_array_elements(v_on_chat) x
   where t.wa_id = pg_catalog.ltrim(x ->> 'number', '+') and not (t.id = any (p_threads));
  insert into public.whatsapp_stops as s (key_id, sign, stopped_on)
  select x ->> 'key', x ->> 'sign', (x ->> 'day')::date from pg_catalog.jsonb_array_elements(v_signs) x
  on conflict on constraint whatsapp_stops_pkey
  do update set stopped_on = greatest(s.stopped_on, excluded.stopped_on);

  insert into app.whatsapp_stop_scope (tx, row_id)
  select pg_catalog.pg_current_xact_id(), r.id
    from (select p.id from public.contact_phones p where p.id = any (p_phones)
          union
          select t.id from public.whatsapp_threads t where t.id = any (p_threads) and t.wa_id is not null) r
  on conflict on constraint whatsapp_stop_scope_pkey do nothing;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.keep_whatsapp_stops(uuid[], uuid[], jsonb, boolean) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 5. A number that came in: phones and chats this request wrote a moment ago, each with its signs,
--    one by every secret in use. A stopped number stands as stopped on them from here on, in every
--    company, and its sign goes from the list. Answers which of the rows stand as stopped, and
--    nothing else. It says nothing of a row the request did not write itself, so a number can be
--    asked about only by entering it, and a missing secret stops the write: a number nobody could
--    look up is never taken for one that did not stop.
create or replace function app.whatsapp_stops_arrived(p_phones uuid[], p_threads uuid[], p_signs jsonb)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_phones uuid[] := coalesce(p_phones, '{}');
  v_threads uuid[] := coalesce(p_threads, '{}');
  v_keys text[];
  v_number text;
  v_numbers text[];
  v_signs text[];
  v_day date;
  v_at timestamptz;
  v_stopped uuid[] := '{}';
begin
  if v_actor is null
     or not (app.has_perm('crm.account.write:own') or app.has_perm('crm.ingest.run:entity')
             or app.has_perm('messaging.process:entity')) then
    raise exception 'crm.account.write, crm.ingest.run or messaging.process is required'
      using errcode = '42501';
  end if;
  if pg_catalog.cardinality(v_phones) + pg_catalog.cardinality(v_threads) > 1000 then
    raise exception 'at most 1000 numbers come in at once' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.unnest(v_phones) i(id)
              where not exists (select 1 from public.contact_phones p
                                 where p.id = i.id and p.created_by = v_actor
                                   and p.created_at = pg_catalog.now()))
     or exists (select 1 from pg_catalog.unnest(v_threads) i(id)
                 where not exists (select 1 from public.whatsapp_threads t
                                    where t.id = i.id and t.created_by = v_actor and t.wa_id is not null
                                      and t.created_at = pg_catalog.now()
                                      and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))) then
    raise exception 'a number is looked up only by the request that wrote it' using errcode = '42501';
  end if;
  v_keys := array(select distinct k ->> 0 from pg_catalog.jsonb_each(coalesce(p_signs, '{}')) s,
                                               pg_catalog.jsonb_array_elements(s.value) k);
  if exists (select 1 from pg_catalog.unnest(v_phones || v_threads) i(id)
              where (select pg_catalog.count(distinct k ->> 0)
                       from pg_catalog.jsonb_array_elements(coalesce(p_signs -> i.id::text, '[]')) k
                      where k ->> 1 ~ '^[A-Za-z0-9_-]{43}$')
                    is distinct from greatest(pg_catalog.cardinality(v_keys), 1)) then
    raise exception 'a number came without its sign'
      using errcode = 'internal_error', constraint = 'whatsapp_stop_unsigned';
  end if;
  if not app.whatsapp_stop_keys_known(v_keys) then
    raise exception 'the list of stopped numbers holds signs of a secret this app does not have'
      using errcode = 'internal_error', constraint = 'whatsapp_stop_key_missing';
  end if;
  -- Held shared by all who bring numbers in; `app.whatsapp_erased_word()` holds it alone.
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('whatsapp-stops', 0));

  -- Read in one statement, so that a number an erasure is taking away at this moment is seen
  -- either on its old rows or on the list.
  v_numbers := array(
    select distinct r.e164
      from (select p.id, p.e164 from public.contact_phones p where p.id = any (v_phones)
            union all
            select t.id, '+' || t.wa_id from public.whatsapp_threads t where t.id = any (v_threads)) r
     where exists (select 1 from pg_catalog.jsonb_array_elements(p_signs -> r.id::text) k
                     join public.whatsapp_stops s on s.key_id = k ->> 0 and s.sign = k ->> 1)
        or exists (select 1 from public.whatsapp_threads o
                    where o.wa_id = pg_catalog.ltrim(r.e164, '+') and o.opted_out_at is not null)
        or exists (select 1 from public.contact_phones o
                     left join public.whatsapp_stopped_phones m on m.contact_phone_id = o.id
                    where o.e164 = r.e164 and o.id <> r.id
                      and (m.contact_phone_id is not null
                           or exists (select 1 from public.consents w
                                       where w.contact_id = o.contact_id and w.channel = 'whatsapp'
                                         and w.withdrawn_at is not null)))
     order by 1);

  foreach v_number in array v_numbers loop
    perform app.whatsapp_stop_lock(v_number, true);
    v_signs := array(select k ->> 1
                       from (select p.id from public.contact_phones p
                              where p.id = any (v_phones) and p.e164 = v_number
                             union all
                             select t.id from public.whatsapp_threads t
                              where t.id = any (v_threads) and t.wa_id = pg_catalog.ltrim(v_number, '+')) r,
                            pg_catalog.jsonb_array_elements(p_signs -> r.id::text) k);
    with gone as (
      delete from public.whatsapp_stops s where s.key_id = any (v_keys) and s.sign = any (v_signs)
      returning s.stopped_on)
    select pg_catalog.max(g.stopped_on) into v_day from gone g;
    -- A WhatsApp consent that came in with the number, or was given after the day of the STOP, takes
    -- it off.
    if v_day is not null
       and not exists (select 1 from public.contact_phones cp
                         join public.consents g on g.contact_id = cp.contact_id
                        where cp.e164 = v_number and g.channel = 'whatsapp' and g.withdrawn_at is null
                          and (g.given_at > app.whatsapp_stop_day_end(v_day)
                               or g.given_at > pg_catalog.now() - interval '5 minutes')) then
      v_at := least(app.whatsapp_stop_day_end(v_day), pg_catalog.now());
      insert into public.whatsapp_stopped_phones as s (contact_phone_id, stopped_at)
      select p.id, v_at from public.contact_phones p where p.id = any (v_phones) and p.e164 = v_number
      on conflict on constraint whatsapp_stopped_phones_pkey do nothing;
      -- Before the message that opened the chat, which may be the START that takes it off.
      update public.whatsapp_threads t
         set opted_out_at = least(v_at, t.last_inbound_at - interval '1 second')
       where t.id = any (v_threads) and t.wa_id = pg_catalog.ltrim(v_number, '+');
    end if;
    v_at := app.whatsapp_number_stopped_at(v_number);
    continue when v_at is null;
    update public.whatsapp_threads t
       set opted_out_at = least(v_at, t.last_inbound_at - interval '1 second')
     where t.id = any (v_threads) and t.wa_id = pg_catalog.ltrim(v_number, '+') and t.opted_out_at is null;
    v_stopped := v_stopped
      || array(select p.id from public.contact_phones p where p.id = any (v_phones) and p.e164 = v_number)
      || array(select t.id from public.whatsapp_threads t
                where t.id = any (v_threads) and t.wa_id = pg_catalog.ltrim(v_number, '+'));
  end loop;
  return v_stopped;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stops_arrived(uuid[], uuid[], jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_stops_arrived(uuid[], uuid[], jsonb) to app_user;
--> statement-breakpoint

-- Whether the list holds signs of no secret but those named, for the lookup above and for the
-- readiness check: it answers of the ids alone, and an empty list answers as a full one does.
create or replace function app.whatsapp_stop_keys_known(p_keys text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  with recursive held as (
    (select s.key_id from public.whatsapp_stops s order by s.key_id limit 1)
    union all
    select (select s.key_id from public.whatsapp_stops s where s.key_id > h.key_id order by s.key_id limit 1)
      from held h where h.key_id is not null
  )
  select not exists (select 1 from held h
                      where h.key_id is not null and not (h.key_id = any (coalesce(p_keys, '{}'))))
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stop_keys_known(text[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_stop_keys_known(text[]) to app_user;
--> statement-breakpoint

-- 6. Whatever takes a number off a phone or a chat, today or later: a stopped one goes only through
--    `app.keep_whatsapp_stops()`, in the same transaction. A number that did not stop goes freely.
create or replace function app.whatsapp_stop_leaves() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_number text;
begin
  if tg_table_name = 'contact_phones' then
    if tg_op = 'UPDATE' and new.e164 is not distinct from old.e164 then
      return new;
    end if;
    v_number := old.e164;
  else
    if old.wa_id is null or (tg_op = 'UPDATE' and new.wa_id is not distinct from old.wa_id) then
      return case when tg_op = 'UPDATE' then new else old end;
    end if;
    v_number := '+' || old.wa_id;
  end if;
  delete from app.whatsapp_stop_scope s
   where s.tx = pg_catalog.pg_current_xact_id() and s.row_id = old.id;
  if not found and app.whatsapp_number_opted_out(v_number, null) then
    raise exception 'a number that stopped messages does not go without its sign'
      using errcode = 'check_violation', constraint = 'whatsapp_stop_unsigned';
  end if;
  return case when tg_op = 'UPDATE' then new else old end;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stop_leaves() from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create trigger whatsapp_stop_leaves before delete or update of e164 on contact_phones
  for each row execute function app.whatsapp_stop_leaves();
--> statement-breakpoint
create trigger whatsapp_stop_leaves before delete or update of wa_id on whatsapp_threads
  for each row execute function app.whatsapp_stop_leaves();
--> statement-breakpoint

-- 7. STOP (messaging.opt_out.record), as 0188 wrote it, with two changes: it holds the chats of the
--    number in the order an erasure does, so the two never wait for each other; and it says when the
--    chat was erased meanwhile, since the word must then reach the number another way (step 9).
drop function app.whatsapp_record_opt_out(uuid, timestamptz);
--> statement-breakpoint
create or replace function app.whatsapp_record_opt_out(p_thread uuid, p_at timestamptz)
  returns table (opted_out_at timestamptz, newly boolean, consents_withdrawn int, erased boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_thread public.whatsapp_threads;
  v_at timestamptz := least(coalesce(p_at, pg_catalog.now()), pg_catalog.now());
  v_withdrawn int := 0;
  v_consent record;
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.id = p_thread and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_thread.id is null then
    return;
  end if;
  perform 1 from public.whatsapp_threads t
   where t.id = p_thread or t.wa_id = v_thread.wa_id order by t.id for update;
  select * into v_thread from public.whatsapp_threads t where t.id = p_thread;
  if v_thread.wa_id is null then
    return query select v_thread.opted_out_at, false, 0, v_thread.wa_id is null;
    return;
  end if;
  -- A STOP older than a WhatsApp consent a holder gave since (a delivery of it handled again
  -- later) changes nothing: the consent given after it stands.
  if exists (select 1 from public.contact_phones cp
               join public.consents g on g.contact_id = cp.contact_id
              where cp.e164 = '+' || v_thread.wa_id and g.channel = 'whatsapp'
                and g.withdrawn_at is null and g.given_at > v_at) then
    return query select v_thread.opted_out_at, false, 0, v_thread.wa_id is null;
    return;
  end if;
  if app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    update public.whatsapp_threads t
       set opted_out_at = v_at, updated_by = v_actor
     where t.wa_id = v_thread.wa_id and t.opted_out_at is null;
    return query select coalesce(v_thread.opted_out_at, v_at), false, 0, false;
    return;
  end if;
  for v_consent in
    update public.consents c
       set withdrawn_at = v_at, updated_at = pg_catalog.now(), updated_by = v_actor
     where c.channel = 'whatsapp' and c.withdrawn_at is null
       and c.contact_id in (select cp.contact_id from public.contact_phones cp
                             where cp.e164 = '+' || v_thread.wa_id)
    returning c.id, c.contact_id, c.channel, c.purpose
  loop
    v_withdrawn := v_withdrawn + 1;
    if v_thread.account_id is not null
       and exists (select 1 from public.account_contacts ac
                    where ac.account_id = v_thread.account_id and ac.contact_id = v_consent.contact_id) then
      insert into public.activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id, payload_json)
      values (app.uuid_v7(), v_thread.entity_id, null, v_thread.account_id, 'consent_withdrawn', v_actor,
              pg_catalog.jsonb_build_object('consentId', v_consent.id, 'channel', v_consent.channel,
                                            'purpose', v_consent.purpose));
    end if;
  end loop;
  update public.whatsapp_threads t
     set opted_out_at = v_at, updated_by = v_actor
   where t.wa_id = v_thread.wa_id;
  return query select v_at, true, v_withdrawn, false;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_record_opt_out(uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_record_opt_out(uuid, timestamptz) to app_user;
--> statement-breakpoint

-- 8. START (messaging.opt_in.record): the STOP of a number comes off, in every company: off every
--    chat and phone, and each holder whose WhatsApp consent was withdrawn has one given again, for
--    service messages alone, since a withdrawn consent stops the number too. An offer needs a consent
--    of its own. Null when nothing changes: the number did not stop, or stopped after `p_at` (a START
--    handled late). Otherwise how many consents were given.
create or replace function app.whatsapp_lift_stop(p_e164 text, p_at timestamptz, p_thread uuid) returns integer
  language plpgsql volatile set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_wa_id text := pg_catalog.ltrim(p_e164, '+');
  v_thread public.whatsapp_threads;
  v_consent record;
  v_id uuid;
  v_given integer := 0;
begin
  perform 1 from public.whatsapp_threads t where t.wa_id = v_wa_id order by t.id for update;
  perform app.whatsapp_stop_lock(p_e164, true);
  if not app.whatsapp_number_opted_out(p_e164, null) then
    return null;
  end if;
  if exists (select 1 from public.whatsapp_threads t where t.wa_id = v_wa_id and t.opted_out_at >= p_at)
     or exists (select 1 from public.contact_phones cp
                  join public.whatsapp_stopped_phones s on s.contact_phone_id = cp.id
                 where cp.e164 = p_e164 and app.whatsapp_stop_day(s.stopped_at) > app.whatsapp_stop_day(p_at))
     or exists (select 1 from public.contact_phones cp
                  join public.consents w on w.contact_id = cp.contact_id
                 where cp.e164 = p_e164 and w.channel = 'whatsapp' and w.withdrawn_at >= p_at) then
    return null;
  end if;
  update public.whatsapp_threads t set opted_out_at = null, updated_by = v_actor
   where t.wa_id = v_wa_id and t.opted_out_at is not null;
  delete from public.whatsapp_stopped_phones s
   using public.contact_phones cp where cp.id = s.contact_phone_id and cp.e164 = p_e164;
  select * into v_thread from public.whatsapp_threads t where t.id = p_thread;
  for v_consent in
    select distinct on (w.contact_id) w.contact_id, w.text_version
      from public.consents w
     where w.channel = 'whatsapp' and w.withdrawn_at is not null
       and w.contact_id in (select cp.contact_id from public.contact_phones cp where cp.e164 = p_e164)
       and not exists (select 1 from public.consents g
                        where g.contact_id = w.contact_id and g.channel = 'whatsapp'
                          and g.withdrawn_at is null and g.given_at > w.withdrawn_at)
     order by w.contact_id, (w.purpose = 'service') desc, w.withdrawn_at desc
  loop
    v_id := app.uuid_v7();
    v_given := v_given + 1;
    insert into public.consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
    values (v_id, v_consent.contact_id, 'whatsapp', 'service', 'whatsapp_opt_in', v_consent.text_version,
            p_at, v_actor);
    if v_thread.account_id is not null
       and exists (select 1 from public.account_contacts ac
                    where ac.account_id = v_thread.account_id and ac.contact_id = v_consent.contact_id) then
      insert into public.activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id, payload_json)
      values (app.uuid_v7(), v_thread.entity_id, null, v_thread.account_id, 'consent_recorded', v_actor,
              pg_catalog.jsonb_build_object('consentId', v_id, 'channel', 'whatsapp',
                                            'purpose', 'service', 'source', 'whatsapp_opt_in'));
    end if;
  end loop;
  return v_given;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_lift_stop(text, timestamptz, uuid) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.whatsapp_record_opt_in(p_thread uuid, p_at timestamptz)
  returns table (newly boolean, consents_given integer, erased boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_thread public.whatsapp_threads;
  v_given integer;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.id = p_thread and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_thread.id is null then
    return;
  end if;
  if v_thread.wa_id is not null then
    v_given := app.whatsapp_lift_stop('+' || v_thread.wa_id,
                                      least(coalesce(p_at, pg_catalog.now()), pg_catalog.now()), p_thread);
  end if;
  -- An erasure may have taken the number while this waited for the chat.
  return query select v_given is not null, coalesce(v_given, 0),
                      (select t.wa_id is null from public.whatsapp_threads t where t.id = p_thread);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_record_opt_in(uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_record_opt_in(uuid, timestamptz) to app_user;
--> statement-breakpoint

-- 9. A STOP or a START whose chat was erased between the message and its handling. The message still
--    names the number, so the word is not lost: first it is put on whatever has the number by now
--    (true), and when nothing does (false), the app hands the sign in a second call, so that no
--    statement holds a number beside its sign. Both hold the whole list alone until the end, since a
--    number coming in at this moment is on no row yet that this could see.
create or replace function app.whatsapp_erased_chat(p_thread uuid, p_at timestamptz) returns timestamptz
  language plpgsql volatile set search_path = '' as $$
declare
  v_thread public.whatsapp_threads;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.id = p_thread and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_thread.id is null or v_thread.wa_id is not null then
    raise exception 'chat % is no erased chat of the request', p_thread using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('whatsapp-stops', 0));
  return v_thread.opted_out_at;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_erased_chat(uuid, timestamptz) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.whatsapp_erased_word(p_thread uuid, p_wa_id text, p_stop boolean, p_at timestamptz)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_at timestamptz := least(coalesce(p_at, pg_catalog.now()), pg_catalog.now());
  v_number text := '+' || p_wa_id;
begin
  perform app.whatsapp_erased_chat(p_thread, v_at);
  if p_wa_id is null or p_wa_id !~ '^[1-9][0-9]{6,14}$' then
    raise exception 'the word names no number' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.contact_phones p where p.e164 = v_number)
     and not exists (select 1 from public.whatsapp_threads t where t.wa_id = p_wa_id) then
    return false;
  end if;
  if p_stop then
    perform app.whatsapp_stop_lock(v_number, true);
    if not app.whatsapp_number_opted_out(v_number, v_at) then
      return true;
    end if;
    update public.whatsapp_threads t set opted_out_at = v_at, updated_by = app.user_id()
     where t.wa_id = p_wa_id and t.opted_out_at is null;
    insert into public.whatsapp_stopped_phones as s (contact_phone_id, stopped_at)
    select p.id, v_at from public.contact_phones p where p.e164 = v_number order by p.id
    on conflict on constraint whatsapp_stopped_phones_pkey
    do update set stopped_at = greatest(s.stopped_at, excluded.stopped_at);
  else
    perform app.whatsapp_lift_stop(v_number, v_at, null);
  end if;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_erased_word(uuid, text, boolean, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_erased_word(uuid, text, boolean, timestamptz) to app_user;
--> statement-breakpoint
create or replace function app.whatsapp_erased_sign(p_thread uuid, p_signs jsonb, p_stop boolean, p_at timestamptz)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_at timestamptz := least(coalesce(p_at, pg_catalog.now()), pg_catalog.now());
  v_stopped timestamptz := app.whatsapp_erased_chat(p_thread, v_at);
begin
  if p_signs -> 0 ->> 1 is null then
    raise exception 'a number came without its sign'
      using errcode = 'internal_error', constraint = 'whatsapp_stop_unsigned';
  end if;
  if p_stop then
    insert into public.whatsapp_stops as s (key_id, sign, stopped_on)
    values (p_signs -> 0 ->> 0, p_signs -> 0 ->> 1, app.whatsapp_stop_day(v_at))
    on conflict on constraint whatsapp_stops_pkey
    do update set stopped_on = greatest(s.stopped_on, excluded.stopped_on);
  elsif v_stopped is null or v_stopped < v_at then
    delete from public.whatsapp_stops s
     using pg_catalog.jsonb_array_elements(p_signs) k
     where s.key_id = k ->> 0 and s.sign = k ->> 1 and s.stopped_on <= app.whatsapp_stop_day(v_at);
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_erased_sign(uuid, jsonb, boolean, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_erased_sign(uuid, jsonb, boolean, timestamptz) to app_user;
--> statement-breakpoint

-- 10. The numbers a call is about to take away that stopped WhatsApp messages, for the app to sign: the
--    phone or chat and its number, and no number that did not stop. More may be named than go; the
--    call itself decides, under its locks. For whoever may make the call itself, and nobody else.
create or replace function app.stopped_rows(p_phones uuid[], p_threads uuid[])
  returns table (row_id uuid, e164 text)
  language sql stable set search_path = '' as $$
  select r.id, r.e164
    from (select p.id, p.e164 from public.contact_phones p where p.id = any (p_phones)
          union all
          select t.id, '+' || t.wa_id from public.whatsapp_threads t
           where t.id = any (p_threads) and t.wa_id is not null) r
   where app.whatsapp_number_opted_out(r.e164, null)
$$;
--> statement-breakpoint
revoke execute on function app.stopped_rows(uuid[], uuid[]) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.privacy_subject_stops(p_entity smallint, p_request uuid)
  returns table (row_id uuid, e164 text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_reach record;
  v_phones uuid[];
begin
  if app.user_id() is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not exists (select 1 from public.privacy_requests r
                     where r.id = p_request and r.entity_id = p_entity
                       and r.kind = 'erasure' and r.state = 'in_progress') then
    raise exception 'the request is no erasure under way in a company of the request' using errcode = '42501';
  end if;
  if (select r.subject_kind from public.privacy_requests r where r.id = p_request) = 'employee' then
    return;
  end if;
  select * into v_reach from app.privacy_case_reach(p_entity, p_request);
  v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_reach.people));
  return query
    select s.row_id, s.e164
      from app.stopped_rows(v_phones, array(
             select t.id from public.whatsapp_threads t
              where t.account_id = any (v_reach.full_accounts || v_reach.person_accounts)
                 or t.contact_phone_id = any (v_phones)
                 or t.wa_id = any (array(select pg_catalog.substr(p.e164, 2) from public.contact_phones p
                                          where p.id = any (v_phones))))) s;
end
$$;
--> statement-breakpoint
revoke execute on function app.privacy_subject_stops(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.privacy_subject_stops(smallint, uuid) to app_user;
--> statement-breakpoint
create or replace function app.stale_lead_stops(p_entity smallint, p_leads uuid[])
  returns table (row_id uuid, e164 text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  if app.user_id() is null or not app.has_perm('crm.retention.run:entity') then
    raise exception 'crm.retention.run is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if pg_catalog.cardinality(coalesce(p_leads, '{}')) > 500 then
    raise exception 'a batch has at most 500 leads' using errcode = '22023';
  end if;
  v_ids := array(select distinct c.id
                   from (select distinct o.account_id from public.opportunities o
                          where o.entity_id = p_entity and o.id = any (p_leads)) a
                   cross join lateral pg_catalog.unnest(app.retention_customers(a.account_id)) c(id));
  return query
    select s.row_id, s.e164
      from app.stopped_rows(
             array(select p.id from public.contact_phones p
                    where p.contact_id in (select ac.contact_id from public.account_contacts ac
                                            where ac.account_id = any (v_ids))),
             array(select t.id from public.whatsapp_threads t where t.account_id = any (v_ids))) s;
end
$$;
--> statement-breakpoint
revoke execute on function app.stale_lead_stops(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stale_lead_stops(smallint, uuid[]) to app_user;
--> statement-breakpoint
create or replace function app.stale_chat_stops(p_entity smallint, p_months integer, p_limit integer)
  returns table (row_id uuid, e164 text)
  language sql stable security definer set search_path = '' as $$
  -- `app.stale_chats()` checks who asks, for which company, and how much.
  select s.row_id, s.e164
    from app.stopped_rows('{}', array(select c from app.stale_chats(p_entity, p_months, p_limit) c)) s
$$;
--> statement-breakpoint
revoke execute on function app.stale_chat_stops(smallint, integer, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stale_chat_stops(smallint, integer, integer) to app_user;
--> statement-breakpoint

-- A number a person takes off a customer's person (crm.contact.update): the STOP of each is kept
-- before the command deletes it, by whoever may delete it. It answers nothing of any number.
create or replace function app.whatsapp_stops_leave(p_phones uuid[], p_signs jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('crm.account.write:own')
     or exists (select 1 from public.contact_phones p
                 where p.id = any (p_phones) and not app.contact_in_scope(p.contact_id, 'crm.account.write')) then
    raise exception 'crm.account.write over the customer is required' using errcode = '42501';
  end if;
  if not app.keep_whatsapp_stops(p_phones, '{}', p_signs, true) then
    raise exception 'a number came without its sign'
      using errcode = 'internal_error', constraint = 'whatsapp_stop_unsigned';
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_stops_leave(uuid[], jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_stops_leave(uuid[], jsonb) to app_user;
--> statement-breakpoint

-- 11. The three that take a number away, each as 0523 wrote it but for the signs: they keep the STOP
--     of every number before anything goes. Without the signs a number that did not stop goes as before.
drop function app.erase_privacy_subject(smallint, uuid);
--> statement-breakpoint
create or replace function app.erase_privacy_subject(p_entity smallint, p_request uuid,
                                                     p_signs jsonb default '{}')
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_now timestamptz := pg_catalog.now();
  v_reach record;
  v_person_only uuid[] := '{}';
  -- The joined customers that were the person's own record, of customers with other people.
  v_own uuid[] := '{}';
  v_full uuid[] := '{}';
  v_kept_accounts uuid[] := '{}';
  v_leads uuid[];
  v_contacts uuid[];
  v_unlink uuid[] := '{}';
  v_threads uuid[];
  v_told_chats uuid[];
  v_phone_ids uuid[];
  v_subjects uuid[];
  v_kept_sites uuid[];
  v_kept_orders uuid[];
  v_orders uuid[];
  v_kept_quotes uuid[];
  v_person_calls uuid[];
  v_files uuid[];
  v_counts jsonb := '{}'::jsonb;
  v_kept jsonb := '[]'::jsonb;
  v_n integer;
  v_result jsonb;
  v_parts jsonb := '[]'::jsonb;
  v_part_files uuid[];
  v_part_audit text[];
  v_found uuid[];
  v_held uuid[];
  v_holding uuid[];
  -- On a customer others share: what is the asker's own, and what waits for an order.
  v_told_all jsonb;
  v_seen jsonb;
  v_missing integer;
  v_full_leads uuid[];
  v_shared record;
  v_sites uuid[];
  v_projects uuid[];
  v_open_orders uuid[];
  v_buyer_orders uuid[];
  v_wait_accounts uuid[];
  v_wait_sites uuid[];
  v_wait_quotes uuid[];
  v_wait_documents uuid[];
  v_renamed uuid[];
  v_renamed_gstins text[];
  v_told record;
  v_audit_rows uuid[] := '{}';
  v_waiting jsonb;
  v_kept_by_choice uuid[];
  v_kept_chats uuid[];
  v_kept_calls uuid[];
  v_kept_documents uuid[];
  v_calls integer;
  -- Looking again, once an order that was waited for has closed: what was written down then, and
  -- what waited.
  v_again boolean;
  v_before jsonb;
  v_theirs uuid[];
  v_waited_names uuid[] := '{}';
  v_waited_sites uuid[] := '{}';
  v_waited_quotes uuid[] := '{}';
  v_law_customers uuid[];
  v_near uuid[];
begin
  if v_actor is null or not app.has_perm('privacy.write:entity') then
    raise exception 'privacy.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity
     for update;
  if not found then
    raise exception 'privacy request % not found', p_request using errcode = 'no_data_found';
  end if;
  v_again := r.erased_at is not null;
  if r.kind <> 'erasure' or r.state <> 'in_progress' or (v_again and r.erasure_json -> 'reach' is null) then
    raise exception 'privacy request % cannot be erased now', p_request
      using errcode = 'check_violation', constraint = 'privacy_request_transition_not_allowed';
  end if;

  -- Someone on the staff: nothing is erased, and each kept staff record is named with its count
  -- (DP1b, app.erase_privacy_people()).
  if r.subject_kind = 'employee' then
    v_result := pg_catalog.jsonb_build_object(
      'erased', '{}'::jsonb,
      'kept', app.erase_privacy_people(p_entity, p_request, r.employee_id, '{}', '{}', '{}', '{}', '{}')
              -> 'kept',
      'waiting', '[]'::jsonb, 'files', '[]'::jsonb);
    update public.privacy_requests
       set erased_at = v_now, erasure_json = v_result - 'files'
     where id = p_request;
    return v_result;
  end if;

  -- The customers erased whole, and the people erased. A customer joined into another is part of
  -- it, through as many joins as there are, so it is erased or kept with it. They are held in id
  -- order and read again until they are the ones held: a join that was running when this began is
  -- waited for, and what it brought is erased too.
  -- When an order it waited for has closed, all of this runs again over the same customers and the
  -- same person: what the order held back goes, and with it what was written since.
  loop
    select * into v_reach from app.privacy_case_reach(p_entity, p_request);
    v_full := v_reach.full_accounts;
    v_person_only := v_reach.person_accounts;
    v_own := v_reach.own_accounts;
    v_contacts := v_reach.people;
    v_before := v_reach.before;
    v_unlink := array(select distinct ac.contact_id from public.account_contacts ac
                       where not v_again and ac.account_id = any (v_full) and not (ac.contact_id = any (v_contacts)));
    v_found := array(select a from pg_catalog.unnest(v_full || v_person_only) a order by a);
    exit when v_found = v_held;
    v_held := v_found;
    perform 1 from public.accounts a where a.id = any (v_held) order by a.id for update;
  end loop;

  -- A lead names no one: on a customer with several people it would take them all.
  if not v_again and r.subject_kind = 'lead' and app.privacy_several_people(v_full) then
    raise exception 'privacy request % is about a lead whose customer has several people', p_request
      using errcode = 'check_violation', constraint = 'privacy_lead_several_people';
  end if;

  -- Hold their leads in every company and the people, in id order.
  perform 1 from public.opportunities o where o.account_id = any (v_full) order by o.id for update;
  perform 1 from public.contacts c where c.id = any (v_contacts) order by c.id for update;

  v_full_leads := array(select o.id from public.opportunities o where o.account_id = any (v_full));
  v_phone_ids := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));

  -- On the customers others share: what is shown to be the asker's goes, what is shown to be
  -- another person's stays, and what shows neither goes or stays as the person who handles the
  -- request chose. Nothing is erased while one of them has no choice (point 4).
  v_told_all := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::jsonb)
                   from app.privacy_erasure_items(p_entity, p_request) x);
  v_missing := (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear' and x.value ->> 'choice' is null);
  if v_missing > 0 then
    raise exception 'privacy request %: % records wait for a choice', p_request, v_missing
      using errcode = 'check_violation', constraint = 'privacy_erasure_choices_missing';
  end if;
  -- Of those asked about now: a choice made before a join or its undoing may be about none.
  v_kept_by_choice := array(select (x.value ->> 'record_id')::uuid
                              from pg_catalog.jsonb_array_elements(v_told_all) x
                             where x.value ->> 'choice' = 'keep')
    || app.privacy_ids(v_before, 'kept');
  v_theirs := app.privacy_ids(v_before, 'theirs');
  -- What this erasure goes by, read once no join or choice can change it: the command compares it
  -- with what the last question showed, and takes all of it back when they differ. An order that
  -- closes from here on changes nothing asked: it only keeps, by the law, what was to wait for it.
  v_seen := pg_catalog.jsonb_build_object(
    'version', coalesce(v_told_all #>> '{0,version}', ''),
    'choices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'kind', x.value ->> 'kind', 'recordId', x.value ->> 'record_id',
                         'choice', x.value ->> 'choice')), '[]'::jsonb)
                  from pg_catalog.jsonb_array_elements(v_told_all) x
                 where x.value ->> 'whose' = 'unclear'));
  with told as materialized (
    select x.kind, x.record_id from pg_catalog.jsonb_to_recordset(v_told_all) as x(kind text, record_id uuid, choice text, whose text)
     where x.choice = 'erase' or x.whose = 'asker'),
  found as materialized (select * from app.privacy_shared_records(v_person_only, v_contacts, v_before)),
  own as (
    select s.kind, s.record_id from found s
     where (s.whose = 'asker' and not (s.record_id = any (v_kept_by_choice)))
        or (s.whose = 'unclear' and (s.kind, s.record_id) in (select t.kind, t.record_id from told t))
    -- And what was theirs when their records were erased.
    union select 'lead', x.id from public.opportunities x where x.id = any (v_theirs)
    union select 'site', x.id from public.customer_sites x where x.id = any (v_theirs)
    union select 'document', x.id from public.documents x where x.id = any (v_theirs)
    union select 'order', x.id from public.sales_orders x where x.id = any (v_theirs)
    union select 'project', x.id from public.projects x where x.id = any (v_theirs)
    union select 'loan', x.id from public.customer_loans x where x.id = any (v_theirs)
    union select 'warranty_claim', x.id from public.warranty_claims x where x.id = any (v_theirs)
    union select 'serial', x.id from public.serials x where x.id = any (v_theirs))
  select coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'customer'), '{}'::uuid[]) as customers,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'lead'), '{}'::uuid[]) as leads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'site'), '{}'::uuid[]) as sites,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'note'), '{}'::uuid[]) as notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'task'), '{}'::uuid[]) as tasks,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'document'), '{}'::uuid[]) as documents,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'upload'), '{}'::uuid[]) as uploads,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'chat'), '{}'::uuid[]) as chats,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'call'), '{}'::uuid[]) as calls,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'enquiry_note'), '{}'::uuid[]) as enquiry_notes,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'order'), '{}'::uuid[]) as orders,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'project'), '{}'::uuid[]) as projects,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'loan'), '{}'::uuid[]) as loans,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'warranty_claim'), '{}'::uuid[]) as claims,
         coalesce(pg_catalog.array_agg(o.record_id) filter (where o.kind = 'serial'), '{}'::uuid[]) as serials,
         -- A claim nothing shows whose it is stays by the law, and is told when it names the asker.
         array(select s.record_id from found s
                where s.kind = 'warranty_claim' and s.whose = 'unclear' and s.names_asker) as may_claims,
         -- What was written as this began: looked at now, so not again.
         array(select s.record_id from found s where s.at > v_now - interval '1 minute') as near
    into v_shared from own o;
  perform 1 from public.opportunities o where o.id = any (v_shared.leads) order by o.id for update;
  v_leads := v_full_leads || v_shared.leads;
  -- What waited for an order and is not done yet. A name that waited goes: from a customer that has
  -- somebody else it is called by them, and one the law came to keep stays.
  if v_again then
    v_waited_names := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'customer'
                               and i.order_id is not null and i.done_at is null);
    v_waited_sites := array(select i.record_id from public.privacy_request_items i
                             where i.request_id = p_request and i.kind = 'site'
                               and i.order_id is not null and i.done_at is null);
    v_waited_quotes := array(select i.record_id from public.privacy_request_items i
                              where i.request_id = p_request and i.kind = 'quote'
                                and i.order_id is not null and i.done_at is null);
  end if;
  -- What the law keeps is read once no open order can be dispatched, invoiced or paid any more: one
  -- that is just being dispatched is waited for, or its buyer would lose the name for good.
  perform 1 from public.sales_orders so
   where so.id = any (app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  v_law_customers := app.tax_record_customers(v_full || v_person_only);
  v_renamed := v_shared.customers || array(
    select a.id from public.accounts a
     where a.id = any (v_waited_names) and a.name <> '' and not (a.id = any (v_law_customers))
       and exists (select 1 from pg_catalog.unnest(app.privacy_people_on(a.id)) p(id)
                     join public.contacts c on c.id = p.id where c.name <> ''));
  v_own := v_own || array(select a from pg_catalog.unnest(v_waited_names) a
                           where not (a = any (v_renamed || v_law_customers || v_own || v_full)));
  v_renamed_gstins := array(select a.gstin from public.accounts a
                             where a.id = any (v_renamed || v_own) and a.gstin is not null);
  -- The chats of the customers erased whole, those written down above as the asker's or chosen to be
  -- erased, and any the asker's number shows as theirs by now. What was written down stands: a number
  -- entered for somebody else since would make its chat nobody's to tell, after the question was
  -- answered. They are held in id order before
  -- anything on them is erased, so a message or a paper the WhatsApp path adds at the same time waits
  -- (DP1b, review 8), and looked at again until they are the ones held: one that staff tied to
  -- somebody else meanwhile is that person's.
  v_told_chats := array(select (x.value ->> 'record_id')::uuid
                          from pg_catalog.jsonb_array_elements(v_told_all) x
                         where x.value ->> 'kind' = 'chat'
                           and (x.value ->> 'whose' = 'asker' or x.value ->> 'choice' = 'erase'));
  v_held := null;
  loop
    v_threads := array(select x.id from public.whatsapp_threads x
                        where x.account_id = any (v_full) or x.id = any (v_shared.chats)
                           or ((x.id = any (v_told_chats)
                                or (not (x.id = any (v_kept_by_choice))
                                    and ((x.contact_phone_id = any (v_phone_ids)
                                          and not (coalesce(x.account_id = any (v_person_only), false))
                                          and app.privacy_number_of(x.contact_phone_id, x.wa_id, v_contacts))
                                         or x.id in (select u.id from app.privacy_unmatched_chats(v_contacts) u
                                                      where u.whose = 'asker'))))
                               and (x.account_id is null or x.contact_phone_id = any (v_phone_ids)))
                        order by x.id);
    exit when v_threads = v_held;
    v_held := v_threads;
    perform 1 from public.whatsapp_threads x where x.id = any (v_held) order by x.id for update;
  end loop;
  -- What WhatsApp is being handed at this moment would go out after the person was erased: a message
  -- taken to be sent is answered for within two minutes, or never went.
  if exists (select 1 from public.whatsapp_messages m
              where m.thread_id = any (v_threads) and m.direction = 'outbound' and m.status = 'queued'
                and m.send_attempted_at > pg_catalog.clock_timestamp() - interval '2 minutes') then
    raise exception 'privacy request %: a message to the person is on its way', p_request
      using errcode = 'check_violation', constraint = 'privacy_message_on_its_way';
  end if;
  -- A number that stopped WhatsApp messages goes only once its STOP is kept (step 4). One that stopped
  -- after the app made the signs has none, so nothing is erased and the person asks again.
  if not app.keep_whatsapp_stops(v_phone_ids, v_threads, p_signs, true) then
    raise exception 'privacy request %: a number that stopped messages came without its sign', p_request
      using errcode = 'check_violation', constraint = 'privacy_stop_unsigned';
  end if;
  -- One on a number somebody else has too stays, and is told as what may be theirs; so does one that
  -- was written down or has come since, and is not among those that go. One kept by choice is told as
  -- such. Looking again, the number is gone: those told then are told still.
  v_kept_chats := array(select x.id from public.whatsapp_threads x
                         where x.wa_id is not null and not (x.id = any (v_threads || v_kept_by_choice))
                           and (x.id = any (v_told_chats)
                                or (x.contact_phone_id = any (v_phone_ids)
                                    and not (coalesce(x.account_id = any (v_person_only), false)))
                                or x.id in (select u.id from app.privacy_unmatched_chats(v_contacts) u)))
    || app.privacy_ids(v_before, 'keptChats');
  -- The calls of the customers erased whole and to the erased people's numbers, whatever lead they
  -- were on; on a customer others share, by whose the call is.
  v_person_calls := array(select pc.id from public.provider_calls pc
                           join public.opportunities o on o.id = pc.opportunity_id
                          where pc.opportunity_id = any (v_full_leads) or pc.id = any (v_shared.calls)
                             or (pc.contact_phone_id = any (v_phone_ids)
                                 and not (o.account_id = any (v_person_only))
                                 and (app.privacy_number_of(pc.contact_phone_id, null, v_contacts)
                                      or exists (select 1 from pg_catalog.jsonb_array_elements(v_told_all) t
                                                  where t.value ->> 'kind' = 'call' and t.value ->> 'whose' = 'asker'
                                                    and t.value ->> 'record_id' = pc.id::text))));
  -- Held before what was recorded of them is read, after the chats: a transcript being attached, or
  -- a summary being filed, is waited for and goes too, and one that comes later finds them erased.
  perform 1 from public.provider_calls pc where pc.id = any (v_person_calls) order by pc.id for update;
  v_kept_calls := array(select pc.id from public.provider_calls pc
                         join public.opportunities o on o.id = pc.opportunity_id
                        where pc.contact_phone_id = any (v_phone_ids) and not (pc.id = any (v_person_calls))
                          and not (o.account_id = any (v_person_only))
                          and app.privacy_call_holds(pc.id))
    || app.privacy_ids(v_before, 'keptCalls');
  -- One that holds only its time and outcome loses the number alone.
  v_calls := (select pg_catalog.count(*) from pg_catalog.unnest(v_person_calls) c where app.privacy_call_holds(c));
  v_orders := array(select so.id from public.sales_orders so
                     where so.account_id = any (v_full) or so.id = any (v_shared.orders)
                        or so.opportunity_id = any (v_shared.leads));
  v_projects := array(select pj.id from public.projects pj
                       where pj.account_id = any (v_full) or pj.id = any (v_shared.projects)
                          or pj.sales_order_id = any (v_orders));
  -- An order holds its rows still until this is done, so none is confirmed or cancelled meanwhile:
  -- the other people's too, whose customer may bear the asker's name.
  perform 1 from public.sales_orders so
   where so.id = any (v_orders || app.privacy_open_orders(v_full || v_person_only)) order by so.id for update;
  -- What the law keeps, and whose name with it: only the customer's a record was made for
  -- (app.tax_record_customers()), so a customer that has nothing of its own keeps no name because
  -- another was joined into it, and a joined one keeps its own.
  v_kept_orders := array(select o from pg_catalog.unnest(app.tax_kept_orders(v_full || v_person_only)) o
                          where o = any (v_orders));
  v_kept_accounts := array(select a from pg_catalog.unnest(v_law_customers) a
                            where a = any (v_full || v_own || v_waited_names));
  v_holding := array(
    select so.account_id from public.sales_orders so where so.id = any (v_kept_orders)
    union select x.account_id from public.projects x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.warranty_claims x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.customer_loans x where x.account_id = any (v_full || v_own)
    union select x.account_id from public.serials x where x.account_id = any (v_full || v_own)
    union select so.account_id from public.sales_orders so
           where so.id = any (app.tax_kept_orders(v_own) || app.privacy_open_orders(v_full || v_own)));
  v_kept_quotes := array(select so.quote_id from public.sales_orders so
                          where so.id = any (v_kept_orders) and so.quote_id is not null);
  v_kept_sites := array(
    select so.site_id from public.sales_orders so
     where so.id = any (v_kept_orders) and so.site_id is not null
    union select pj.site_id from public.projects pj
     where pj.id = any (v_projects) and pj.site_id is not null
    union select w.site_id from public.warranty_claims w
     where (w.account_id = any (v_full) or w.id = any (v_shared.claims)) and w.site_id is not null
    -- One that waited, where other work of the customer has come to stand.
    union select so.site_id from public.sales_orders so
     where so.site_id = any (v_waited_sites) and so.id = any (app.tax_kept_orders(v_full || v_person_only))
    union select pj.site_id from public.projects pj where pj.site_id = any (v_waited_sites)
    union select w.site_id from public.warranty_claims w where w.site_id = any (v_waited_sites));
  v_sites := array(select s.id from public.customer_sites s
                    where (s.account_id = any (v_full) or s.id = any (v_shared.sites))
                      and not (s.id = any (v_kept_sites)));

  -- What an order under way stands on waits for it to close (point 3): the name and GSTIN of the
  -- customer it is of and of the one it was made for, the papers filed for that customer, the site,
  -- and the printed and signed quote. Everything else goes now. A name chosen to be erased is the
  -- buyer's of every order of its customer, whoever's the order is, so it waits for them all.
  v_buyer_orders := app.privacy_open_orders(v_full || v_person_only);
  v_open_orders := array(select o from pg_catalog.unnest(v_buyer_orders) o where o = any (v_orders));
  v_wait_accounts := array(
    select distinct x.a
      from public.sales_orders so
      cross join lateral (values (so.account_id),
                                 (app.customer_of_record(so.account_id, 'allOrders', so.id))) x(a)
     where so.id = any (v_buyer_orders) and x.a = any (v_full || v_own || v_renamed)
       and not (x.a = any (v_kept_accounts)));
  v_renamed := array(select a from pg_catalog.unnest(v_renamed) a where not (a = any (v_wait_accounts)));
  v_wait_sites := array(select distinct so.site_id from public.sales_orders so
                         where so.site_id = any (v_sites)
                           and (so.id = any (v_open_orders)
                                -- One that waited waits for the next order at it, whoever's it is.
                                or (so.id = any (v_buyer_orders) and so.site_id = any (v_waited_sites))));
  v_sites := array(select s from pg_catalog.unnest(v_sites) s where not (s = any (v_wait_sites)));
  v_wait_quotes := array(select q.id from public.sales_orders so join public.quotes q on q.id = so.quote_id
                          where so.id = any (v_open_orders) and not (q.id = any (v_kept_quotes))
                            and pg_catalog.num_nonnulls(q.pdf_file_id, q.signed_file_id) > 0);
  v_wait_documents := array(select d.id from public.documents d
                             where d.project_id is null
                               and (d.account_id = any (v_full) or d.id = any (v_shared.documents))
                               and (app.customer_of_record(d.account_id, 'documents', d.id)
                                      = any (v_wait_accounts)
                                    -- The asker's own, for their own order, on a customer that stays.
                                    or (d.id = any (v_shared.documents)
                                        and exists (
                                          select 1 from public.sales_orders so
                                           where so.id = any (v_open_orders)
                                             and app.customer_of_record(d.account_id, 'documents', d.id)
                                                 in (so.account_id,
                                                     app.customer_of_record(so.account_id, 'allOrders', so.id))))));
  -- One row for each, with the order it waits for: the oldest, when there are several.
  insert into public.privacy_request_items (id, entity_id, request_id, kind, record_id, order_id, created_by)
  select pg_catalog.gen_random_uuid(), p_entity, p_request, w.kind, w.record_id, w.order_id, v_actor
    from (select distinct on (x.kind, x.record_id) x.kind, x.record_id, x.order_id
            from (select 'customer' as kind, a as record_id, so.id as order_id, so.created_at
                    from pg_catalog.unnest(v_wait_accounts) a
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and a in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                  union all
                  select 'site', so.site_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_buyer_orders) and so.site_id = any (v_wait_sites)
                  union all
                  select 'quote', so.quote_id, so.id, so.created_at from public.sales_orders so
                   where so.id = any (v_open_orders) and so.quote_id = any (v_wait_quotes)
                  union all
                  select 'document', d.id, so.id, so.created_at
                    from public.documents d
                    cross join lateral (values (app.customer_of_record(d.account_id, 'documents', d.id))) c(id)
                    join public.sales_orders so on so.id = any (v_buyer_orders)
                     and c.id in (so.account_id, app.customer_of_record(so.account_id, 'allOrders', so.id))
                     and (c.id = any (v_wait_accounts) or so.id = any (v_open_orders))
                   where d.id = any (v_wait_documents)) x
           order by x.kind, x.record_id, x.created_at, x.order_id) w
  on conflict on constraint privacy_request_items_record_unique
  do update set order_id = excluded.order_id, done_at = null, updated_by = v_actor;
  -- What waited and waits no more is settled now. While nothing is, there is nothing to do yet.
  if v_again then
    update public.privacy_request_items i set done_at = v_now, updated_by = v_actor
     where i.request_id = p_request and i.order_id is not null and i.done_at is null
       and not (i.record_id = any (case i.kind when 'customer' then v_wait_accounts
                                               when 'site' then v_wait_sites
                                               when 'quote' then v_wait_quotes else v_wait_documents end));
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'privacy request %: its orders are still under way', p_request
        using errcode = 'check_violation', constraint = 'privacy_orders_under_way';
    end if;
  end if;

  -- DP1b: each module's records of the person, in a fixed order (docs/runs/phase7/
  -- dp1b-privacy-coverage.md, point 6): what each erased by kind, what it keeps with why, the
  -- files it erased and the ids whose audit rows are blanked.
  -- A paper filed for a customer whose name the law keeps stays with it, as one of the asker's
  -- customers erased whole does, and is told.
  v_kept_documents := array(select d.id from public.documents d
                             where d.id = any (v_shared.documents)
                               and app.customer_of_record(d.account_id, 'documents', d.id) = any (v_kept_accounts));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_projects(
      p_entity, v_full, v_kept_accounts || v_wait_accounts, v_leads, v_threads, v_orders,
      array(select d from pg_catalog.unnest(v_shared.documents) d
             where not (d = any (v_kept_documents || v_wait_documents))),
      v_kept_documents, v_shared.uploads,
      array(select x from pg_catalog.unnest(v_projects) x
             where not exists (select 1 from public.projects pj where pj.id = x and pj.account_id = any (v_full))),
      v_wait_documents));
  v_parts := v_parts || pg_catalog.jsonb_build_array(app.erase_privacy_logistics(p_entity, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_finance(p_entity, v_full || v_own, v_orders));
  v_parts := v_parts || pg_catalog.jsonb_build_array(
    app.erase_privacy_people(p_entity, p_request, null, v_full || v_own, v_kept_accounts, v_leads, v_contacts,
                             v_threads));
  v_part_files := array(select (f.value #>> '{}')::uuid
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'files') f);
  v_part_audit := array(select a.value #>> '{}'
                          from pg_catalog.jsonb_array_elements(v_parts) p,
                               pg_catalog.jsonb_array_elements(p.value -> 'audit') a);

  -- The files erased with the person: the copies of quotes the law does not keep (they print the
  -- name and address), the WhatsApp files the person sent, and the recordings and transcripts of
  -- the calls to their numbers or on the erased leads, in whichever company holds them. Marked
  -- deleted here with their bytes due (`bytes_pending`); the worker deletes the bytes in each
  -- file's own company, and the hourly files sweep takes any the store refused.
  v_files := array(
    select q.pdf_file_id from public.quotes q
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.pdf_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select q.signed_file_id from public.quotes q
     where (q.account_id = any (v_full) or q.opportunity_id = any (v_leads) or q.id = any (v_waited_quotes))
       and q.signed_file_id is not null
       and not (q.id = any (v_kept_quotes || v_wait_quotes))
    union select m.file_id from public.whatsapp_messages m
     where m.thread_id = any (v_threads) and m.direction = 'inbound' and m.file_id is not null
    union select pc.recording_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.recording_file_id is not null
    union select pc.transcript_file_id from public.provider_calls pc
     where pc.id = any (v_person_calls) and pc.transcript_file_id is not null);
  -- A file's name can hold the person's, so it goes with the file, for one deleted before too.
  -- One whose bytes went before keeps the last digits the checks found, which only the files' job may
  -- change: its bytes are due once more, and the sweep takes the digits with what is left of them.
  update public.files f
     set name = 'Erased file',
         bytes_pending = f.bytes_pending
           or (f.deleted_at is not null and coalesce(f.scan_result ? 'lastFour', false)),
         updated_by = v_actor
   where (f.id = any (v_files) or f.id = any (v_part_files)
          or (f.purpose = 'customer_document' and f.account_id = any (v_full) and f.deleted_at is not null))
     and (f.name <> 'Erased file'
          or (f.deleted_at is not null and not f.bytes_pending
              and coalesce(f.scan_result ? 'lastFour', false)));
  v_files := array(select f.id from public.files f
                    where (f.id = any (v_files) or f.id = any (v_part_files))
                      and f.deleted_at is null order by f.id);
  update public.files f
     set deleted_at = v_now, bytes_pending = true, updated_by = v_actor
   where f.id = any (v_files);
  v_counts := v_counts || pg_catalog.jsonb_build_object('files', pg_catalog.cardinality(v_files));

  -- For one person of a customer with others: the audit rows about that customer and its leads
  -- that hold the person's name or number, or the GSTIN erased with them (finding 3), where the
  -- name or number is theirs alone, those that hold the customer's name that goes, and those that
  -- wrote a note erased here: by its moment (the note and its row are written in one step) and its
  -- words, where what the trail holds hidden, such as a telephone number, stands for anything. So a
  -- note that is kept keeps its row, though it says the same.
  select * into v_told from app.privacy_telling(v_person_only, v_contacts);
  v_told.asker_names := v_told.asker_names || array(
    select k from public.accounts a, app.person_name_key(a.name) k
     where a.id = any (v_renamed) and pg_catalog.length(k) >= 3
       and k not in (select app.person_name_key(c.name) from public.account_contacts ac
                       join public.contacts c on c.id = ac.contact_id
                      where ac.account_id = any (v_person_only) and not (c.id = any (v_contacts)))
       -- Of one that waited, whose person is off it by now, its own people say so too.
       and k not in (select app.person_name_key(c.name) from public.contacts c
                      where c.id = any (app.privacy_people_on(a.id))
                        and not (c.id = any (v_contacts))));
  if pg_catalog.cardinality(v_person_only) > 0 then
    v_audit_rows := array(
      select x.id from app.privacy_customer_audit(v_person_only, null) x
       where (app.privacy_words_name(
                pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text, x.after_json::text),
                v_told.asker_names, v_told.asker_numbers, v_told.other_names)
              or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                          where pg_catalog.concat_ws(' ', x.input_json::text, x.before_json::text,
                                                     x.after_json::text) ilike '%' || g || '%')
              or exists (select 1 from public.activities n
                          where n.id = any (v_shared.notes)
                            and case when x.command = 'crm.note.add'
                                  then x.created_at = n.created_at
                                   and n.body like pg_catalog.regexp_replace(pg_catalog.regexp_replace(
                                         x.input_json ->> 'body', '([\\%_])', '\\\1', 'g'), '[*]+', '%', 'g')
                                  else n.body = x.input_json ->> 'body' end)));
  end if;

  -- Name every subject for the append-only triggers' one exception, as the retention job does. A
  -- customer others share, and their enquiries, are never named: naming one drops the traces and
  -- the voice commands about it, and opens its every row.
  v_subjects := v_leads || v_full || v_own || v_contacts || v_threads
    || v_shared.sites || v_shared.notes || v_shared.tasks || v_shared.enquiry_notes || v_audit_rows
    || array(select x.id from public.customer_sites x where x.account_id = any (v_full))
    || array(select x.id from public.account_entities x where x.account_id = any (v_full))
    || array(select x.id from public.tasks x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.calls x where x.opportunity_id = any (v_leads))
    || v_person_calls
    || array(select x.call_id from public.provider_calls x
              where x.id = any (v_person_calls) and x.call_id is not null)
    || array(select x.id from public.sizings x where x.opportunity_id = any (v_leads))
    || array(select x.id from public.inbox_items x
              where x.subject_id = any (v_leads) or x.subject_id = any (v_full))
    || array(select a::uuid from pg_catalog.unnest(v_part_audit) a);
  insert into app.lead_anonymise_scope (tx, subject_id)
  select v_tx, s from pg_catalog.unnest(v_subjects) s;

  delete from public.activities x
   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes));
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('notes', v_n);

  -- What the Co-pilot wrote goes with its call, or with its enquiry when it names no call.
  delete from public.copilot_notes x
   where x.provider_call_id = any (v_person_calls) or x.opportunity_id = any (v_full_leads)
      or (x.opportunity_id = any (v_leads) and x.provider_call_id is null);

  -- What the assistants proposed about their leads, in their chats and from their calls, and every
  -- word of the chats, by the one list the clean-up goes by too.
  v_counts := v_counts || app.erase_assistant_words(v_leads, v_threads, v_person_calls);

  update public.inbox_items x
     set note = null, updated_by = v_actor
   where (x.subject_id = any (v_full_leads) or x.subject_id = any (v_full)
          or x.id = any (v_shared.enquiry_notes))
     and x.note is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('enquiry_notes', v_n);

  update public.tasks x
     set title = null, updated_by = v_actor
   where (x.opportunity_id = any (v_full_leads) or x.account_id = any (v_full)
          or x.id = any (v_shared.tasks))
     and x.title is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('tasks', v_n, 'calls', v_calls);

  -- The qualification answers (the electricity consumer number and the bill) and the sizings'
  -- inputs of the erased leads (finding 5).
  update public.lead_qualifications q
     set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
   where q.opportunity_id = any (v_leads)
     and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('qualifications', v_n);
  update public.sizings z set inputs_json = '{}'::jsonb
   where z.opportunity_id = any (v_leads) and z.inputs_json <> '{}'::jsonb;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sizings', v_n);

  -- A chat that stays because the number is another person's too is theirs from here on. A call's
  -- number is only ever cleared: app.privacy_shared_records() goes by the choice that kept it.
  update public.whatsapp_threads x
     set contact_phone_id = o.id, updated_by = v_actor
    from (select distinct on (th.id) th.id as thread_id, p.id
            from public.whatsapp_threads th
            join public.contact_phones mine on mine.id = th.contact_phone_id
            join public.contact_phones p on p.e164 = mine.e164 and not (p.contact_id = any (v_contacts))
            join public.account_contacts ac on ac.contact_id = p.contact_id
             and (ac.account_id = any (v_person_only) or ac.account_id = th.account_id)
           where th.contact_phone_id = any (v_phone_ids) and not (th.id = any (v_threads))
           order by th.id, p.created_at, p.id) o
   where x.id = o.thread_id;
  delete from public.contact_phones x where x.id = any (v_phone_ids);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('phones', v_n);

  update public.provider_calls x
     set provider_call_sid = null
   where x.id = any (v_person_calls) and x.provider_call_sid is not null;

  update public.whatsapp_threads x
     set wa_id = null, needs_reply = false, updated_by = v_actor
   where x.id = any (v_threads) and x.wa_id is not null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('chats', v_n);

  update public.contacts x
     set name = '', email = null,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   -- One erased before is not counted again.
   where x.id = any (v_contacts) and (x.name <> '' or x.email is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('people', v_n);
  -- The person leaves the customers that keep other people, and a lead's people with another
  -- customer are kept and leave the erased one.
  delete from public.account_contacts ac
   where (ac.contact_id = any (v_contacts) and ac.account_id = any (v_person_only))
      or (ac.contact_id = any (v_unlink) and ac.account_id = any (v_full));

  update public.customer_sites x
     set address = null, village = null, pin = null, lat = null, lng = null,
         technical_json = '{}'::jsonb,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_sites)
     and (x.archived_at is null or x.address is not null or x.village is not null or x.pin is not null
          or x.lat is not null or x.technical_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('sites', v_n);

  v_n := app.privacy_name_by_who_stays(v_renamed, v_person_only);
  if v_n <> pg_catalog.cardinality(v_renamed) then
    raise exception 'privacy request %: a customer chosen to lose its name has no one to be called by', p_request
      using errcode = 'data_exception';
  end if;
  -- A customer that loses its name but still holds a kept record of one joined into it is archived,
  -- not marked anonymised: an order under way there goes on, and app.refuse_anonymised_customer()
  -- would refuse its next step.
  v_n := (select pg_catalog.count(*) from public.accounts x
           where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
             and x.name <> '');
  update public.accounts x
     set name = '', gstin = null,
         anonymised_at = case when x.id = any (v_holding) then x.anonymised_at
                              else coalesce(x.anonymised_at, v_now) end,
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_full || v_own) and not (x.id = any (v_kept_accounts || v_wait_accounts))
     and (x.name <> '' or x.gstin is not null or x.anonymised_at is null);
  -- Every customer the erasure reached, the kept ones and the ones the person left too: no merge
  -- or undoing touches one again (docs/07-security.md §5).
  update public.accounts x
     set erasure_reached_at = v_now, updated_by = v_actor
   where x.id = any (v_full || v_person_only) and x.erasure_reached_at is null;
  -- One that only loses the name the asker had given it stays, and is told apart.
  v_counts := v_counts || pg_catalog.jsonb_build_object(
    'customers', v_n, 'customer_names', pg_catalog.cardinality(v_renamed));

  update public.opportunities x
     set campaign_json = '{}'::jsonb, anonymised_at = coalesce(x.anonymised_at, v_now),
         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
   where x.id = any (v_leads) and (x.anonymised_at is null or x.campaign_json <> '{}'::jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('leads', v_n);

  -- The import rows that made the leads or the customers erased; for one person of a customer
  -- with others, that customer's rows that hold their name or number (finding 3).
  with made as (
    update public.import_rows ir
       set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
           updated_by = v_actor
     where (ir.created_type = 'opportunity' and ir.created_id = any (v_leads))
        or (ir.created_type in ('account', 'account_link') and ir.created_id = any (v_full || v_own))
        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_person_only))
             or (ir.created_type = 'opportunity'
                 and ir.created_id in (select o.id from public.opportunities o
                                         where o.account_id = any (v_person_only))))
            and (app.privacy_words_name(ir.raw_json::text, v_told.asker_names, v_told.asker_numbers,
                                        v_told.other_names)
                 or exists (select 1 from pg_catalog.unnest(v_renamed_gstins) g
                             where ir.raw_json::text ilike '%' || g || '%')))
    returning ir.job_id, ir.row_no
  )
  update public.import_rows s
     set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
         updated_by = v_actor
    from made
   where s.job_id = made.job_id
     and s.state = 'skipped'
     and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

  -- The audit rows about any of the subjects keep who did what and when, without the personal
  -- details (the owner's decision of 13-10-2026, as the retention job); for one person of a
  -- customer with others, the rows about that customer and its leads that hold the person's name
  -- or number (finding 3).
  update public.audit_logs l
     set input_json = app.audit_blank(l.input_json),
         before_json = app.audit_blank(l.before_json),
         after_json = app.audit_blank(l.after_json)
   where (l.id, l.created_at) in (
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                'contact', 'site', 'account_entity', 'task',
                                                'call', 'sizing', 'consent', 'inbox_item'])
              and x.aggregate_id
                  = any (array(select s::text from pg_catalog.unnest(
                                 v_leads || v_full || v_own || v_contacts || v_shared.sites || v_shared.tasks
                                 || v_shared.enquiry_notes || v_shared.calls) s))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                'document', 'document_request', 'document_intake',
                                                'visit_offer', 'subsidy_application',
                                                'subsidy_gate', 'discom_pack'])
              and x.aggregate_id = any (v_part_audit)
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'accountId'
              and x.input_json ->> 'accountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'opportunityId'
              and x.input_json ->> 'opportunityId'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'existingAccountId'
              and x.input_json ->> 'existingAccountId' = any (array(select a::text from pg_catalog.unnest(v_full || v_own) a))
           union
           select x.id, x.created_at from public.audit_logs x
            where x.input_json ? 'proposal'
              and x.input_json #>> '{proposal,input,opportunityId}'
                  = any (array(select l::text from pg_catalog.unnest(v_leads) l))
           union
           select x.id, x.created_at from public.audit_logs x where x.id = any (v_audit_rows));

  delete from app.lead_anonymise_scope s where s.tx = v_tx;

  -- Notices to staff about what was erased on a customer others share.
  delete from public.notifications x
   where x.subject_id = any (v_shared.tasks || v_shared.enquiry_notes);

  -- What a law keeps, each with its reason; a record of which there is none is left out.
  v_kept := array_to_json(array_remove(array[
    case when pg_catalog.cardinality(v_kept_accounts) > 0 then pg_catalog.jsonb_build_object(
      'record', 'customer', 'count', pg_catalog.cardinality(v_kept_accounts), 'reason', 'tax_records') end,
    -- A customer with other people stays theirs, and so does one joined into it that had them.
    (select pg_catalog.jsonb_build_object('record', 'shared_customer', 'count', pg_catalog.count(*), 'reason', 'other_people')
       from public.accounts a
      where a.id = any (v_person_only) and not (a.id = any (v_own))
        -- One an earlier request blanked is nobody's now, and was told then (N3).
        and a.name <> '' having pg_catalog.count(*) > 0),
    -- The asker's name on a customer that stays, which its invoices name.
    (select pg_catalog.jsonb_build_object('record', 'customer', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.accounts a
      where a.id = any (app.tax_record_customers(v_person_only)) and not (a.id = any (v_own))
        and not (a.id = any (v_waited_names))
        and app.privacy_words_name(a.name, v_told.asker_names || v_told.asker_parts, '{}', v_told.other_names)
     having pg_catalog.count(*) > 0),
    case when pg_catalog.cardinality(v_kept_sites) > 0 then pg_catalog.jsonb_build_object(
      'record', 'sites', 'count', pg_catalog.cardinality(v_kept_sites), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_orders) > 0 then pg_catalog.jsonb_build_object(
      'record', 'orders', 'count', pg_catalog.cardinality(v_kept_orders), 'reason', 'tax_records') end,
    case when pg_catalog.cardinality(v_kept_quotes) > 0 then pg_catalog.jsonb_build_object(
      'record', 'quotes', 'count', pg_catalog.cardinality(v_kept_quotes), 'reason', 'tax_records') end,
    (select pg_catalog.jsonb_build_object('record', 'proformas', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.proformas pf where pf.sales_order_id = any (v_orders) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'payments', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.payment_milestones pm
      where pm.sales_order_id = any (v_orders) and pm.paid_amount > 0 having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'loans', 'count', pg_catalog.count(*), 'reason', 'payments')
       from public.customer_loans cl
      where cl.account_id = any (v_full) or cl.id = any (v_shared.loans) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'projects', 'count', pg_catalog.count(*), 'reason', 'tax_records')
       from public.projects pj where pj.id = any (v_projects) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'warranty_claims', 'count', pg_catalog.count(*), 'reason', 'warranty')
       from public.warranty_claims w
      where w.account_id = any (v_full) or w.id = any (v_shared.claims) having pg_catalog.count(*) > 0),
    case when pg_catalog.cardinality(v_shared.may_claims) > 0 then pg_catalog.jsonb_build_object(
      'record', 'warranty_claims', 'count', pg_catalog.cardinality(v_shared.may_claims),
      'reason', 'may_be_others') end,
    (select pg_catalog.jsonb_build_object('record', 'serials', 'count', pg_catalog.count(*), 'reason', 'stock_ledger')
       from public.serials s
      where s.account_id = any (v_full) or s.id = any (v_shared.serials) having pg_catalog.count(*) > 0),
    (select pg_catalog.jsonb_build_object('record', 'consents', 'count', pg_catalog.count(*), 'reason', 'consent_proof')
       from public.consents k where k.contact_id = any (v_contacts) having pg_catalog.count(*) > 0),
    -- On another customer, by a number the asker and somebody else both have.
    case when pg_catalog.cardinality(v_kept_chats) > 0 then pg_catalog.jsonb_build_object(
      'record', 'chats', 'count', pg_catalog.cardinality(v_kept_chats), 'reason', 'may_be_others') end,
    case when pg_catalog.cardinality(v_kept_calls) > 0 then pg_catalog.jsonb_build_object(
      'record', 'calls', 'count', pg_catalog.cardinality(v_kept_calls), 'reason', 'may_be_others') end
  ], null))::jsonb
    || (select coalesce(pg_catalog.jsonb_agg(k.value order by p.n, k.n), '[]'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) with ordinality p(value, n),
               pg_catalog.jsonb_array_elements(p.value -> 'kept') with ordinality k(value, n))
    -- What nothing showed to be the asker's, and the person who handled the request chose to keep.
    || (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'record', k.record, 'count', k.n, 'reason', 'may_be_others') order by k.at), '[]'::jsonb)
          from (select case i.kind when 'customer' then 'customer' when 'lead' then 'leads'
                                   when 'site' then 'sites' when 'note' then 'notes'
                                   when 'task' then 'tasks' when 'document' then 'documents'
                                   when 'upload' then 'uploads' when 'chat' then 'chats'
                                   when 'call' then 'calls' else 'enquiry_notes' end as record,
                       pg_catalog.array_position(app.privacy_asked_kinds(), i.kind) as at,
                       pg_catalog.count(*) as n
                  from public.privacy_request_items i
                 where i.request_id = p_request and i.choice = 'keep'
                   and i.record_id = any (v_kept_by_choice)
                 group by i.kind) k)
    || pg_catalog.jsonb_build_array(
         pg_catalog.jsonb_build_object('record', 'audit_trail', 'count', 1, 'reason', 'audit_trail'));
  v_counts := v_counts
    || (select coalesce(pg_catalog.jsonb_object_agg(e.key, e.value), '{}'::jsonb)
          from pg_catalog.jsonb_array_elements(v_parts) p,
               pg_catalog.jsonb_each(p.value -> 'erased') e);

  -- One line for each record and reason. Looking again counts everything anew, but what only the
  -- erasure itself could still see: that is told as it was then, and what went is added up.
  v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
               from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                            pg_catalog.sum((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                       from pg_catalog.jsonb_array_elements(v_kept) with ordinality k(value, at)
                      group by 1, 2) l);
  if v_again then
    v_kept := (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'record', l.record, 'count', l.n, 'reason', l.reason) order by l.at), '[]'::jsonb)
                 from (select k.value ->> 'record' as record, k.value ->> 'reason' as reason,
                              pg_catalog.max((k.value ->> 'count')::integer) as n, pg_catalog.min(k.at) as at
                         from pg_catalog.jsonb_array_elements(r.erasure_json -> 'kept' || v_kept)
                                with ordinality k(value, at)
                        group by 1, 2) l);
    v_counts := (select pg_catalog.jsonb_object_agg(n.key, n.n)
                   from (select e.key, pg_catalog.sum((e.value #>> '{}')::integer) as n
                           from (select * from pg_catalog.jsonb_each(r.erasure_json -> 'erased')
                                 union all select * from pg_catalog.jsonb_each(v_counts)) e
                          group by e.key) n);
  end if;
  v_waiting := app.privacy_waiting(p_request);
  v_result := pg_catalog.jsonb_build_object('erased', v_counts, 'kept', v_kept, 'waiting', v_waiting,
    'seen', v_seen, 'files', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', f.id, 'entityId', f.entity_id) order by f.entity_id, f.id),
                              '[]'::jsonb)
                from public.files f where f.id = any (v_files)));
  -- While something waits, whom and what this reached is written down by id: the person is off their
  -- customers from here on, and what is written about them until the order closes is looked for then.
  v_near := v_shared.near;
  update public.privacy_requests
     set erased_at = coalesce(erased_at, v_now), updated_by = v_actor, ready_at = null,
         erasure_json = v_result - array['files', 'seen']
           || case when pg_catalog.jsonb_array_length(v_waiting) = 0 then '{}'::jsonb
              else pg_catalog.jsonb_build_object('reach', pg_catalog.jsonb_build_object(
                'at', v_now - interval '1 minute', 'full', v_full, 'shared', v_person_only,
                'own', v_reach.own_accounts, 'people', v_contacts, 'kept', v_kept_by_choice, 'near', v_near,
                'keptChats', v_kept_chats, 'keptCalls', v_kept_calls,
                -- How the customers and the sites that stay were left, by which one that is written
                -- over is told: not what goes, or waits to go, without being asked about.
                'request', p_request, 'left', (
                  select pg_catalog.jsonb_object_agg(x.id, app.privacy_item_said(p_request, x.kind, x.id))
                    from (select 'customer' as kind, a as id from pg_catalog.unnest(v_person_only) a
                           where not (a = any (v_wait_accounts || v_own))
                          union all
                          select 'site', s.id from public.customer_sites s
                           where s.account_id = any (v_person_only)
                             and not (s.id = any (v_sites || v_wait_sites || v_kept_sites || v_shared.sites))) x),
                'theirs', v_leads || v_orders || v_projects || v_sites || v_wait_sites || v_kept_sites
                  || v_shared.sites || v_shared.documents || v_wait_documents || v_shared.loans
                  || v_shared.claims || v_shared.serials)) end
   where id = p_request;
  -- What a record said is needed only until it is erased or kept.
  update public.privacy_request_items i set said = null
   where i.said is not null
     and (i.request_id = p_request
          or i.record_id in (select (x.value ->> 'record_id')::uuid from pg_catalog.jsonb_array_elements(v_told_all) x));
  return v_result;
end
$$;
--> statement-breakpoint
revoke execute on function app.erase_privacy_subject(smallint, uuid, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.erase_privacy_subject(smallint, uuid, jsonb) to app_user;
--> statement-breakpoint
drop function app.anonymise_stale_leads(smallint, integer, uuid[], uuid[]);
--> statement-breakpoint
create or replace function app.anonymise_stale_leads(p_entity smallint, p_months integer,
                                                     p_leads uuid[], p_kept uuid[],
  p_signs jsonb default '{}')
  returns jsonb
  language plpgsql volatile security definer set search_path = ''
  set plan_cache_mode = force_generic_plan as $$
declare
  v_cutoff timestamptz;
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_account uuid;
  -- The customer and every one joined into it, and all their leads; v_leads are those not yet
  -- anonymised, which this call marks, counts and answers.
  v_ids uuid[];
  v_all_leads uuid[];
  v_leads uuid[];
  v_contacts uuid[];
  v_threads uuid[];
  v_paper_ids text[];
  v_chats uuid[];
  v_files uuid[];
  v_emptied uuid[];
  v_subjects uuid[];
  v_held bigint;
  v_audit record;
  v_done uuid[] := '{}';
  -- The joined customers whose details went, for a record of each.
  v_joined uuid[];
  v_joined_done uuid[] := '{}';
  v_kept integer := 0;
  v_failed integer := 0;
  v_unsigned integer := 0;
  v_state text;
  v_constraint text;
  v_error text;
begin
  if v_actor is null or not app.has_perm('crm.retention.run:entity') then
    raise exception 'crm.retention.run is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_months is null or p_months < 12 or p_months > 120 then
    raise exception 'the retention period must be between 12 and 120 months'
      using errcode = '22023';
  end if;
  v_cutoff := pg_catalog.now() - pg_catalog.make_interval(months => p_months);

  -- The leads found kept, each with its reason: the window passes them by until the customer stops
  -- being a dealer, or a join or its undoing changes who is judged together (step 8).
  update public.opportunities o
     set retention_kept_at = pg_catalog.now(), retention_kept_reason = k.reason
    from (select x.id, app.lead_kept_reason(x.id) as reason
            from public.opportunities x
           where x.entity_id = p_entity
             and x.id = any (coalesce(p_kept, '{}'::uuid[]))
             and x.retention_kept_at is null
             and x.anonymised_at is null
             and x.state <> 'won') k
   where o.id = k.id and k.reason is not null;
  get diagnostics v_kept = row_count;

  for v_account in
    select distinct o.account_id
      from public.opportunities o
     where o.entity_id = p_entity and o.id = any (coalesce(p_leads, '{}'::uuid[]))
     order by 1
  loop
    begin
      -- Hold the customers, then every lead of theirs in every company; a quote, an order, a lead, a
      -- join, an undoing or any other write being made for one of them holds a lock on it, and they
      -- all wait for the next night.
      v_ids := app.retention_customers(v_account);
      select pg_catalog.count(*) into v_held
        from (select a.id from public.accounts a
               where a.id = any (v_ids) order by a.id
                 for update skip locked) a;
      continue when v_held <> pg_catalog.cardinality(v_ids);
      -- A join or an undoing that ended before they were held changed who goes together.
      continue when app.retention_customers(v_account) is distinct from v_ids;
      select coalesce(pg_catalog.array_agg(l.id), '{}'), pg_catalog.count(*),
             coalesce(pg_catalog.array_agg(l.id) filter (where l.anonymised_at is null), '{}')
        into v_all_leads, v_held, v_leads
        from (select o.id, o.anonymised_at
                from public.opportunities o
               where o.account_id = any (v_ids)
               order by o.id
                 for update skip locked) l;
      continue when pg_catalog.cardinality(v_leads) = 0
        or v_held <> (select pg_catalog.count(*) from public.opportunities o
                       where o.account_id = any (v_ids));
      -- Hold their people; one may be on two of the customers.
      select coalesce(pg_catalog.array_agg(c.id), '{}'), pg_catalog.count(*)
        into v_contacts, v_held
        from (select c.id
                from public.contacts c
               where c.id in (select ac.contact_id from public.account_contacts ac
                               where ac.account_id = any (v_ids))
               order by c.id
                 for update skip locked) c;
      continue when v_held <> (select pg_catalog.count(distinct ac.contact_id)
                                 from public.account_contacts ac
                                where ac.account_id = any (v_ids));
      -- And their numbers: a call being recorded, or a number being changed, keeps them for tonight.
      select pg_catalog.count(*) into v_held
        from (select p.id from public.contact_phones p
               where p.contact_id = any (v_contacts) order by p.id
                 for update skip locked) p;
      continue when v_held <> (select pg_catalog.count(*) from public.contact_phones p
                                where p.contact_id = any (v_contacts));
      -- Hold the WhatsApp chats that count as theirs, in every company: a message arriving now
      -- keeps them for tonight. Only those tied to them are emptied below.
      v_chats := app.retention_chats(v_ids);
      select coalesce(pg_catalog.array_agg(t.id) filter (where t.account_id = any (v_ids)), '{}'),
             pg_catalog.count(*)
        into v_threads, v_held
        from (select x.id, x.account_id
                from public.whatsapp_threads x
               where x.id = any (v_chats)
               order by x.id
                 for update skip locked) t;
      continue when v_held <> pg_catalog.cardinality(v_chats)
        or app.retention_chats(v_ids) is distinct from v_chats;
      -- And their papers: one being taken off now holds its own row alone.
      select pg_catalog.count(*) into v_held
        from (select d.id from public.documents d
               where d.account_id = any (v_ids) order by d.id
                 for update skip locked) d;
      continue when v_held <> (select pg_catalog.count(*) from public.documents d
                                where d.account_id = any (v_ids));
      -- Every lead is checked again, with all it asks about its customers, now that all are held.
      continue when exists (select 1 from pg_catalog.unnest(v_leads) l(id)
                             where not app.lead_is_stale(l.id, v_cutoff));

      -- A number that stopped WhatsApp messages goes only once its STOP is kept (step 4): one whose
      -- sign is missing, or that somebody is changing now, keeps its customer for the next night.
      if not app.keep_whatsapp_stops(array(select p.id from public.contact_phones p
                                            where p.contact_id = any (v_contacts)),
                                     v_threads, p_signs, false) then
        v_unsigned := v_unsigned + 1;
        continue;
      end if;

      -- Their papers (step 10), and the files the person sent on WhatsApp.
      select p.files, p.audit into v_files, v_paper_ids
        from app.retention_papers(v_ids, v_threads) p;
      if app.retention_takes_chat_files() then
        v_files := v_files || array(select m.file_id from public.whatsapp_messages m
                                     where m.thread_id = any (v_threads) and m.direction = 'inbound'
                                       and m.file_id is not null);
      else
        v_files := array(select f from pg_catalog.unnest(v_files) f
                          where not exists (select 1 from public.whatsapp_messages m
                                             where m.thread_id = any (v_threads) and m.file_id = f));
      end if;
      -- A file's name can hold the person's, so it goes at once, for a paper deleted before too. The
      -- last digits the checks kept leave with the bytes (step 12), which are due from now and which
      -- the hourly sweep removes from the store; a file whose bytes went before, a paper somebody
      -- deleted or a photo of a chat the media job took, has none left to wait for. One list for both.
      v_emptied := v_files || array(select f.id from public.files f
                                     where f.purpose = 'customer_document'
                                       and f.account_id = any (v_ids) and f.deleted_at is not null);
      update public.files f
         set name = 'Erased file', updated_by = v_actor
       where f.id = any (v_emptied) and f.name <> 'Erased file';
      update public.files f
         set scan_result = f.scan_result - 'lastFour', updated_by = v_actor
       where f.id = any (v_emptied)
         and f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
      update public.files f
         set deleted_at = pg_catalog.now(), bytes_pending = true, updated_by = v_actor
       where f.id = any (v_files) and f.deleted_at is null;

      -- Name every subject for the append-only triggers' one exception.
      v_subjects := v_all_leads || v_ids || v_contacts || v_threads
        || array(select x.id from public.customer_sites x where x.account_id = any (v_ids))
        || array(select x.id from public.account_entities x where x.account_id = any (v_ids))
        || array(select x.id from public.tasks x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.provider_calls x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.sizings x where x.opportunity_id = any (v_all_leads))
        || array(select x.id from public.consents x where x.contact_id = any (v_contacts))
        || array(select x.id from public.inbox_items x
                  where x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
        || array(select a::uuid from pg_catalog.unnest(v_paper_ids) a);
      insert into app.lead_anonymise_scope (tx, subject_id)
      select v_tx, s from pg_catalog.unnest(v_subjects) s;

      -- The customers' notes.
      delete from public.activities x where x.account_id = any (v_ids) and x.type = 'note';

      -- A2: the Caller Co-pilot's briefs and call summaries on the leads (the guard's one
      -- exception).
      delete from public.copilot_notes x where x.opportunity_id = any (v_all_leads);

      -- What the assistants proposed about the leads and in the chats, and every word of the chats,
      -- by the one list an erasure goes by too.
      perform app.erase_assistant_words(v_all_leads, v_threads,
        array(select x.id from public.provider_calls x where x.opportunity_id = any (v_all_leads)));

      -- The notes of Agent Inbox items about the leads or the customers.
      update public.inbox_items x
         set note = null, updated_by = v_actor
       where (x.subject_id = any (v_all_leads) or x.subject_id = any (v_ids))
         and x.note is not null;

      update public.tasks x
         set title = null, updated_by = v_actor
       where x.opportunity_id = any (v_all_leads) and x.title is not null;

      -- The electricity consumer number and the bill, and what was typed into the sizings.
      update public.lead_qualifications q
         set discom_consumer_no = null, monthly_bill_rupees = null, updated_by = v_actor
       where q.opportunity_id = any (v_all_leads)
         and (q.discom_consumer_no is not null or q.monthly_bill_rupees is not null);
      update public.sizings z
         set inputs_json = '{}'::jsonb
       where z.opportunity_id = any (v_all_leads) and z.inputs_json <> '{}'::jsonb;

      -- T3: the provider calls on the leads or naming one of their numbers keep no provider id, by
      -- which the provider could find the numbers, and no phone (the delete below clears it); the
      -- leads' recordings are due for removal at once (app.call_recordings_due() names the
      -- recordings of an anonymised lead).
      update public.provider_calls x
         set provider_call_sid = null
       where (x.opportunity_id = any (v_all_leads)
              or x.contact_phone_id = any (array(select p.id from public.contact_phones p
                                                  where p.contact_id = any (v_contacts))))
         and x.provider_call_sid is not null;

      delete from public.contact_phones x where x.contact_id = any (v_contacts);

      -- The customers' WhatsApp chats lose the number and wait for no one. A message from the number
      -- later opens a new chat.
      update public.whatsapp_threads x
         set wa_id = null, needs_reply = false, updated_by = v_actor
       where x.id = any (v_threads) and (x.wa_id is not null or x.needs_reply);

      update public.contacts x
         set name = '', email = null,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_contacts)
         and (x.name <> '' or x.email is not null or x.archived_at is null);

      update public.customer_sites x
         set address = null, village = null, pin = null, lat = null, lng = null,
             technical_json = '{}'::jsonb,
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.account_id = any (v_ids)
         and (pg_catalog.num_nonnulls(x.address, x.village, x.pin, x.lat, x.lng) > 0
              or x.technical_json <> '{}'::jsonb or x.archived_at is null);

      v_joined := array(select x.id from public.accounts x
                         where x.id = any (v_ids) and x.id <> v_account and x.anonymised_at is null
                         order by x.id);
      update public.accounts x
         set name = '', gstin = null, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_ids) and x.anonymised_at is null;

      update public.opportunities x
         set campaign_json = '{}'::jsonb, anonymised_at = pg_catalog.now(),
             archived_at = coalesce(x.archived_at, pg_catalog.now()), updated_by = v_actor
       where x.id = any (v_leads);

      -- The import rows that made the leads or the customers (on `import_rows_created_idx`), then
      -- the later rows of the same files skipped as repeats of them (on
      -- `import_rows_skipped_repeat_idx`): what the file said is removed; the row's state, what it
      -- made and why it was refused stay, so the job's reconciliation still adds up.
      with made as (
        select r.job_id, r.row_no from public.import_rows r
         where (r.created_type = 'opportunity' and r.created_id = any (v_all_leads))
            or (r.created_type in ('account', 'account_link') and r.created_id = any (v_ids))
      ), cleared as (
        update public.import_rows r
           set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
               updated_by = v_actor
          from made
         where r.job_id = made.job_id and r.row_no = made.row_no
           and (r.raw_json <> '{}'::jsonb or r.normalised_json is not null or r.dedupe_json is not null)
      )
      update public.import_rows s
         set raw_json = '{}'::jsonb, normalised_json = null, dedupe_json = null,
             updated_by = v_actor
        from made
       where s.job_id = made.job_id
         and s.state = 'skipped'
         and s.dedupe_json ->> 'inFileRowNo' = made.row_no::text;

      -- The audit rows about any of the subjects: by their record, or by the customer or lead
      -- their input names (a note, a task, a lead made or refused for the known customer, an
      -- agent's run about a lead), each found on its own index; and those about the papers. One an
      -- erasure blanked before is left as it is.
      -- Row by row, by its key: joined as sets, the planner reads the whole of audit_logs for a few.
      -- What each becomes is worked out once.
      for v_audit in
        select b.*
          from (
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['opportunity', 'account', 'customer',
                                                 'contact', 'site', 'account_entity', 'task',
                                                 'call', 'sizing', 'consent', 'inbox_item'])
               and x.aggregate_id = any (array(select s::text from pg_catalog.unnest(v_subjects) s))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.aggregate_type = any (array['survey', 'survey_photo', 'project_signature',
                                                 'document', 'document_request', 'document_intake',
                                                 'visit_offer', 'subsidy_application',
                                                 'subsidy_gate', 'discom_pack'])
               and x.aggregate_id = any (v_paper_ids)
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'accountId'
               and x.input_json ->> 'accountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'opportunityId'
               and x.input_json ->> 'opportunityId'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'existingAccountId'
               and x.input_json ->> 'existingAccountId'
                   = any (array(select a::text from pg_catalog.unnest(v_ids) a))
            union
            select x.id, x.created_at from public.audit_logs x
             where x.input_json ? 'proposal'
               and x.input_json #>> '{proposal,input,opportunityId}'
                   = any (array(select l::text from pg_catalog.unnest(v_all_leads) l))) found
         cross join lateral (
            select l.id, l.created_at, l.input_json, l.before_json, l.after_json,
                   app.audit_blank(l.input_json) as input_blank,
                   app.audit_blank(l.before_json) as before_blank,
                   app.audit_blank(l.after_json) as after_blank
              from public.audit_logs l
             where l.id = found.id and l.created_at = found.created_at
            offset 0) b
         where b.input_json is distinct from b.input_blank
            or b.before_json is distinct from b.before_blank
            or b.after_json is distinct from b.after_blank
      loop
        update public.audit_logs l
           set input_json = v_audit.input_blank, before_json = v_audit.before_blank,
               after_json = v_audit.after_blank
         where l.id = v_audit.id and l.created_at = v_audit.created_at;
      end loop;

      delete from app.lead_anonymise_scope s where s.tx = v_tx;
      v_done := v_done || v_leads;
      v_joined_done := v_joined_done || v_joined;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_constraint = constraint_name;
      v_failed := v_failed + 1;
      v_error := 'failed with code ' || v_state
                   || case when coalesce(v_constraint, '') = '' then ''
                           else ' on ' || v_constraint end;
    end;
  end loop;

  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error)
  values (v_run, 'leads-anonymise', v_started, pg_catalog.clock_timestamp(),
          pg_catalog.cardinality(v_done),
          case when v_failed = 0 then null
               else v_error || ' for ' || v_failed::text
                    || case when v_failed = 1 then ' customer' else ' customers' end end);
  return pg_catalog.jsonb_build_object(
    'leads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'id', o.id, 'entityId', o.entity_id) order by o.id)
                         from public.opportunities o where o.id = any (v_done)), '[]'::jsonb),
    'joined', pg_catalog.to_jsonb(v_joined_done),
    'kept', v_kept,
    'failed', v_failed,
    'unsigned', v_unsigned,
    'error', case when v_failed = 0 then null else v_error end);
end
$$;
--> statement-breakpoint
revoke execute on function app.anonymise_stale_leads(smallint, integer, uuid[], uuid[], jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.anonymise_stale_leads(smallint, integer, uuid[], uuid[], jsonb) to app_user;
--> statement-breakpoint
drop function app.anonymise_stale_chats(smallint, integer, integer);
--> statement-breakpoint
create or replace function app.anonymise_stale_chats(p_entity smallint, p_months integer, p_limit integer,
  p_signs jsonb default '{}')
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run uuid := app.uuid_v7();
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_actor uuid := app.user_id();
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  v_chat uuid;
  v_files uuid[];
  v_done uuid[] := '{}';
  v_failed integer := 0;
  v_unsigned integer := 0;
  v_state text;
begin
  for v_chat in select s from app.stale_chats(p_entity, p_months, p_limit) s loop
    begin
      -- A message arriving now, or a customer being found for it, holds it and keeps it for tonight.
      perform 1 from public.whatsapp_threads x where x.id = v_chat for update skip locked;
      continue when not found;
      continue when not exists (
        select 1 from public.whatsapp_threads t
         where t.id = v_chat and t.account_id is null
           and not exists (select 1 from public.contact_phones p where p.e164 = '+' || t.wa_id)
           and not exists (select 1 from public.whatsapp_messages m
                            where m.thread_id = t.id
                              and m.created_at >= pg_catalog.now() - pg_catalog.make_interval(months => p_months)));
      -- Its number goes only once a STOP said in it is kept (step 4).
      if not app.keep_whatsapp_stops('{}', array[v_chat], p_signs, false) then
        v_unsigned := v_unsigned + 1;
        continue;
      end if;
      v_files := (select p.files from app.retention_papers('{}', array[v_chat]) p)
        || array(select m.file_id from public.whatsapp_messages m
                  where m.thread_id = v_chat and m.direction = 'inbound' and m.file_id is not null);
      update public.files f
         set name = 'Erased file', updated_by = v_actor
       where f.id = any (v_files) and f.name <> 'Erased file';
      update public.files f
         set scan_result = f.scan_result - 'lastFour', updated_by = v_actor
       where f.id = any (v_files)
         and f.deleted_at is not null and not f.bytes_pending and f.scan_result ? 'lastFour';
      update public.files f
         set deleted_at = pg_catalog.now(), bytes_pending = true, updated_by = v_actor
       where f.id = any (v_files) and f.deleted_at is null;
      perform app.erase_assistant_words('{}', array[v_chat], '{}');
      update public.whatsapp_threads x
         set wa_id = null, needs_reply = false, updated_by = v_actor
       where x.id = v_chat;
      delete from app.lead_anonymise_scope s where s.tx = v_tx;
      v_done := v_done || v_chat;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v_failed := v_failed + 1;
    end;
  end loop;
  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error, entity_id)
  values (v_run, 'chats-anonymise', v_started, pg_catalog.clock_timestamp(), pg_catalog.cardinality(v_done),
          case when v_failed > 0 then 'failed with code ' || v_state || ' for ' || v_failed::text
                 || case when v_failed = 1 then ' chat' else ' chats' end end, p_entity);
  return pg_catalog.jsonb_build_object('chats', pg_catalog.to_jsonb(v_done), 'failed', v_failed,
                                       'unsigned', v_unsigned);
end
$$;
--> statement-breakpoint
revoke execute on function app.anonymise_stale_chats(smallint, integer, integer, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.anonymise_stale_chats(smallint, integer, integer, jsonb) to app_user;
