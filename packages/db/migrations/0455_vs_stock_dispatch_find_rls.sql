-- The search of the Dispatch list (vs-stock, the read S9 of its brief).

-- app.dispatch_find_ids(text, number, similarity, company, states, max): the ids of at most 200
-- dispatches of the request's companies (of one of them when it is named; in the states named, or
-- in any), the closest first, that the text finds by
--   - the dispatch's own number (p_number, when the text is one),
--   - any part of its delivery challan's or its order's number, from three characters,
--   - its customer's name, holding the text or, with a similarity, resembling it in spelling.
-- It is for whom app.dispatch_search_ids() is and app.dispatch_order_facts() already tells the
-- order's number and the customer's name of these dispatches: a person with inventory.stock.read or
-- inventory.dispatch.write for the company. A dispatch's own readers by its order find the order.
-- A part that many numbers hold ("26-27") takes the 500 newest of them, the number itself before all.
-- Names are matched as app.project_search_ids() matches them: in passes from the closest spelling
-- to the widest asked for, stopping once enough are found, and the similarity threshold is put
-- back after. The rows are read by the caller under the policies.
create function app.dispatch_find_ids(p_text text, p_number integer, p_similarity real,
                                      p_entity smallint, p_states text[], p_max integer)
returns setof uuid
language plpgsql security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set random_page_cost = 1.1
rows 20
as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_want integer := least(greatest(coalesce(p_max, 0), 1), 200);
  v_text text := pg_catalog.btrim(coalesce(p_text, ''));
  v_lower text := pg_catalog.lower(v_text);
  v_numbers boolean := pg_catalog.char_length(v_text) >= 3;
  v_named boolean := pg_catalog.char_length(v_text) >= 2;
  v_threshold text := coalesce(nullif(
    pg_catalog.current_setting('pg_trgm.word_similarity_threshold', true), ''), '0.6');
  v_starts text;
  v_contains text;
  v_levels real[];
  v_number_ids uuid[];
  v_numbers_found text[];
  v_last boolean;
  v_found integer;
  v_ids uuid[];
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')) then
    raise exception 'a person with inventory.stock.read or inventory.dispatch.write is required'
      using errcode = 'insufficient_privilege';
  end if;
  if p_entity is not null then
    v_entities := case when p_entity = any (v_entities) then array[p_entity]::int[]
                       else '{}'::int[] end;
  end if;
  v_starts := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    v_lower, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_contains := '%' || v_starts;
  v_levels := case when p_similarity is null then array[p_similarity]
                   else array[0.9, 0.7, 0.55, p_similarity]::real[] end;

  if v_numbers then
    select pg_catalog.array_agg(x.id), pg_catalog.array_agg(x.number)
      into v_number_ids, v_numbers_found
      from (select n.id, n.number
              from (select d.id, d.created_at, c.challan_no as number
                      from public.delivery_challans c
                      join public.dispatches d on d.id = c.dispatch_id
                     where c.challan_no ilike v_contains and d.entity_id = any (v_entities)
                       and (p_states is null or d.state = any (p_states))
                    union all
                    select d.id, d.created_at, so.so_no
                      from public.sales_orders so
                      join public.dispatches d on d.sales_order_id = so.id
                     where so.so_no ilike v_contains and d.entity_id = any (v_entities)
                       and (p_states is null or d.state = any (p_states))) n
             order by n.number = pg_catalog.upper(v_text) desc, n.created_at desc, n.id desc
             limit 500) x;
  end if;

  for i in 1 .. pg_catalog.cardinality(v_levels) loop
    v_last := i = pg_catalog.cardinality(v_levels);
    if p_similarity is not null then
      perform pg_catalog.set_config(
        'pg_trgm.word_similarity_threshold', v_levels[i]::text, true);
    end if;
    with named as (
      select a.id, a.name from public.accounts a
       where v_named and not v_last and pg_catalog.lower(a.name) like v_starts
      union
      select a.id, a.name from public.accounts a
       where v_named and v_last and a.name ilike v_contains
      union
      select a.id, a.name from public.accounts a
       where v_named and p_similarity is not null and v_text operator(public.<%) a.name
    ),
    -- The dispatches with a matching number or customer, each with the text that matched.
    hits as (
      select d.id, null::text as text, true as numbered from public.dispatches d
       where d.entity_id = any (v_entities) and d.dispatch_no = p_number
      union all
      select n.id, n.number, false
        from rows from (pg_catalog.unnest(v_number_ids), pg_catalog.unnest(v_numbers_found))
               as n(id, number)
      union all
      select d.id, n.name, false
        from named n
        join public.sales_orders so on so.account_id = n.id
        join public.dispatches d on d.sales_order_id = so.id
    ),
    ranked as (
      select d.id, d.created_at,
             max(case when h.numbered then 5
                      else case when pg_catalog.lower(h.text) = v_lower then 4
                                when pg_catalog.lower(h.text) like v_starts then 2 else 0 end
                           + public.word_similarity(v_text, h.text) end) as score
        from hits h
        join public.dispatches d on d.id = h.id
       where d.entity_id = any (v_entities)
         and (p_states is null or d.state = any (p_states))
       group by d.id, d.created_at
    )
    -- A pass is enough when the dispatches wanted all score at its level or above: a number that
    -- only holds the text may score below a name a wider pass would find.
    select (select pg_catalog.count(*) from ranked k where k.score >= v_levels[i]),
           array(select k.id from ranked k
                  order by k.score desc, k.created_at desc, k.id desc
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
revoke execute on function app.dispatch_find_ids(text, integer, real, smallint, text[], integer)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_find_ids(text, integer, real, smallint, text[], integer)
  to app_user, app_reader;
