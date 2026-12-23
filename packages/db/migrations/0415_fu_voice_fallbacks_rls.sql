-- Talk to Shakti and call transcripts when a service is down (docs/runs/phase7/fu-voice-fallbacks.md):
-- the group's stop switch for voice, the voice spend for whoever reads the assistants' spend, and a
-- call transcription that failed: recorded by the platform, asked for again by a person who reads
-- the call, and paid for by one run at a time.

-- 1. app.voice_session_open(): one change. With the group's stop switch on (the group's row of
--    feature_flags under 'voice.stopped', set by an Executive through voice.stop.set) it answers
--    'stopped' before anything is written or any earlier session ended. The switch is read here,
--    in the start's own transaction, so a start that cannot read it opens nothing. A company's own
--    row under the key is not read. Every other line of the definition is kept.
create or replace function app.voice_session_open(
  p_session uuid,
  p_entity_ids smallint[],
  p_mode text,
  p_consent boolean,
  p_day_minutes integer,
  p_day_paise integer,
  p_session_minutes integer
) returns table (outcome text, minutes_used integer, paise_used integer, started_at timestamptz,
                 max_minutes integer, ended_sessions uuid[])
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := app.user_id();
  v_now timestamptz := pg_catalog.now();
  v_minutes integer;
  v_paise integer;
  v_max integer;
  v_ended uuid[];
  v_name text;
begin
  if v_user is null or not app.has_perm('voice.use:all') then
    raise exception 'voice.use is required' using errcode = '42501';
  end if;
  if not app.request_is_person() then
    raise exception 'only a person may start a voice session' using errcode = '42501';
  end if;
  if p_entity_ids is null or pg_catalog.cardinality(p_entity_ids) = 0
     or not (p_entity_ids::int[] <@ coalesce(app.entity_ids(), '{}'::int[])) then
    raise exception 'the companies are outside the request' using errcode = '42501';
  end if;
  if p_session is null or p_consent is null or p_mode is null
     or p_day_minutes is null or p_day_minutes < 0 or p_day_paise is null or p_day_paise < 0
     or p_session_minutes is null or p_session_minutes < 1 then
    raise exception 'a session, its mode, the recording answer and the limits are required'
      using errcode = 'check_violation';
  end if;
  -- The group's stop switch, read before anything changes: the person's earlier talk goes on to its
  -- own end, and nothing is written.
  if exists (select 1 from public.feature_flags f
              where f.key = 'voice.stopped' and f.entity_id is null and f.enabled) then
    return query select 'stopped'::text, 0, 0, null::timestamptz, null::integer, '{}'::uuid[];
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('voice:' || v_user::text, 0));

  with ended as (
    update public.voice_sessions vs
       set ended_at = least(v_now, vs.started_at + pg_catalog.make_interval(mins => vs.max_minutes)),
           minutes = least(vs.max_minutes, greatest(0, pg_catalog.ceil(extract(epoch from
                       least(v_now, vs.started_at + pg_catalog.make_interval(mins => vs.max_minutes))
                       - vs.started_at) / 60.0)::integer))
     where vs.user_id = v_user and vs.ended_at is null
    returning vs.id
  )
  select coalesce(pg_catalog.array_agg(ended.id), '{}'::uuid[]) into v_ended from ended;

  select coalesce(sum(vs.minutes), 0)::integer, coalesce(sum(vs.cost_paise), 0)::integer
    into v_minutes, v_paise
    from public.voice_sessions vs
   where vs.user_id = v_user and vs.started_at >= app.voice_day_start(v_now);

  if v_minutes >= p_day_minutes or v_paise >= p_day_paise then
    return query select 'cap_reached'::text, v_minutes, v_paise, null::timestamptz,
                        null::integer, v_ended;
    return;
  end if;
  v_max := least(p_session_minutes, p_day_minutes - v_minutes);

  select p.display_name into v_name from public.principals p where p.id = v_user;
  insert into public.principals (id, kind, display_name, created_by)
  values (p_session, 'voice_session', coalesce(v_name, 'Talk to Shakti'), v_user);
  insert into public.voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording,
                                     started_at, max_minutes)
  values (p_session, v_user,
          case when pg_catalog.cardinality(p_entity_ids) = 1 then p_entity_ids[1] end,
          p_entity_ids, p_mode, p_consent, v_now, v_max);
  return query select 'started'::text, v_minutes, v_paise, v_now, v_max, v_ended;
end
$$;
--> statement-breakpoint

