-- AU1 promotion, Automatic and demotion (docs/03-roadmap-appendix/phase6.md §5, the run file
-- docs/runs/phase6/au1-autonomy.md). An Executive's recorded sign-off (agents.promotion.signoff,
-- the Executive's alone) is the only way an action type reaches Automatic, on one action type in
-- one company. An execution under Automatic records what it made (`result_id`), and a refused one
-- why (`refusal_reason`). Demotion is written only by two definers: the nightly check, run by the
-- platform's worker principal with the platform-only agents.autonomy.demote, and a person's undo
-- of what an execution made, found from the records themselves.

-- 1. The permissions: the sign-off is the Executive's alone, the demotion check the platform's.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- FN3 payment reminders
               'finance.reminders.process',
               -- D2 the e-way bill watch
               'inventory.eway.watch',
               -- AU1 the nightly demotion check
               'agents.autonomy.demote']::text[]
$$;
--> statement-breakpoint
create or replace function app.role_may_hold(p_role_key text, p_permission_key text) returns boolean
  language sql immutable set search_path = '' as $$
  select case
    when p_permission_key = any (app.platform_only_permissions()) then p_role_key like 'system:%'
    when p_permission_key = 'agents.note.write' then p_role_key like 'agent:%'
    when p_permission_key like 'admin.%' or p_permission_key = 'integrations.dlq.replay'
      or p_permission_key = 'agents.promotion.signoff'
      then p_role_key = 'executive'
    when p_permission_key = 'finance.cost.read' then p_role_key in ('executive', 'accounts')
    when p_permission_key = 'procurement.rate.read'
      then p_role_key in ('executive', 'inventory_manager', 'accounts')
    else true
  end
$$;
--> statement-breakpoint

-- 2. agent_configs: Automatic is set only by the sign-off, on one action type in one company; the
--    demotion columns are written only by the definers below (the owner), never by a request.
create or replace function app.agent_configs_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if current_user <> 'app_user' then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.autonomy is not null or new.daily_spend_cap_paise is not null))
     or (tg_op = 'UPDATE' and (new.autonomy is distinct from old.autonomy
                               or new.daily_spend_cap_paise is distinct from old.daily_spend_cap_paise)) then
    if not app.has_perm('agents.autonomy.write:all') then
      raise exception 'agent autonomy needs agents.autonomy.write' using errcode = '42501';
    end if;
  end if;
  if new.autonomy = 'automatic'
     and (tg_op = 'INSERT' or old.autonomy is distinct from 'automatic') then
    if not app.has_perm('agents.promotion.signoff:all') then
      raise exception 'Automatic needs the sign-off' using errcode = '42501';
    end if;
    if new.agent is null or new.action_type is null or new.entity_id is null then
      raise exception 'Automatic is set on one action type in one company' using errcode = '42501';
    end if;
  end if;
  if (tg_op = 'INSERT' and (new.demoted_at is not null or new.demotion_cause is not null))
     or (tg_op = 'UPDATE' and (new.demoted_at is distinct from old.demoted_at
                               or new.demotion_cause is distinct from old.demotion_cause)) then
    raise exception 'a demotion is recorded only by the demotion check' using errcode = '42501';
  end if;
  if (tg_op = 'INSERT' and not new.enabled)
     or (tg_op = 'UPDATE' and new.enabled is distinct from old.enabled) then
    if not app.has_perm('agents.killswitch:all') then
      raise exception 'a kill switch needs agents.killswitch' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.agent is distinct from old.agent
                           or new.action_type is distinct from old.action_type
                           or new.entity_id is distinct from old.entity_id) then
    raise exception 'an agent setting keeps its agent, action type and company' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_configs_guard() from public, readonly_reporter;
--> statement-breakpoint

-- 3. agent_actions: an agent files an action with no decision and no reversal; the anonymisation
--    exception of 0142 is kept; the decision changes once, from proposed; and a reversal is
--    recorded once on an executed action, by the reversal definer alone (no request role may
--    update an executed action: agent_actions_update reads only proposed ones, and the columns
--    are not granted).
drop policy agent_actions_insert on agent_actions;
--> statement-breakpoint
create policy agent_actions_insert on agent_actions for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and agent like 'agent:%'
  and agent = (select coalesce(current_setting('app.role', true), ''))
  and state in ('proposed', 'shadowed', 'executed')
  and decided_by is null and decided_at is null and decided_input_json is null and not edited
  and reversed_at is null and reversed_by is null);
