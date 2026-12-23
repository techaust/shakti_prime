-- Teams made and filled from the screens (docs/07-security.md §3.2, docs/05-database.md §4.1): what
-- the database holds of a team, whoever writes it, and how a person's work follows them into it.
--
-- 1. The team on a role is a live one of the role's company, or of no company. The team is held
--    `for share`, so an archive or a move of it under way finishes first, and one that comes after
--    waits and then finds the person in it. As the caller, whose own policies hide a team they may
--    not write: a hidden team is refused like one of another company.
create function app.user_entity_roles_team() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_entity smallint;
  v_archived timestamptz;
begin
  if new.team_id is null then
    return new;
  end if;
  select t.entity_id, t.archived_at into v_entity, v_archived
    from public.teams t where t.id = new.team_id for share;
  if not found or (v_entity is not null and v_entity <> new.entity_id) then
    raise exception 'the team is not one of the company of the role'
      using errcode = '23514', constraint = 'user_entity_roles_team_company';
  end if;
  if v_archived is not null then
    raise exception 'the team is archived'
      using errcode = '23514', constraint = 'user_entity_roles_team_live';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.user_entity_roles_team() from public, readonly_reporter;
--> statement-breakpoint
create trigger team_of_the_company before insert or update of team_id, entity_id on user_entity_roles
  for each row execute function app.user_entity_roles_team();
--> statement-breakpoint
-- 2. A team with people in it is not archived, suspended and invited ones included; somebody who has
--    left takes no role again, so they hold no team back. Nor does it move to another company. A
--    person whose row the caller cannot read counts as one who is there.
create function app.teams_people() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.archived_at is not null and old.archived_at is null
     and exists (select 1 from public.user_entity_roles r
                   left join public.users u on u.id = r.user_id
                  where r.team_id = new.id and u.status is distinct from 'offboarded') then
    raise exception 'people are still in the team'
      using errcode = '23514', constraint = 'teams_archive_empty';
  end if;
  if new.entity_id is distinct from old.entity_id and new.entity_id is not null
     and exists (select 1 from public.user_entity_roles r
                  where r.team_id = new.id and r.entity_id <> new.entity_id) then
    raise exception 'the team is not one of the company of the role'
      using errcode = '23514', constraint = 'user_entity_roles_team_company';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.teams_people() from public, readonly_reporter;
--> statement-breakpoint
create trigger people_in_the_team before update of archived_at, entity_id on teams
  for each row execute function app.teams_people();
--> statement-breakpoint
-- 3. A change of the team alone is not an edit of the work: a list sorted by its last change, and
--    the retention rules that count from it (`app.lead_idle()`, `app.customer_idle()`), must not see
--    a person's every lead worked on the day they join a team. `updated_at` and `updated_by` stay.
create function app.set_updated_at_but_team() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.team_id is distinct from old.team_id
     and to_jsonb(new) - array['team_id', 'updated_at', 'updated_by']
       = to_jsonb(old) - array['team_id', 'updated_at', 'updated_by'] then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
  else
    new.updated_at := now();
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.set_updated_at_but_team() from public, readonly_reporter;
--> statement-breakpoint
drop trigger set_updated_at on account_entities;
--> statement-breakpoint
create trigger set_updated_at before update on account_entities
  for each row execute function app.set_updated_at_but_team();
--> statement-breakpoint
drop trigger set_updated_at on tasks;
--> statement-breakpoint
create trigger set_updated_at before update on tasks
  for each row execute function app.set_updated_at_but_team();
--> statement-breakpoint
drop trigger set_updated_at on inbox_items;
--> statement-breakpoint
create trigger set_updated_at before update on inbox_items
  for each row execute function app.set_updated_at_but_team();
