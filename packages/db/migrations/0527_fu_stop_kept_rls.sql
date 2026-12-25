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
      using errcode = 'check_violation', constraint = 'whatsapp_stop_unsigned';
  end if;
  if not app.whatsapp_stop_keys_known(v_keys) then
    raise exception 'the list of stopped numbers holds signs of a secret this app does not have'
      using errcode = 'check_violation', constraint = 'whatsapp_stop_key_missing';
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

-- 7. START (messaging.opt_in.record): the STOP of a number comes off, in every company: off every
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

-- 8. A STOP or a START whose chat was erased between the message and its handling. The message still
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
      using errcode = 'check_violation', constraint = 'whatsapp_stop_unsigned';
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