--> statement-breakpoint
create or replace function app.agent_actions_append_only() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'agent_actions is append-only' using errcode = '42501';
  end if;
  if new.input_json = old.input_json - array['note', 'title']
     and new.decided_input_json is not distinct from (old.decided_input_json - array['note', 'title'])
     and (pg_catalog.to_jsonb(new) - 'input_json' - 'decided_input_json')
         = (pg_catalog.to_jsonb(old) - 'input_json' - 'decided_input_json')
     and app.in_lead_anonymise_scope(old.input_json ->> 'opportunityId') then
    return new;
  end if;
  if old.state = 'executed' and old.reversed_at is null and new.reversed_at is not null
     and (pg_catalog.to_jsonb(new) - 'reversed_at' - 'reversed_by')
         = (pg_catalog.to_jsonb(old) - 'reversed_at' - 'reversed_by') then
    return new;
  end if;
  if old.state <> 'proposed'
     or new.id <> old.id or new.entity_id <> old.entity_id or new.run_id <> old.run_id
     or new.agent <> old.agent or new.action_type <> old.action_type
     or new.input_json <> old.input_json or new.autonomy <> old.autonomy
     or new.created_at <> old.created_at or new.created_by <> old.created_by
     or new.result_id is distinct from old.result_id
     or new.refusal_reason is distinct from old.refusal_reason
     or new.reversed_at is distinct from old.reversed_at
     or new.reversed_by is distinct from old.reversed_by then
    raise exception 'agent_actions changes only its decision, once' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_actions_append_only() from public, readonly_reporter;
--> statement-breakpoint
create index agent_actions_reversed_by_idx on agent_actions (reversed_by);
--> statement-breakpoint

-- 4. The nightly demotion check of one company (agents.autonomy.demote_check): every Automatic
--    action type there, its decisions and executions from `p_since` to `p_until` read under the agent's
--    settings lock (the one `lockAgentSettingsForChange()` takes); one whose share approved as
--    proposed or executed and not undone is under `p_min_share` goes back to Needs approval. The
--    figures are counted here, never taken from the caller. Answers each demotion with its counts.
create or replace function app.agent_demotion_check(
  p_entity smallint, p_since timestamptz, p_until timestamptz, p_min_share numeric)
  returns table (config_id uuid, agent text, action_type text, decided int, unedited int)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_decided int;
  v_unedited int;
begin
  if app.user_id() is null or not app.has_perm('agents.autonomy.demote:all') then
    raise exception 'agents.autonomy.demote is required to check demotions' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_min_share is null or p_min_share <= 0 or p_min_share > 1 or p_since is null
     or p_until is null or p_until < p_since then
    raise exception 'the demotion rule is not valid' using errcode = '22023';
  end if;
  for r in
    select c.id, c.agent, c.action_type from public.agent_configs c
     where c.entity_id = p_entity and c.action_type is not null and c.autonomy = 'automatic'
     order by c.agent, c.action_type
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('agent-config:' || r.agent, 0));
    select count(*)::int,
           (count(*) filter (where a.state = 'approved' and not a.edited))::int
      into v_decided, v_unedited
      from public.agent_actions a
     where a.entity_id = p_entity and a.agent = r.agent and a.action_type = r.action_type
       and a.autonomy = 'needs_approval' and a.state in ('approved', 'rejected')
       and a.decided_at >= p_since and a.decided_at <= p_until;
    select v_decided + count(*)::int,
           v_unedited + (count(*) filter (where a.reversed_at is null))::int
      into v_decided, v_unedited
      from public.agent_actions a
     where a.entity_id = p_entity and a.agent = r.agent and a.action_type = r.action_type
       and a.state = 'executed' and a.created_at >= p_since and a.created_at <= p_until;
    if v_decided > 0 and v_unedited < p_min_share * v_decided then
      update public.agent_configs c
         set autonomy = 'needs_approval', demoted_at = pg_catalog.now(),
             demotion_cause = 'unedited_share_low', updated_by = app.user_id()
       where c.id = r.id and c.autonomy = 'automatic';
      if found then
        config_id := r.id;
        agent := r.agent;
        action_type := r.action_type;
        decided := v_decided;
        unedited := v_unedited;
        return next;
      end if;
    end if;
  end loop;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_demotion_check(smallint, timestamptz, timestamptz, numeric) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.agent_demotion_check(smallint, timestamptz, timestamptz, numeric) to app_user;