--> statement-breakpoint
-- The lead's own trigger already leaves out its score, its Qualified time and the retention's note;
-- the team joins them.
create or replace function app.opportunities_set_updated_at() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if ((new.score, new.score_reasons_json, new.score_changed_at, new.score_changed_by,
       new.qualified_at, new.retention_kept_at, new.retention_kept_reason, new.team_id)
        is distinct from
      (old.score, old.score_reasons_json, old.score_changed_at, old.score_changed_by,
       old.qualified_at, old.retention_kept_at, old.retention_kept_reason, old.team_id))
     and to_jsonb(new) - array['score', 'score_reasons_json', 'score_changed_at',
                               'score_changed_by', 'qualified_at', 'retention_kept_at',
                               'retention_kept_reason', 'team_id', 'updated_at', 'updated_by']
       = to_jsonb(old) - array['score', 'score_reasons_json', 'score_changed_at',
                               'score_changed_by', 'qualified_at', 'retention_kept_at',
                               'retention_kept_reason', 'team_id', 'updated_at', 'updated_by'] then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
  else
    new.updated_at := now();
  end if;
  return new;
end
$$;
--> statement-breakpoint
-- 4. A person's work follows them into their team. In the transaction of the role change, for one
--    company of the request: the leads they own there, the customers they look after and their open
--    tasks and inbox items take the team their role row names, or none; the team is read from the
--    row, never given. It mends whatever differs, so work written meanwhile without the team is put
--    right by saving the roles again. An erased lead or customer, and a finished task or item, keeps
--    its team; a person with no role left in the company leaves their work where it stands.
--
--    The person's team is held first (the key of `holdPersonsTeam()` in packages/domain): whoever is
--    giving them work reads their team under the same lock, shared, so that work is either already
--    here to be moved or written with the new team. Then the rows, each table by id: the inbox item
--    before its lead, as a decision takes them, and the lead, its tasks and its customer as
--    app.handover_assign() and app.hand_over_customer() do.
create function app.move_work_to_team(p_user uuid, p_entity smallint)
  returns table (leads integer, customers integer, tasks integer, inbox_items integer)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_team uuid;
begin
  leads := 0;
  customers := 0;
  tasks := 0;
  inbox_items := 0;
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if not app.request_is_person() then
    raise exception 'only a person changes who is in a team' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('team-of:' || p_entity::text || ':' || p_user::text, 0));
  select r.team_id into v_team
    from public.user_entity_roles r where r.user_id = p_user and r.entity_id = p_entity;
  if not found then
    return next;
    return;
  end if;

  perform 1 from public.inbox_items i
    where i.assignee_id = p_user and i.state = 'open' and i.entity_id = p_entity
      and i.anonymised_at is null and i.team_id is distinct from v_team
    order by i.id for no key update;
  update public.inbox_items i set team_id = v_team
   where i.assignee_id = p_user and i.state = 'open' and i.entity_id = p_entity
     and i.anonymised_at is null and i.team_id is distinct from v_team;
  get diagnostics inbox_items = row_count;

  perform 1 from public.opportunities o
    where o.entity_id = p_entity and o.owner_id = p_user
      and o.anonymised_at is null and o.team_id is distinct from v_team
    order by o.id for no key update;
  update public.opportunities o set team_id = v_team
   where o.entity_id = p_entity and o.owner_id = p_user
     and o.anonymised_at is null and o.team_id is distinct from v_team;
  get diagnostics leads = row_count;

  perform 1 from public.tasks t
    where t.assignee_id = p_user and t.state = 'open' and t.entity_id = p_entity
      and t.team_id is distinct from v_team
    order by t.id for no key update;
  update public.tasks t set team_id = v_team
   where t.assignee_id = p_user and t.state = 'open' and t.entity_id = p_entity
     and t.team_id is distinct from v_team;
  get diagnostics tasks = row_count;

  perform 1 from public.account_entities ae
    where ae.entity_id = p_entity and ae.owner_id = p_user and ae.team_id is distinct from v_team
      and not exists (select 1 from public.accounts a
                       where a.id = ae.account_id and a.anonymised_at is not null)
    order by ae.id for no key update;
  update public.account_entities ae set team_id = v_team
   where ae.entity_id = p_entity and ae.owner_id = p_user and ae.team_id is distinct from v_team
     and not exists (select 1 from public.accounts a
                      where a.id = ae.account_id and a.anonymised_at is not null);
  get diagnostics customers = row_count;
  return next;
