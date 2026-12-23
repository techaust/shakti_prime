-- The ⌘K search's candidates for customers, projects, dispatches and purchase orders
-- (docs/08-design-system.md §6, PRD RPT-03; DATABASE §4.1). Under row security Postgres uses
-- neither `ilike` nor pg_trgm's operators as an index condition (they are not leakproof), so a
-- search of its own would test every row the caller may read. Each definer below finds the ids
-- through the trigram indexes instead, keeps to the rows the caller may read as the table's read
-- policy does, and returns at most 200 of them, the best match first; the search
-- (packages/domain/src/queries/search) then reads only those rows, under the policies.
--
-- All four are for a person (`app.request_is_person()`): an agent, a voice session and the system
-- find nothing here, so none can probe for a customer's name.

-- 1. Customers, dealers included: by a name, a contact's name, a village or the last digits of a
--    phone (at least four), for whoever reads the customer by the account_entities_read rule: their
--    customer scope, or a lead of the customer in the company that they read. A text matches a name
--    or a village that holds it or, with p_similarity, resembles it at that word similarity. The
--    order is a matched text that is the text, then one that starts with it, then the closest in
--    spelling, then the customer changed last.
--    A caller who reads a company's or a team's customers is answered through the indexes, as
--    app.lead_search_ids() does it, in narrow passes first: a pass that finds the customers wanted
--    ends the search, and since a customer ranks by its best matched text, a wider pass could only
--    add customers that rank below them. A caller who reads only their own has few, so their own
--    customers are gathered first and all their texts tested in one pass; the page cost is that of
--    cached data, so a few hundred customers are read by their keys, never by reading every
--    customer.
create function app.customer_search_ranked(
  p_text text,
  p_similarity real,
  p_phone_reversed text,
  p_max integer
) returns setof uuid
language plpgsql security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set random_page_cost = 1.1
rows 20
as $$
declare
  v_user uuid := app.user_id();
  v_team uuid := app.team_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_account_entity boolean := app.has_perm('crm.account.read:entity');
  v_account_team boolean := app.has_perm('crm.account.read:team');
  v_account_own boolean := app.has_perm('crm.account.read:own');
  v_lead_entity boolean := app.has_perm('crm.lead.read:entity');
  v_lead_team boolean := app.has_perm('crm.lead.read:team');
  v_lead_own boolean := app.has_perm('crm.lead.read:own');
  -- A caller who reads at own scope only: no team's or company's customers or leads.
  v_mine boolean := not (v_account_entity or v_account_team or v_lead_entity or v_lead_team);
  v_want integer := least(greatest(coalesce(p_max, 0), 1), 200);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
  v_lower text := pg_catalog.lower(v_text);
  v_phone text := case when pg_catalog.char_length(coalesce(p_phone_reversed, '')) >= 4
                       then p_phone_reversed end;
  -- The request's own threshold, put back at the end (pg_trgm's default when none is set).
  v_threshold text := coalesce(nullif(
    pg_catalog.current_setting('pg_trgm.word_similarity_threshold', true), ''), '0.6');
  v_starts text;
  v_contains text;
  v_levels real[] := '{}';
  v_last boolean;
  v_found integer;
  v_ids uuid[];