--> statement-breakpoint

-- 5. A person's undo of what an execution under Automatic made (agents.reversal.note, run inside
--    that person's own cancel, dismissal, reassignment or correction): the latest execution of the
--    action type in the company since `p_since` that made `p_result`, not yet undone, and only
--    when the records show it undone now: its task cancelled, its duplicate card dismissed, its
--    lead with another owner, or a fact it set on the lead changed. The execution is marked
--    reversed and the action type, if still Automatic there, goes back to Needs approval under
--    the agent's settings lock. Only a person calls it; it answers nothing for anything else.
create or replace function app.agent_note_reversal(
  p_entity smallint, p_action_type text, p_result uuid, p_since timestamptz)
  returns table (action_id uuid, agent text, config_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v record;
  v_undone boolean;
  v_config uuid;
begin
  if app.user_id() is null or app.is_agent_request()
     or not exists (select 1 from public.principals p
                     where p.id = app.user_id() and p.kind = 'user' and p.archived_at is null) then
    raise exception 'only a person undoes what an agent did' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select a.id, a.agent, a.input_json into v
    from public.agent_actions a
   where a.result_id = p_result and a.entity_id = p_entity and a.action_type = p_action_type
     and a.state = 'executed' and a.autonomy = 'automatic' and a.reversed_at is null
     and a.created_at >= p_since
   order by a.created_at desc, a.id desc
   limit 1;
  if not found then
    return;
  end if;
  v_undone := case p_action_type
    when 'crm.task.create' then exists (
      select 1 from public.tasks t
       where t.id = p_result and t.entity_id = p_entity and t.state = 'cancelled')
    when 'crm.duplicate.suggest' then exists (
      select 1 from public.duplicate_candidates d
       where d.id = p_result and d.entity_id = p_entity and d.state = 'dismissed')
    when 'crm.opportunity.assign' then exists (
      select 1 from public.opportunities o
       where o.id = p_result and o.entity_id = p_entity
         and o.owner_id is distinct from (v.input_json ->> 'ownerId')::uuid)
    when 'crm.lead.qualification.set' then exists (
      -- Each fact as its column keeps it: the agent's value cast to the column's own type, so a
      -- value the column rounded (7.555 kept as 7.56) is not taken for a person's change.
      select 1
        from public.lead_qualifications q,
             pg_catalog.jsonb_each(coalesce(v.input_json -> 'facts', '{}'::jsonb)) f(key, value)
       where q.opportunity_id = p_result and q.entity_id = p_entity
         and case f.key
               when 'pumpDepthFt'
                 then q.pump_depth_ft is distinct from (f.value #>> '{}')::integer
               when 'requiredHp'
                 then q.required_hp is distinct from (f.value #>> '{}')::numeric(6, 2)
               when 'monthlyBillRupees'
                 then q.monthly_bill_rupees is distinct from (f.value #>> '{}')::numeric(14, 2)
               when 'roofAreaSqFt'
                 then q.roof_area_sq_ft is distinct from (f.value #>> '{}')::integer
               when 'sanctionedLoadKw'
                 then q.sanctioned_load_kw is distinct from (f.value #>> '{}')::numeric(8, 2)
               when 'discomConsumerNo'
                 then q.discom_consumer_no is distinct from (f.value #>> '{}')
               else false
             end)
    else false
  end;
  if not v_undone then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('agent-config:' || v.agent, 0));
  update public.agent_actions a
     set reversed_at = pg_catalog.now(), reversed_by = app.user_id()
   where a.id = v.id and a.reversed_at is null;
  update public.agent_configs c
     set autonomy = 'needs_approval', demoted_at = pg_catalog.now(),
         demotion_cause = 'reversed', updated_by = app.user_id()
   where c.agent = v.agent and c.action_type = p_action_type and c.entity_id = p_entity
     and c.autonomy = 'automatic'
  returning c.id into v_config;
  action_id := v.id;
  agent := v.agent;
  config_id := v_config;
  return next;
end
$$;
--> statement-breakpoint
revoke execute on function app.agent_note_reversal(smallint, text, uuid, timestamptz) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.agent_note_reversal(smallint, text, uuid, timestamptz) to app_user;