end
$$;
--> statement-breakpoint
revoke execute on function app.move_work_to_team(uuid, smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.move_work_to_team(uuid, smallint) to app_user;
--> statement-breakpoint
-- 5. A sizing outside its limits is always reviewed by somebody. The latest text of this definer
--    (people only, with app.request_is_person()) opened nothing for a lead with no team, or in a
--    team with no other lead; the review now goes to a General Manager of the company, and to an
--    Executive where there is none, and the task says why (`routed_reason`). It carries its person's
--    own team, as every task does. A new column in the answer needs the function dropped first.
drop function app.open_sizing_review(uuid, uuid, timestamptz);
--> statement-breakpoint
create function app.open_sizing_review(p_sizing uuid, p_task uuid, p_due timestamptz)
  returns table (task_id uuid, assignee_id uuid, team_id uuid, opened boolean, routed_reason text)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entity smallint;
  v_opportunity uuid;
  v_account uuid;
  v_team uuid;
  v_reviewer uuid;
  v_reviewer_team uuid;
  v_routed text;
  v_existing uuid;
begin
  if v_actor is null or not app.has_perm('crm.lead.write:own') then
    raise exception 'permission crm.lead.write:own required' using errcode = '42501';
  end if;
  -- A person as themselves: never an agent, the system or a voice session (app.request_is_person()).
  if not app.request_is_person() then
    raise exception 'a sizing review is opened by people only' using errcode = '42501';
  end if;
  -- The caller's own out-of-bounds sizing, on a lead that is not archived and that the caller may
  -- write (the scope opportunities_update asks).
  select s.entity_id, s.opportunity_id, o.account_id, o.team_id
    into v_entity, v_opportunity, v_account, v_team
    from public.sizings s
    join public.opportunities o on o.id = s.opportunity_id and o.entity_id = s.entity_id
   where s.id = p_sizing
     and s.created_by = v_actor
     and not s.in_bounds
     and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and o.archived_at is null
     and app.scope_ok('crm.lead.write', o.owner_id, o.team_id);
  if not found then
    raise exception 'sizing % is not an out-of-bounds sizing of the caller''s', p_sizing
      using errcode = '42501';
  end if;
  -- Two sizings of the lead recorded at once wait here for each other, so the second finds the
  -- review the first opened.
  perform 1 from public.opportunities where id = v_opportunity and entity_id = v_entity for update;
  -- The team lead: an active person with the Sales Team Lead role on the lead's team there, other
  -- than the recorder; else a General Manager of the company, else an Executive, by the same rule.
  -- The longest-serving first when there are two.
  select uer.user_id, uer.team_id,
         case when r.key <> 'sales_team_lead' then 'no_team_lead' end
    into v_reviewer, v_reviewer_team, v_routed
    from public.user_entity_roles uer
    join public.roles r on r.id = uer.role_id
     and ((r.key = 'sales_team_lead' and uer.team_id = v_team)
          or r.key in ('general_manager', 'executive'))
    join public.principals p on p.id = uer.user_id and p.kind = 'user'
    join public.users u on u.id = uer.user_id and u.status = 'active'
   where uer.entity_id = v_entity
     and uer.user_id <> v_actor
   order by case r.key when 'sales_team_lead' then 1 when 'general_manager' then 2 else 3 end,
            uer.created_at, uer.user_id
   limit 1;
  if not found then
    return;
  end if;
  select t.id
    into v_existing
    from public.tasks t
   where t.opportunity_id = v_opportunity
     and t.entity_id = v_entity
     and t.assignee_id = v_reviewer
     and t.kind = 'review'
     and t.state = 'open'
   limit 1;
  if found then
    return query select v_existing, v_reviewer, v_reviewer_team, false, v_routed;
    return;
  end if;
  insert into public.tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                            routed_reason, due_at, created_by)
  values (p_task, v_entity, v_opportunity, v_account, v_reviewer, v_reviewer_team, 'review',
          v_routed, p_due, v_actor);
  return query select p_task, v_reviewer, v_reviewer_team, true, v_routed;
end
$$;
--> statement-breakpoint
revoke execute on function app.open_sizing_review(uuid, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.open_sizing_review(uuid, uuid, timestamptz) to app_user;
