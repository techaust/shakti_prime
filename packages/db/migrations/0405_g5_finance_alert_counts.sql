-- G5's Phase 5 alerts (docs/runs/phase5/g5-phase5-exit.md point 8): the counts the hourly jobs
-- check reads for `finance.recon.queue_old`, beside app.alert_counts(), which stays as it is. Per
-- company, the vouchers waiting in TC3's review queue (unlinked, or gone from Tally and not yet
-- undone: the rows of `unlinked_vouchers`) and how long the oldest has waited since it began to
-- wait. Counts and company codes only: no voucher, party, GSTIN or amount. Only the platform-only
-- `platform.jobs.check` (system:workers) may call it, so it reads the queue without a person's
-- finance.read or a supplier's rate.
create or replace function app.finance_alert_counts()
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_companies jsonb;
begin
  if not app.has_perm('platform.jobs.check:all') then
    raise exception 'platform.jobs.check:all is required' using errcode = '42501';
  end if;
  with waiting as (
    select v.entity_id, v.state_changed_at
      from public.tally_vouchers v
     where v.state in ('unlinked', 'tombstoned')
    union all
    select v.entity_id, v.state_changed_at
      from public.tally_purchase_vouchers v
     where v.state in ('unlinked', 'tombstoned')
  ), per_company as (
    select w.entity_id, count(*)::integer as n, pg_catalog.min(w.state_changed_at) as oldest
      from waiting w
     group by w.entity_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'entityId', e.id,
           'code', e.code,
           'waiting', coalesce(p.n, 0),
           'oldestWaitingSeconds',
             case when p.oldest is null then null
                  else greatest(0, pg_catalog.floor(extract(epoch from v_now - p.oldest)))::bigint
             end) order by e.id), '[]'::jsonb)
    into v_companies
    from public.entities e
    left join per_company p on p.entity_id = e.id;
  return jsonb_build_object('companies', v_companies);
end
$$;
--> statement-breakpoint
revoke execute on function app.finance_alert_counts() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.finance_alert_counts() to app_user, app_reader;
