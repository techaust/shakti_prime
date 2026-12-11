-- G3's Phase 3 exit pack (docs/runs/phase3/g3-phase3-exit.md points 2 and 7).
--
-- 1. app.stock_alert_counts(lapsing days, backorder days): the database's part of the Phase 3
--    alerts of the hourly jobs check, read by the workers principal alone
--    (`platform.jobs.check:all`, the pattern of G2's app.alert_counts(), ADR 0020). It answers, per
--    company, its id and code, and counts and ages only, never an item, a customer, a quantity of
--    stock or a value:
--    - `ewayLapsed`: the company's dispatches in transit whose latest e-way bill (the latest
--      recorded, the one D2's gate reads) has passed its validity, and `ewayOldestHours`, the
--      whole hours since the oldest of them lapsed. It reads the bills themselves, so it counts
--      whether or not D2's watch schedule is set;
--    - `reservationsLapsing`: the company's active holds ending within the next `p_lapsing_days`
--      days (H2's `reservations.expires_at`; a hold already past its end that the lapse has not
--      reached is the lapse job's own problem, told by the jobs check);
--    - `backordersOld`: the company's order needs with stock on backorder (H2's
--      `reservation_needs.qty_backordered > 0`) queued `p_backorder_days` days ago or more, by
--      `queued_at`, the time H2's fill order reads, and `backorderOldestDays`, the whole days the
--      oldest of them has waited.
--    The ledger check is H1's app.stock_balance_check(), unchanged: the jobs check reads it once a
--    day and counts its rows per company.
create or replace function app.stock_alert_counts(p_lapsing_days integer, p_backorder_days integer)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_companies jsonb;
begin
  if not app.has_perm('platform.jobs.check:all') then
    raise exception 'platform.jobs.check:all is required' using errcode = '42501';
  end if;
  if p_lapsing_days is null or p_lapsing_days < 0
     or p_backorder_days is null or p_backorder_days < 0 then
    raise exception 'the days must be zero or more' using errcode = '22023';
  end if;
  -- Per company: one range of `dispatches_in_transit_idx` with each dispatch's latest bill by
  -- `eway_bills_dispatch_idx`, one range of `reservations_expiry_idx` and one of
  -- `reservation_needs_queue_idx`.
  select coalesce(jsonb_agg(jsonb_build_object(
           'entityId', e.id,
           'code', e.code,
           'ewayLapsed', ew.n,
           'ewayOldestHours', ew.oldest_hours,
           'reservationsLapsing', rs.n,
           'backordersOld', bo.n,
           'backorderOldestDays', bo.oldest_days) order by e.id), '[]'::jsonb)
    into v_companies
    from public.entities e
    cross join lateral (
      select count(*)::integer as n,
             pg_catalog.floor(extract(epoch from v_now - pg_catalog.min(b.valid_until)) / 3600)::integer
               as oldest_hours
        from public.dispatches d
        cross join lateral (
          select x.valid_until from public.eway_bills x
           where x.dispatch_id = d.id
           order by x.recorded_at desc, x.id desc
           limit 1) b
       where d.entity_id = e.id and d.state = 'in_transit' and b.valid_until <= v_now) ew
    cross join lateral (
      select count(*)::integer as n
        from public.reservations r
       where r.entity_id = e.id and r.state = 'active'
         and r.expires_at > v_now
         and r.expires_at <= v_now + pg_catalog.make_interval(days => p_lapsing_days)) rs
    cross join lateral (
      select count(*)::integer as n,
             pg_catalog.floor(extract(epoch from v_now - pg_catalog.min(q.queued_at)) / 86400)::integer
               as oldest_days
        from public.reservation_needs q
       where q.entity_id = e.id and q.qty_backordered > 0
         and q.queued_at <= v_now - pg_catalog.make_interval(days => p_backorder_days)) bo;
  return jsonb_build_object('companies', v_companies);
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_alert_counts(integer, integer) from public, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.stock_alert_counts(integer, integer) to app_user, app_reader;
--> statement-breakpoint
-- 2. app.installed_base_remove(job, serials): R3's body, with only its skip widened. The undo of
--    an installed base job takes back each serial it added that is still with its customer with no
--    movement and no warranty claim; a serial that any later row names (H3's count line, D2's pick
--    and dispatch serial, R2's return serial and leftover lot, whose foreign keys have no delete
--    action) now stays as well, so the undo removes the rest without a foreign key error. Answers
--    how many it removed. `create or replace` keeps R3's grants.
create or replace function app.installed_base_remove(p_job uuid, p_serials uuid[])
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_kind text;
  v_removed integer;
begin
  if app.user_id() is null
     or not app.has_perm('imports.write:entity')
     or not app.has_perm('inventory.warranty.write:entity') then
    raise exception 'permission imports.write and inventory.warranty.write required to undo an installed base'
      using errcode = 'insufficient_privilege';
  end if;
  select j.entity_id, j.kind into v_entity, v_kind from public.import_jobs j where j.id = p_job;
  if not found or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'import job % outside the request scope', p_job
      using errcode = 'insufficient_privilege';
  end if;
  if v_kind <> 'installed_base' then
    raise exception 'import job % is not an installed base', p_job
      using errcode = 'check_violation', constraint = 'import_job_state';
  end if;
  with gone as (
    delete from public.serials s
     where s.id = any (p_serials)
       and s.entity_id = v_entity
       and s.state = 'with_customer'
       and exists (select 1 from public.import_rows r
                    where r.job_id = p_job and r.created_type = 'serial' and r.created_id = s.id)
       and not exists (select 1 from public.stock_movements m where m.serial_id = s.id)
       and not exists (select 1 from public.warranty_claims c
                        where s.id in (c.serial_id, c.replacement_serial_id, c.supplier_serial_id))
       and not exists (select 1 from public.stock_count_lines l where l.serial_id = s.id)
       and not exists (select 1 from public.dispatch_picks p where p.serial_id = s.id)
       and not exists (select 1 from public.dispatch_serials ds where ds.serial_id = s.id)
       and not exists (select 1 from public.stock_return_serials rs where rs.serial_id = s.id)
       and not exists (select 1 from public.surplus_pool sp where sp.serial_id = s.id)
    returning 1)
  select count(*)::int into v_removed from gone;
  return v_removed;
end
$$;