begin
  if v_user is null or not app.request_is_person() or not (v_account_own or v_lead_own) then
    raise exception 'a person with crm.account.read or crm.lead.read is required'
      using errcode = 'insufficient_privilege';
  end if;
  if pg_catalog.char_length(v_text) < 2 then
    return;
  end if;
  v_starts := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    v_lower, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_contains := '%' || v_starts;
  -- The levels of the narrow passes, then the search's own; without spelling, one narrow pass
  -- (the names that start with the text) and the last.
  if v_mine then
    v_levels := array[p_similarity];
  elsif p_similarity is null then
    v_levels := array[null, null]::real[];
  else
    v_levels := array[0.9, 0.7, 0.55, p_similarity]::real[];
  end if;

  for i in 1 .. pg_catalog.cardinality(v_levels) loop
    v_last := i = pg_catalog.cardinality(v_levels);
    if p_similarity is not null then
      perform pg_catalog.set_config(
        'pg_trgm.word_similarity_threshold', v_levels[i]::text, true);
    end if;
    with mine as materialized (
      select ae.account_id from public.account_entities ae
       where v_mine and v_account_own and ae.owner_id = v_user and ae.entity_id = any (v_entities)
      union
      select o.account_id from public.opportunities o
       where v_mine and v_lead_own and o.owner_id = v_user and o.entity_id = any (v_entities)
         and o.archived_at is null
    ),
    -- Materialized, so their texts are read by their customers and only then tested, not looked
    -- up among everyone's through the trigram indexes.
    mine_texts as materialized (
      select a.id as account_id, a.name as text
        from mine m join public.accounts a on a.id = m.account_id
      union all
      select ac.account_id, c.name
        from mine m join public.account_contacts ac on ac.account_id = m.account_id
        join public.contacts c on c.id = ac.contact_id
      union all
      select cs.account_id, cs.village
        from mine m join public.customer_sites cs on cs.account_id = m.account_id
       where cs.archived_at is null
    ),
    -- The customers with a matching name, village or phone, each with the text that matched
    -- (none for a phone).
    texts as (
      select t.account_id, t.text from mine_texts t
       where t.text ilike v_contains
          or (p_similarity is not null and v_text operator(public.<%) t.text)
      union all
      select a.id, a.name from public.accounts a
       where not v_mine and not v_last and pg_catalog.lower(a.name) like v_starts
      union all
      select a.id, a.name from public.accounts a
       where not v_mine and v_last and a.name ilike v_contains
      union all
      select a.id, a.name from public.accounts a
       where not v_mine and p_similarity is not null and v_text operator(public.<%) a.name
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where not v_mine and not v_last and pg_catalog.lower(c.name) like v_starts
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where not v_mine and v_last and c.name ilike v_contains
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where not v_mine and p_similarity is not null and v_text operator(public.<%) c.name
      union all
      select cs.account_id, cs.village from public.customer_sites cs
       where not v_mine and not v_last and pg_catalog.lower(cs.village) like v_starts
         and cs.archived_at is null
      union all
      select cs.account_id, cs.village from public.customer_sites cs
       where not v_mine and v_last and cs.village ilike v_contains and cs.archived_at is null
      union all
      select cs.account_id, cs.village from public.customer_sites cs
       where not v_mine and p_similarity is not null and v_text operator(public.<%) cs.village
         and cs.archived_at is null
      union all
      select ac.account_id, null from public.contact_phones ph
        join public.account_contacts ac on ac.contact_id = ph.contact_id
       where v_last and ph.e164_reversed ^@ v_phone
    ),
    -- Those the caller may read, by the account_entities_read rule.
    readable as materialized (
      select a.id, a.updated_at
        from (select distinct t.account_id from texts t) m
        join public.accounts a on a.id = m.account_id and a.archived_at is null
       where exists (
         select 1 from public.account_entities ae
          where ae.account_id = a.id
            and ae.entity_id = any (v_entities)
            and (v_account_entity
              or (v_account_team and ae.team_id = v_team)
              or (v_account_own and ae.owner_id = v_user)
              or exists (
                select 1 from public.opportunities o
                 where o.account_id = ae.account_id
                   and o.entity_id = ae.entity_id
                   and o.archived_at is null
                   and (v_lead_entity
                     or (v_lead_team and o.team_id = v_team)
                     or (v_lead_own and o.owner_id = v_user)))))
    ),
    -- Each matched text once, however many customers carry it: 4 when it is the text, 2 when it
    -- starts with it, and its closeness in spelling (0 to 1) within each.
    scores as (
      select t.text,
             case when pg_catalog.lower(t.text) = v_lower then 4
                  when pg_catalog.lower(t.text) like v_starts then 2 else 0 end
               + public.word_similarity(v_text, t.text) as score
        from (select distinct x.text from texts x join readable r on r.id = x.account_id
               where x.text is not null) t
    ),
    ranked as (
      select r.id, r.updated_at, max(coalesce(s.score, 0)) as score
        from readable r
        join texts t on t.account_id = r.id
        left join scores s on s.text = t.text
       group by r.id, r.updated_at
    )
    select (select pg_catalog.count(*) from readable),
           array(select k.id from ranked k
                  order by k.score desc, k.updated_at desc, k.id desc
                  limit v_want)
      into v_found, v_ids;
    exit when v_found >= v_want;
  end loop;
  if p_similarity is not null then
    perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_threshold, true);
  end if;

  return query select x.id from pg_catalog.unnest(v_ids) with ordinality as x(id, n) order by x.n;
