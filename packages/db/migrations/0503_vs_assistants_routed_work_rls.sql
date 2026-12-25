-- Work handed to a person in the Agent Inbox is theirs (docs/05-database.md §5, `inbox_items`).
--
-- 1. An enquiry handed to somebody (`routed_work`) was read, counted and marked done by everybody who
--    acts on the company's inbox, the people of stock, projects and money too: one press took a new
--    lead away from who should call it. It is read and closed by the person it was handed to and by
--    who may give that lead to somebody, in the company or in the team it is on, and by nobody else.
--    Whoever closed it goes on reading it among what was decided. Suggestions are as they were.
drop policy inbox_items_read on inbox_items;
--> statement-breakpoint
create policy inbox_items_read on inbox_items for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('agents.inbox.act:entity'))
    or ((select app.has_perm('agents.inbox.act:team')) and team_id = (select app.team_id()))
    or ((select app.has_perm('agents.inbox.act:own')) and assignee_id = (select app.user_id())))
  and (kind <> 'routed_work'
    or assignee_id = (select app.user_id())
    or done_by = (select app.user_id())
    or (select app.has_perm('crm.lead.assign:entity') and app.has_perm('crm.lead.write:entity'))
    or ((select app.has_perm('crm.lead.assign:team') and app.has_perm('crm.lead.write:team'))
        and team_id = (select app.team_id()))));
--> statement-breakpoint
drop policy inbox_items_update on inbox_items;
--> statement-breakpoint
create policy inbox_items_update on inbox_items for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and app.scope_ok('agents.inbox.act', assignee_id, team_id)
         and (kind <> 'routed_work'
           or assignee_id = (select app.user_id())
           or (select app.has_perm('crm.lead.assign:entity') and app.has_perm('crm.lead.write:entity'))
           or ((select app.has_perm('crm.lead.assign:team') and app.has_perm('crm.lead.write:team'))
               and team_id = (select app.team_id()))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and app.scope_ok('agents.inbox.act', assignee_id, team_id)
              and done_by = (select app.user_id()));
--> statement-breakpoint
-- 2. Handed work about a lead is dealt with once the lead is given to somebody: the item is closed
--    with it, by whoever gave it. A definer, since a person who gives a lead away may not act on an
--    item handed to a colleague, nor the platform on anybody's. It closes nothing unless this very
--    request has just written the lead, and answers the items it closed, for their audit rows.
create function app.close_routed_work(p_entity smallint, p_opportunity uuid) returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.opportunities o
                  where o.id = p_opportunity and o.entity_id = p_entity
                    and p_entity = any (app.entity_ids())
                    and o.owner_id is not null
                    and o.updated_by = app.user_id() and o.updated_at = pg_catalog.now()) then
    raise exception 'the lead was not given away in this request' using errcode = '42501';
  end if;
  return query
    update public.inbox_items i
       set state = 'done', done_by = app.user_id(), done_at = pg_catalog.now(),
           updated_by = app.user_id()
     where i.subject_id = p_opportunity and i.subject_type = 'opportunity'
       and i.entity_id = p_entity and i.kind = 'routed_work' and i.state = 'open'
    returning i.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.close_routed_work(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.close_routed_work(smallint, uuid) to app_user;
--> statement-breakpoint
-- 3. Handed work whose lead has gone to somebody else since is closed, by whoever wrote the lead last.
update inbox_items i
   set state = 'done', done_at = now(), done_by = coalesce(o.updated_by, o.created_by, i.created_by)
  from opportunities o
 where i.kind = 'routed_work' and i.state = 'open' and i.subject_type = 'opportunity'
   and o.id = i.subject_id and o.entity_id = i.entity_id
   and o.owner_id is not null and i.assignee_id is not null and o.owner_id <> i.assignee_id;