-- 2. What voice sessions cost today and this month, with the sessions started: the sums only, for
--    whoever reads the agents' runs (agent_runs_read: either agent control), over the sessions
--    whose companies the request covers. A session itself stays its person's and the Executive's.
create or replace function app.voice_spend(p_day_start timestamptz, p_month_start timestamptz)
  returns table (today_paise bigint, month_paise bigint, talks_today integer, talks_month integer)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('agents.autonomy.write:entity') or app.has_perm('agents.killswitch:entity')) then
    raise exception 'an agent control is required' using errcode = '42501';
  end if;
  return query
    select coalesce(sum(vs.cost_paise) filter (where vs.started_at >= p_day_start), 0)::bigint,
           coalesce(sum(vs.cost_paise), 0)::bigint,
           (count(*) filter (where vs.started_at >= p_day_start))::integer,
           count(*)::integer
      from public.voice_sessions vs
     where vs.started_at >= p_month_start
       and vs.entity_ids::int[] <@ coalesce(app.entity_ids(), '{}'::int[]);
end
$$;
--> statement-breakpoint
revoke execute on function app.voice_spend(timestamptz, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.voice_spend(timestamptz, timestamptz) to app_user, app_reader;
--> statement-breakpoint

-- 3. calls.transcript.record_failure: why a completed call's recording has no transcript, kept
--    while it has none and its lead is not anonymised. The same failure again changes nothing.
create or replace function app.record_transcript_failure(p_entity smallint, p_call uuid, p_failure text)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_call public.provider_calls%rowtype;
begin
  perform app.require_calls_process(p_entity);
  if p_failure is null then
    raise exception 'a transcript failure is required' using errcode = 'check_violation';
  end if;
  select * into v_call from public.provider_calls pc
   where pc.id = p_call and pc.entity_id = p_entity
     for update;
  if not found then
    return 'missing';
  end if;
  if v_call.transcript_file_id is not null
     or v_call.status <> 'completed'
     or v_call.transcript_failure is not distinct from p_failure
     or exists (select 1 from public.opportunities o
                 where o.id = v_call.opportunity_id and o.anonymised_at is not null) then
    return 'unchanged';
  end if;
  update public.provider_calls pc
     set transcript_failure = p_failure, transcript_failed_at = pg_catalog.now()
   where pc.id = p_call;
  return 'recorded';
end
$$;
--> statement-breakpoint
revoke execute on function app.record_transcript_failure(smallint, uuid, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_transcript_failure(smallint, uuid, text) to app_user;
--> statement-breakpoint

-- 4. calls.transcript.retry: a person whose crm.lead.read covers the call's lead (who reads the
--    call, provider_calls_read) asks for a failed transcript again: the failure is cleared and the
--    request's time kept, so a second press finds nothing failed. A request of an hour ago or more
--    (CALL_TRANSCRIPT_REQUEST_MINUTES) that left no transcript, with no run holding the call, was
--    lost with its worker: it counts as failed, and may be asked for again. 'final' for a failure the
--    recording itself causes, and 'recording_gone' once the recording is removed or the lead is
--    anonymised: neither changes anything.
create or replace function app.retry_call_transcript(p_entity smallint, p_call uuid)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_call public.provider_calls%rowtype;
begin
  if app.user_id() is null or not app.request_is_person() then
    raise exception 'only a person may ask for a transcript again' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select pc.* into v_call
    from public.provider_calls pc
    join public.opportunities o on o.id = pc.opportunity_id and o.entity_id = pc.entity_id
   where pc.id = p_call and pc.entity_id = p_entity
     and app.scope_ok('crm.lead.read', o.owner_id, o.team_id)
     for update of pc;
  if not found then
    return 'missing';
  end if;
  if v_call.transcript_failure is null
     and not coalesce(v_call.transcript_file_id is null
                      and v_call.transcript_requested_at <= pg_catalog.now() - interval '1 hour'
                      and coalesce(v_call.summary_claimed_until <= pg_catalog.now(), true), false) then
    return 'not_failed';
  end if;
  if v_call.transcript_failure in ('too_long', 'not_wav', 'recording_gone') then
    return 'final';
  end if;
  if not exists (select 1 from public.files f
                  where f.id = v_call.recording_file_id and f.entity_id = p_entity
                    and f.purpose = 'call_recording' and f.deleted_at is null)
     or exists (select 1 from public.opportunities o
                 where o.id = v_call.opportunity_id and o.anonymised_at is not null) then
    return 'recording_gone';
  end if;
  update public.provider_calls pc
     set transcript_failure = null, transcript_failed_at = null,
         transcript_requested_at = pg_catalog.now()
   where pc.id = p_call;
  return 'requested';
end
$$;
--> statement-breakpoint
revoke execute on function app.retry_call_transcript(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.retry_call_transcript(smallint, uuid) to app_user;
--> statement-breakpoint

-- 5. calls.transcript.attach: one change, a transcript attached clears the failure before it.
--    Every other line of the definition is kept.
create or replace function app.attach_call_transcript(
  p_entity smallint,
  p_call uuid,
  p_file uuid,
  p_bucket text,
  p_key text,
  p_size integer,
  p_sha256 text
) returns table (outcome text, file_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_call public.provider_calls%rowtype;
begin
  perform app.require_calls_process(p_entity);
  if p_key is distinct from (p_entity::text || '/call_transcript/' || p_file::text || '.txt') then
    raise exception 'a call transcript is stored under its own key' using errcode = 'check_violation';
  end if;
  select * into v_call from public.provider_calls pc
   where pc.id = p_call and pc.entity_id = p_entity
     for update;
  if not found then
    return query select 'missing'::text, null::uuid;
    return;
  end if;
  if v_call.transcript_file_id = p_file then
    return query select 'already'::text, p_file;
    return;
  end if;
  if v_call.transcript_file_id is not null then
    return query select 'other_file'::text, v_call.transcript_file_id;
    return;
  end if;
  if app.provider_call_rank(v_call.status) < 3
     or not exists (select 1 from public.files f
                     where f.id = v_call.recording_file_id and f.entity_id = p_entity
                       and f.purpose = 'call_recording' and f.deleted_at is null)
     or exists (select 1 from public.opportunities o
                 where o.id = v_call.opportunity_id and o.anonymised_at is not null) then
    return query select 'not_recorded'::text, null::uuid;
    return;
  end if;
  if exists (select 1 from public.files f where f.id = p_file) then
    update public.files f
       set status = 'ready', updated_by = app.user_id()
     where f.id = p_file and f.entity_id = p_entity and f.purpose = 'call_transcript'
       and f.status = 'pending' and f.deleted_at is null
       and f.bucket = p_bucket and f.key = p_key and f.size = p_size and f.sha256 = p_sha256;
    if not found then
      raise exception 'the transcript is not the one reserved' using errcode = 'check_violation';
    end if;
  else
    insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                              status, scan_result, created_by)
      values (p_file, p_entity, 'call_transcript', p_bucket, p_key, 'call-transcript.txt',
              'text/plain', p_size, p_sha256, 'ready',
              pg_catalog.jsonb_build_object('scanner', 'none', 'source', 'speech_to_text'),
              app.user_id());
  end if;
  update public.provider_calls pc
     set transcript_file_id = p_file, transcript_failure = null, transcript_failed_at = null
   where pc.id = p_call;
  return query select 'attached'::text, p_file;
end
$$;
--> statement-breakpoint

-- 6. calls.summary.hold: one summary run at a time holds a completed call, so a redelivery and a
--    person's try-again at the same moment never both pay for it. Taken in one update, so of two
--    at once the second waits for the first's row and reads its hold. A hold ends by itself after
--    p_seconds: a run that stopped without letting go blocks no later one for longer. With
--    p_seconds 0 the run lets go of its own hold, never of another's.
create function app.hold_call_summary(p_entity smallint, p_call uuid, p_claim uuid, p_seconds integer)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_calls_process(p_entity);
  if p_claim is null or p_seconds is null or p_seconds < 0 or p_seconds > 600 then
    raise exception 'the run and up to ten minutes are required' using errcode = 'check_violation';
  end if;
  if p_seconds = 0 then
    update public.provider_calls pc
       set summary_claim_id = null, summary_claimed_until = null
     where pc.id = p_call and pc.entity_id = p_entity and pc.summary_claim_id = p_claim;
    return 'released';
  end if;
  update public.provider_calls pc
     set summary_claim_id = p_claim,
         summary_claimed_until = pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => p_seconds)
   where pc.id = p_call and pc.entity_id = p_entity and pc.status = 'completed'
     and (pc.summary_claim_id is null or pc.summary_claim_id = p_claim
          or pc.summary_claimed_until <= pg_catalog.clock_timestamp());
  if found then
    return 'held';
  end if;
  if exists (select 1 from public.provider_calls pc
              where pc.id = p_call and pc.entity_id = p_entity and pc.status = 'completed') then
    return 'busy';
  end if;
  return 'missing';
end
$$;
revoke execute on function app.hold_call_summary(smallint, uuid, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.hold_call_summary(smallint, uuid, uuid, integer) to app_user;
