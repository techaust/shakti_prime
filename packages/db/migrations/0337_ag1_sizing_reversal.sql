-- AG1, the Sizing & Quote agent (docs/03-roadmap-appendix/phase6.md §5): a quote the agent made on
-- its own under Automatic is undone by a person's withdraw (`sales.quote.withdraw`, REVERSALS).
-- app.agent_note_reversal() of the AU1 migration is redefined with one more case, the quote
-- withdrawn; every other line is AU1's as it stands on main.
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
    when 'sales.quote.create' then exists (
      select 1 from public.quotes q
       where q.id = p_result and q.entity_id = p_entity and q.state = 'withdrawn')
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
