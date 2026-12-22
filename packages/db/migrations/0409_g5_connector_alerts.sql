-- G5's connector alerts (docs/runs/phase5/g5-phase5-exit.md point 8 and question a): TC2's read for
-- the hourly jobs check (0284's latest text), under G5, also answers each connector's outbox depth
-- as its last heartbeat reported it (`tally.connector.backlog`) and the codes of its companies, each
-- with whether Tally's counter went back below the BOS's cursor (`tally_behind_bos`, a restored
-- backup: `tally.connector.went_back`). Counts and company codes only, never a Tally company's name.
-- The answer's columns change, so the function is dropped and made again with its grants.
drop function if exists app.tally_connector_alerts();
--> statement-breakpoint
create function app.tally_connector_alerts()
  returns table (connector_id uuid, last_heartbeat_at timestamptz, silence_alerted_at timestamptz,
                 held_rows integer, held_since timestamptz, held_alerted_at timestamptz,
                 created_at timestamptz, queue_depth integer, companies jsonb)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('platform.jobs.check:all') then
    raise exception 'platform.jobs.check is required' using errcode = '42501';
  end if;
  return query
    select c.id, c.last_heartbeat_at, c.silence_alerted_at, c.held_rows, c.held_since,
           c.held_alerted_at, c.created_at,
           -- G5: the outbox depth and each company's code, with whether Tally went back.
           c.queue_depth,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'code', e.code,
                      'wentBack', m.problem is not distinct from 'tally_behind_bos')
                    order by e.code, m.problem is not distinct from 'tally_behind_bos' desc)
               from public.tally_connector_companies m
               join public.entities e on e.id = m.entity_id
              where m.connector_id = c.id), '[]'::jsonb)
      from public.tally_connectors c
     where c.revoked_at is null
     order by c.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_connector_alerts() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_connector_alerts() to app_user, app_reader;