end
$$;
--> statement-breakpoint
revoke execute on function app.customer_search_ranked(text, real, text, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.customer_search_ranked(text, real, text, integer) to app_user, app_reader;
--> statement-breakpoint

-- 2. Projects: by any part of the project's number, from three characters, or by the customer's name
--    as above, for whoever reads the project by the projects_read rule (projects.read for the
--    company, or the projects a person owns or is on). Whoever reads a project reads its customer's
--    name (app.project_customers()), so a match by name tells no more. The order is that of the
--    customers, on the number and the name. A company's projects are found through the indexes in
--    the same narrow passes, a person's own gathered first.
create function app.project_search_ids(p_text text, p_similarity real, p_max integer)
returns setof uuid
language plpgsql security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set random_page_cost = 1.1
rows 20
as $$
declare
  v_user uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_mine boolean := not app.has_perm('projects.read:entity');
  v_want integer := least(greatest(coalesce(p_max, 0), 1), 200);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
  v_lower text := pg_catalog.lower(v_text);
  v_numbers boolean := pg_catalog.char_length(v_text) >= 3;
  v_threshold text := coalesce(nullif(
    pg_catalog.current_setting('pg_trgm.word_similarity_threshold', true), ''), '0.6');
  v_starts text;
  v_contains text;
  v_levels real[];
  v_last boolean;
  v_found integer;
  v_ids uuid[];
begin
  if v_user is null or not app.request_is_person() or not app.has_perm('projects.read:own') then
    raise exception 'a person with projects.read is required'
      using errcode = 'insufficient_privilege';
  end if;
  if pg_catalog.char_length(v_text) < 2 then
    return;
  end if;
  v_starts := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    v_lower, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_contains := '%' || v_starts;
  v_levels := case when v_mine or p_similarity is null then array[p_similarity]
                   else array[0.9, 0.7, 0.55, p_similarity]::real[] end;

  for i in 1 .. pg_catalog.cardinality(v_levels) loop
    v_last := i = pg_catalog.cardinality(v_levels);
    if p_similarity is not null then
      perform pg_catalog.set_config(
        'pg_trgm.word_similarity_threshold', v_levels[i]::text, true);
    end if;
    with mine as materialized (
      select p.id, p.project_no, a.name
        from public.projects p join public.accounts a on a.id = p.account_id
       where v_mine and p.owner_id = v_user
      union
      select p.id, p.project_no, a.name
        from public.project_assignments pa
        join public.projects p on p.id = pa.project_id
        join public.accounts a on a.id = p.account_id
       where v_mine and pa.person_id = v_user
    ),
    named as (
      select a.id, a.name from public.accounts a
       where not v_mine and not v_last and pg_catalog.lower(a.name) like v_starts
      union
      select a.id, a.name from public.accounts a
       where not v_mine and v_last and a.name ilike v_contains
      union
      select a.id, a.name from public.accounts a
       where not v_mine and p_similarity is not null and v_text operator(public.<%) a.name
    ),
    -- The projects with a matching number or customer, each with the text that matched.
    hits as (
      select p.id, p.project_no as text from public.projects p
       where not v_mine and v_numbers and p.project_no ilike v_contains
      union all
      select m.id, m.project_no from mine m where v_numbers and m.project_no ilike v_contains
      union all
      select m.id, m.name from mine m
       where m.name ilike v_contains
          or (p_similarity is not null and v_text operator(public.<%) m.name)
      union all
      select p.id, n.name from named n join public.projects p on p.account_id = n.id
    ),
    ranked as (
      select p.id, p.updated_at,
             max(case when pg_catalog.lower(h.text) = v_lower then 4
                      when pg_catalog.lower(h.text) like v_starts then 2 else 0 end
                 + public.word_similarity(v_text, h.text)) as score
        from hits h
        join public.projects p on p.id = h.id
       where p.entity_id = any (v_entities)
         and (not v_mine
           or p.owner_id = v_user
           or exists (select 1 from public.project_assignments pa
                       where pa.project_id = p.id and pa.person_id = v_user))
       group by p.id, p.updated_at
    )
    -- A pass is enough when the projects wanted all score at its level or above: a number that
    -- only holds the text may score below a name a wider pass would find.
    select (select pg_catalog.count(*) from ranked k where k.score >= v_levels[i]),
           array(select k.id from ranked k
                  order by k.score desc, k.updated_at desc, k.id desc
                  limit v_want)
      into v_found, v_ids;
    exit when v_found >= v_want;
  end loop;
  if p_similarity is not null then
    perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_threshold, true);
  end if;

  return query select x.id from pg_catalog.unnest(v_ids) with ordinality as x(id, n) order by x.n;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_search_ids(text, real, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_search_ids(text, real, integer) to app_user, app_reader;
--> statement-breakpoint

-- 3. Dispatches: by the dispatch's own number (p_number, when the text is one) or any part of its
--    delivery challan's number, from three characters, for the company's stock readers and
--    dispatchers, who alone open a dispatch's page: whoever reads one only with its order
--    (dispatches_read) finds the order. The dispatch of that number first, then a challan that is
--    the text, then the newest.
create function app.dispatch_search_ids(p_text text, p_number integer, p_max integer)
returns setof uuid
language plpgsql stable security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
rows 20
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
  v_contains text;
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')) then
    raise exception 'a person with inventory.stock.read or inventory.dispatch.write is required'
      using errcode = 'insufficient_privilege';
  end if;
  v_contains := '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    v_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  with hits as (
    select d.id from public.dispatches d
     where d.entity_id = any (v_entities) and d.dispatch_no = p_number
    union
    select c.dispatch_id from public.delivery_challans c
     where pg_catalog.char_length(v_text) >= 3 and c.challan_no ilike v_contains
  )
  select d.id
    from hits h
    join public.dispatches d on d.id = h.id
    left join public.delivery_challans c on c.dispatch_id = d.id
   where d.entity_id = any (v_entities)
   order by coalesce(d.dispatch_no = p_number, false) desc,
            coalesce(pg_catalog.lower(c.challan_no) = pg_catalog.lower(v_text), false) desc,
            d.created_at desc, d.id desc
   limit least(greatest(coalesce(p_max, 0), 1), 200);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_search_ids(text, integer, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_search_ids(text, integer, integer) to app_user, app_reader;
--> statement-breakpoint

-- 4. Purchase orders: by any part of the order's number, from three characters, for whoever reads
--    the company's orders by the purchase_orders_read rule. A number that is the text first, then
--    the newest.
create function app.purchase_order_search_ids(p_text text, p_max integer)
returns setof uuid
language plpgsql stable security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
rows 20
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('procurement.po.write:entity')) then
    raise exception 'a person with inventory.stock.read or procurement.po.write is required'
      using errcode = 'insufficient_privilege';
  end if;
  if pg_catalog.char_length(v_text) < 3 then
    return;
  end if;
  return query
  select p.id
    from public.purchase_orders p
   where p.entity_id = any (v_entities)
     and p.po_no ilike '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
           v_text, '\', '\\'), '%', '\%'), '_', '\_') || '%'
   order by pg_catalog.lower(p.po_no) = pg_catalog.lower(v_text) desc, p.created_at desc, p.id desc
   limit least(greatest(coalesce(p_max, 0), 1), 200);
end
$$;
--> statement-breakpoint
revoke execute on function app.purchase_order_search_ids(text, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.purchase_order_search_ids(text, integer) to app_user, app_reader;
