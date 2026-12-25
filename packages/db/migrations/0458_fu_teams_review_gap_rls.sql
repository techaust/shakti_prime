-- Why nobody was there to review a sizing outside its limits, as things stand now (docs/05-database.md
-- §4.1, docs/03-roadmap-appendix/phase1.md §6.7), so the sentence on the sizing and on the customer's
-- page advises what helps and never tells somebody to ask themself. By the rule of
-- `app.open_sizing_review()` for who may review:
--   'someone_now'    somebody but the recorder may review it by now;
--   'no_team'        the lead has no team, and the company has a team lead in one;
--   'only_recorder'  the recorder is the only one who may;
--   'nobody'         there is no such person at all.
-- Null for a sizing on a lead the caller may not read, or outside the request.
create function app.sizing_review_gap(p_sizing uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_team uuid;
  v_recorder uuid;
  v_other boolean;
  v_self boolean;
  v_lead_elsewhere boolean;
begin
  if app.user_id() is null then
    return null;
  end if;
  select s.entity_id, o.team_id, s.created_by into v_entity, v_team, v_recorder
    from public.sizings s
    join public.opportunities o on o.id = s.opportunity_id and o.entity_id = s.entity_id
   where s.id = p_sizing
     and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and app.scope_ok('crm.lead.read', o.owner_id, o.team_id);
  if not found then
    return null;
  end if;
  select coalesce(bool_or(x.may and x.user_id <> v_recorder), false),
         coalesce(bool_or(x.may and x.user_id = v_recorder), false),
         coalesce(bool_or(not x.may and x.user_id <> v_recorder), false)
    into v_other, v_self, v_lead_elsewhere
    from (select uer.user_id,
                 r.key <> 'sales_team_lead' or coalesce(uer.team_id = v_team, false) as may
            from public.user_entity_roles uer
            join public.roles r on r.id = uer.role_id
             and (r.key in ('general_manager', 'executive')
                  or (r.key = 'sales_team_lead' and uer.team_id is not null))
            join public.principals p on p.id = uer.user_id and p.kind = 'user'
            join public.users u on u.id = uer.user_id and u.status = 'active'
           where uer.entity_id = v_entity) x;
  return case when v_other then 'someone_now'
              when v_team is null and v_lead_elsewhere then 'no_team'
              when v_self then 'only_recorder'
              else 'nobody' end;
end
$$;
--> statement-breakpoint
revoke execute on function app.sizing_review_gap(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.sizing_review_gap(uuid) to app_user, app_reader;
