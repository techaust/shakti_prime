-- G5 question a (docs/runs/phase5/g5-phase5-exit.md, the lead's (a) of 01-12-2026): Tally restored
-- from a backup, where AlterIDs go back. An Executive starts a new reading of the company
-- (`tally.company.read_again`): its cursor goes back to 0 under the next `generation`, the connector
-- reads again from 0 (TC1's `cursor_mismatch` path), and a voucher or ledger sent in the new reading
-- replaces the stored one whatever its AlterID. The batch command asks `app.tally_vouchers_reread()`
-- which stored vouchers of an earlier reading changed, so an unchanged one keeps its link and a
-- changed one is an alteration TC3 undoes and matches again; the next daily snapshot tombstones what
-- the restore lost.

-- 1. TC2's voucher writer (0284's latest text), under G5: the row carries the company's reading, and
--    a row of a later reading replaces the stored one; within one reading the higher AlterID wins as
--    before.
create or replace function app.tally_vouchers_write(p_entity smallint, p_company text, p_rows jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_count integer := 0;
  v_n integer;
  -- G5: the company's reading; a row of a later reading replaces the stored one.
  v_generation integer;
begin
  perform app.tally_require_connector(p_entity, p_company);
  select coalesce(pg_catalog.max(c.generation), 0) into v_generation
    from public.tally_cursors c
   where c.entity_id = p_entity and c.tally_company = p_company;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'the rows are not a batch' using errcode = '23514';
  end if;
  insert into public.tally_vouchers as v
    (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name, voucher_no,
     voucher_date, party_name, party_gstin, buyer_order_no, amount, is_cancelled, is_optional,
     payload_json, state, state_changed_at, received_at, updated_at, deleted_at, generation)
  select r.id, p_entity, p_company, app.user_id(), r.guid, r.alter_id, r.type, r.type_name,
         r.voucher_no, r.voucher_date, r.party_name, r.party_gstin, r.buyer_order_no, r.amount,
         r.is_cancelled, r.is_optional, r.payload, r.state, v_now, v_now, v_now,
         case when r.state in ('tombstoned', 'reversed') then v_now end, v_generation
    from jsonb_to_recordset(p_rows) as r(id uuid, guid text, alter_id bigint, type text,
           type_name text, voucher_no text, voucher_date date, party_name text, party_gstin text,
           buyer_order_no text, amount numeric, is_cancelled boolean, is_optional boolean,
           payload jsonb, state text)
   where r.type in ('sales', 'receipt', 'credit_note')
  on conflict (guid) do update
     set alter_id = excluded.alter_id, connector_id = excluded.connector_id,
         type = excluded.type, type_name = excluded.type_name, voucher_no = excluded.voucher_no,
         voucher_date = excluded.voucher_date, party_name = excluded.party_name,
         party_gstin = excluded.party_gstin, buyer_order_no = excluded.buyer_order_no,
         amount = excluded.amount, is_cancelled = excluded.is_cancelled,
         is_optional = excluded.is_optional, payload_json = excluded.payload_json,
         state = excluded.state,
         state_changed_at = case when v.state = excluded.state then v.state_changed_at
                                 else excluded.state_changed_at end,
         updated_at = excluded.updated_at, refused_at = null,
         deleted_at = case when excluded.state in ('tombstoned', 'reversed')
                           then coalesce(v.deleted_at, excluded.updated_at) end,
         generation = excluded.generation
   where (v.generation < excluded.generation
          or (v.generation = excluded.generation and v.alter_id < excluded.alter_id))
     and v.entity_id = excluded.entity_id
     and v.tally_company = excluded.tally_company;
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;
  insert into public.tally_purchase_vouchers as v
    (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name, voucher_no,
     voucher_date, party_name, party_gstin, buyer_order_no, amount, is_cancelled, is_optional,
     payload_json, state, state_changed_at, received_at, updated_at, deleted_at, generation)
  select r.id, p_entity, p_company, app.user_id(), r.guid, r.alter_id, r.type, r.type_name,
         r.voucher_no, r.voucher_date, r.party_name, r.party_gstin, r.buyer_order_no, r.amount,
         r.is_cancelled, r.is_optional, r.payload, r.state, v_now, v_now, v_now,
         case when r.state in ('tombstoned', 'reversed') then v_now end, v_generation
    from jsonb_to_recordset(p_rows) as r(id uuid, guid text, alter_id bigint, type text,
           type_name text, voucher_no text, voucher_date date, party_name text, party_gstin text,
           buyer_order_no text, amount numeric, is_cancelled boolean, is_optional boolean,
           payload jsonb, state text)
   where r.type in ('purchase', 'debit_note')
  on conflict (guid) do update
     set alter_id = excluded.alter_id, connector_id = excluded.connector_id,
         type = excluded.type, type_name = excluded.type_name, voucher_no = excluded.voucher_no,
         voucher_date = excluded.voucher_date, party_name = excluded.party_name,
         party_gstin = excluded.party_gstin, buyer_order_no = excluded.buyer_order_no,
         amount = excluded.amount, is_cancelled = excluded.is_cancelled,
         is_optional = excluded.is_optional, payload_json = excluded.payload_json,
         state = excluded.state,
         state_changed_at = case when v.state = excluded.state then v.state_changed_at
                                 else excluded.state_changed_at end,
         updated_at = excluded.updated_at, refused_at = null,
         deleted_at = case when excluded.state in ('tombstoned', 'reversed')
                           then coalesce(v.deleted_at, excluded.updated_at) end,
         generation = excluded.generation
   where (v.generation < excluded.generation
          or (v.generation = excluded.generation and v.alter_id < excluded.alter_id))
     and v.entity_id = excluded.entity_id
     and v.tally_company = excluded.tally_company;
  get diagnostics v_n = row_count;
  -- Read after the writes, so a row another company's batch committed meanwhile is seen too.
  if exists (
       select 1 from jsonb_to_recordset(p_rows) as r(guid text)
        where exists (select 1 from public.tally_vouchers v
                       where v.guid = r.guid
                         and (v.entity_id <> p_entity or v.tally_company <> p_company))
           or exists (select 1 from public.tally_purchase_vouchers v
                       where v.guid = r.guid
                         and (v.entity_id <> p_entity or v.tally_company <> p_company))) then
    raise exception 'a voucher belongs to another company'
      using errcode = '23505', constraint = 'tally_vouchers_guid_unique';
  end if;
  if exists (
       select 1 from jsonb_to_recordset(p_rows) as r(guid text)
        where exists (select 1 from public.tally_vouchers v where v.guid = r.guid)
          and exists (select 1 from public.tally_purchase_vouchers v where v.guid = r.guid)) then
    raise exception 'a voucher moved between a purchase and a sale'
      using errcode = '23514', constraint = 'tally_voucher_type_changed';
  end if;
  -- A later version than one the connector refused or the BOS held is current again.
  update public.tally_refused_rows f
     set resolved_at = v_now
    from jsonb_to_recordset(p_rows) as r(guid text, alter_id bigint)
   where f.entity_id = p_entity and f.tally_company = p_company and f.kind = 'voucher'
     and f.guid = r.guid and f.alter_id < r.alter_id and f.resolved_at is null;
  return v_count + v_n;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_vouchers_write(smallint, text, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_vouchers_write(smallint, text, jsonb) to app_user;
--> statement-breakpoint

-- 2. TC2's ledger writer (0284's latest text), under G5: the same rule for party ledgers.
create or replace function app.tally_ledgers_write(p_entity smallint, p_company text, p_rows jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_n integer;
  -- G5: the company's reading; a ledger of a later reading replaces the stored one.
  v_generation integer;
begin
  perform app.tally_require_connector(p_entity, p_company);
  select coalesce(pg_catalog.max(c.generation), 0) into v_generation
    from public.tally_cursors c
   where c.entity_id = p_entity and c.tally_company = p_company;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'the rows are not a batch' using errcode = '23514';
  end if;
  insert into public.tally_ledgers as l
    (id, entity_id, tally_company, connector_id, guid, alter_id, name, parent, gstin,
     opening_balance, closing_balance, as_of, received_at, updated_at, generation)
  select r.id, p_entity, p_company, app.user_id(), r.guid, r.alter_id, r.name, r.parent, r.gstin,
         r.opening_balance, r.closing_balance, r.as_of, v_now, v_now, v_generation
    from jsonb_to_recordset(p_rows) as r(id uuid, guid text, alter_id bigint, name text,
           parent text, gstin text, opening_balance numeric, closing_balance numeric, as_of date)
  on conflict (guid) do update
     set alter_id = excluded.alter_id, connector_id = excluded.connector_id,
         name = excluded.name, parent = excluded.parent, gstin = excluded.gstin,
         opening_balance = excluded.opening_balance, closing_balance = excluded.closing_balance,
         as_of = excluded.as_of, updated_at = excluded.updated_at,
         generation = excluded.generation
   where (l.generation < excluded.generation
          or (l.generation = excluded.generation and l.alter_id < excluded.alter_id))
     and l.entity_id = excluded.entity_id
     and l.tally_company = excluded.tally_company;
  get diagnostics v_n = row_count;
  if exists (
       select 1 from jsonb_to_recordset(p_rows) as r(guid text)
        where exists (select 1 from public.tally_ledgers l
                       where l.guid = r.guid
                         and (l.entity_id <> p_entity or l.tally_company <> p_company))) then
    raise exception 'a ledger belongs to another company'
      using errcode = '23505', constraint = 'tally_ledgers_guid_unique';
  end if;
  update public.tally_refused_rows f
     set resolved_at = v_now
    from jsonb_to_recordset(p_rows) as r(guid text, alter_id bigint)
   where f.entity_id = p_entity and f.tally_company = p_company and f.kind = 'ledger'
     and f.guid = r.guid and f.alter_id < r.alter_id and f.resolved_at is null;
  return v_n;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_ledgers_write(smallint, text, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_ledgers_write(smallint, text, jsonb) to app_user;
--> statement-breakpoint

-- 3. Of a batch's vouchers, those stored in an earlier reading of the company than the cursor's, and
--    whether each changed (the columns the writer stores, compared as it stores them). The connector
--    of the company only, as its writers; it answers GUIDs and yes or no, never a voucher.
create or replace function app.tally_vouchers_reread(p_entity smallint, p_company text, p_rows jsonb)
  returns table (guid text, changed boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_generation integer;
begin
  perform app.tally_require_connector(p_entity, p_company);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'the rows are not a batch' using errcode = '23514';
  end if;
  select coalesce(pg_catalog.max(c.generation), 0) into v_generation
    from public.tally_cursors c
   where c.entity_id = p_entity and c.tally_company = p_company;
  -- Never read again: no stored row can be of an earlier reading.
  if v_generation = 0 then
    return;
  end if;
  return query
    with r as (
      select * from jsonb_to_recordset(p_rows) as r(guid text, type text, type_name text,
               voucher_no text, voucher_date date, party_name text, party_gstin text,
               buyer_order_no text, amount numeric, is_cancelled boolean, is_optional boolean,
               payload jsonb)
    ), stored as (
      select v.guid, v.generation, v.type, v.type_name, v.voucher_no, v.voucher_date,
             v.party_name, v.party_gstin, v.buyer_order_no, v.amount, v.is_cancelled,
             v.is_optional, v.payload_json
        from public.tally_vouchers v
       where v.entity_id = p_entity and v.tally_company = p_company
         and v.guid in (select r.guid from r)
      union all
      select v.guid, v.generation, v.type, v.type_name, v.voucher_no, v.voucher_date,
             v.party_name, v.party_gstin, v.buyer_order_no, v.amount, v.is_cancelled,
             v.is_optional, v.payload_json
        from public.tally_purchase_vouchers v
       where v.entity_id = p_entity and v.tally_company = p_company
         and v.guid in (select r.guid from r)
    )
    select s.guid,
           (s.type, s.type_name, s.voucher_no, s.voucher_date, s.party_name, s.party_gstin,
            s.buyer_order_no, s.amount, s.is_cancelled, s.is_optional, s.payload_json)
             is distinct from
           (r.type, r.type_name, r.voucher_no, r.voucher_date, r.party_name, r.party_gstin,
            r.buyer_order_no, r.amount, r.is_cancelled, r.is_optional, r.payload)
      from r join stored s on s.guid = r.guid
     where s.generation < v_generation;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_vouchers_reread(smallint, text, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_vouchers_reread(smallint, text, jsonb) to app_user;
--> statement-breakpoint

-- 4. `tally.company.read_again`: an Executive (a person with `admin.integrations.write` at `all`)
--    sends a company's cursor back to 0 under the next reading. Answers the cursor, the new reading
--    and where the cursor stood; nothing when the company has no cursor yet (nothing was read).
create or replace function app.tally_company_read_again(p_entity smallint, p_company text)
  returns table (id uuid, generation integer, previous_alter_id bigint)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.tally_require_admin();
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    with before as (
      select c.id, c.last_alter_id from public.tally_cursors c
       where c.entity_id = p_entity and c.tally_company = p_company
         for update
    )
    update public.tally_cursors c
       set last_alter_id = 0, generation = c.generation + 1, updated_at = pg_catalog.now()
      from before b
     where c.id = b.id
    returning c.id, c.generation, b.last_alter_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_company_read_again(smallint, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_company_read_again(smallint, text) to app_user;
--> statement-breakpoint

-- 5. TC3's app.tally_company_synced() (0400's text, G5): a company read again still counts as
--    synced while its cursor stands at 0 under the new reading, so its dealers' outstanding stays
--    Tally's until the first batch of that reading arrives. Here rather than in 0400, since the
--    `generation` column comes in 0402. Grants stay as they were (`create or replace` keeps them).
create or replace function app.tally_company_synced(p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     -- G5: a Tally connector executes only its routes' definers.
     and coalesce(pg_catalog.current_setting('app.role', true), '') <> 'system:tally_connector'
     and exists (select 1 from public.tally_cursors c
                  where c.entity_id = p_entity and (c.last_alter_id > 0 or c.generation > 0))
$$;
