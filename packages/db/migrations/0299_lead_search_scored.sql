-- ⌘K search at volume (docs/04-architecture-appendix/lists.md, "Search at volume"). At 60,000 leads
-- a surname held by one customer in seven took app.lead_search_ids() about 230 ms for an Executive
-- and 150 ms for a tele-caller, most of it spent after the matches were found: every matching lead
-- was read again with its customer, site and contacts to be scored, and every name that starts with
-- the text was looked for through the trigram index, which hands back every row holding the
-- text's trigrams anywhere for a second check. The function keeps its arguments, its checks, the
-- leads it may return and their order (search-equivalence.test.ts holds it to the plain query over
-- the policies), with the test of a service principal 0064 gave it; three things change:
-- * A narrow pass finds the names and villages that start with the text through the btree indexes
--   on their lower case (`lead_search_indexes`): ilike is lower() and like, as Postgres runs it in UTF-8. The last
--   pass, which looks for the text anywhere, keeps the trigram indexes.
-- * The leads in scope are found first, then only their matched texts are scored, each distinct
--   text once, where the lookup found them.
-- * A lead is scored on all its texts only when a text that did not match could lift it. A text
--   that did not match a pass neither starts with the text (nor holds it, in the last pass) nor,
--   with the spelling match, resembles it at the pass's level; its tier is 0 and its closeness below
--   that level. So a lead whose matched texts reach the level is scored by them alone, and the rest
--   (a lead found by a phone, or by a name that starts with the text but is not close in spelling)
--   are scored whole, as before. Without the spelling match every lead is scored whole.
create or replace function app.lead_search_ids(
  p_text text,
  p_by_spelling boolean,
  p_phone_reversed text,
  p_max integer
) returns setof uuid
language plpgsql volatile security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
rows 20
as $$
declare
  v_user uuid := app.user_id();
  v_team uuid := app.team_id();
  v_entities int[] := app.entity_ids();
  v_lead_entity boolean := app.has_perm('crm.lead.read:entity');
  v_lead_team boolean := app.has_perm('crm.lead.read:team');
  v_lead_own boolean := app.has_perm('crm.lead.read:own');
  v_account_entity boolean := app.has_perm('crm.account.read:entity');
  v_account_team boolean := app.has_perm('crm.account.read:team');
  v_account_own boolean := app.has_perm('crm.account.read:own');
  -- An agent or a system principal reads a lead's customer by crm.account.read scope only
  -- (account_entities_read; 0064).
  v_agent boolean := coalesce(pg_catalog.current_setting('app.role', true), '') like 'agent:%'
    or coalesce(pg_catalog.current_setting('app.role', true), '') like 'system:%'
    or exists (select 1 from public.principals p
                where p.id = v_user and p.kind in ('agent', 'system'));
  v_want integer := least(greatest(coalesce(p_max, 0), 1), 200);
  -- The search's threshold (useNameSimilarity), or pg_trgm's default when none is set.
  v_threshold text := coalesce(nullif(
    pg_catalog.current_setting('pg_trgm.word_similarity_threshold', true), ''), '0.6');
  v_lower text := pg_catalog.lower(p_text);
  v_starts text;
  v_contains text;
  v_pattern text;
  -- A narrow pass's pattern, the text at the start, matched on the names in lower case through
  -- their btree indexes (ilike is lower() and like, as Postgres runs it in UTF-8).
  v_prefix boolean;
  v_lower_pattern text;
  v_phone text;
  v_level real;
  v_levels real[] := '{}';
  v_narrow integer := 1;
  -- The closeness at or above which a lead's score is known from the texts that matched.
  v_sure real;
  v_found integer;
  v_ids uuid[];
begin
  if v_user is null or not v_lead_own then
    raise exception 'permission crm.lead.read required' using errcode = 'insufficient_privilege';
  end if;
  v_starts := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_contains := '%' || v_starts;
  if p_by_spelling then
    select coalesce(pg_catalog.array_agg(l), '{}') into v_levels
      from pg_catalog.unnest('{0.9,0.7,0.55}'::real[]) l
     where l > v_threshold::real;
    v_narrow := pg_catalog.cardinality(v_levels);
  end if;

  -- Each pass finds the leads in scope with a matching name, village or phone. The narrow passes
  -- match a name or village that starts with the text, or resembles it at their level, and no
  -- phone; the last matches as the search does. A pass that finds at least the leads wanted, or
  -- the last, gives the answer: its leads in the search's order, the first v_want of them.
  for i in 1 .. v_narrow + 1 loop
    if i <= v_narrow then
      v_pattern := v_starts;
      v_phone := null;
      if p_by_spelling then
        v_level := v_levels[i];
        perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_level::text, true);
      end if;
    else
      v_pattern := v_contains;
      v_phone := p_phone_reversed;
      v_level := v_threshold::real;
      if p_by_spelling then
        perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_threshold, true);
      end if;
    end if;
    v_prefix := v_pattern = v_starts;
    v_lower_pattern := pg_catalog.lower(v_pattern);
    -- A text that did not match this pass neither starts with the text (nor holds it, in the last
    -- pass) nor, by spelling, resembles it at v_level or more; so its tier is 0 and its closeness
    -- below v_level. A lead whose matched texts reach v_level is scored by them alone. Without the
    -- spelling match nothing bounds the closeness of the other texts, so every lead is scored whole.
    v_sure := case when p_by_spelling then v_level else 2 end;

    -- The customers and sites with a matching name, village or phone, each with the text that
    -- matched (none for a phone).
    with account_texts as (
      select a.id as account_id, a.name as text from public.accounts a
       where v_prefix and pg_catalog.lower(a.name) like v_lower_pattern
      union all
      select a.id, a.name from public.accounts a where not v_prefix and a.name ilike v_pattern
      union all
      select a.id, a.name from public.accounts a
       where p_by_spelling and p_text operator(public.<%) a.name
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where v_prefix and pg_catalog.lower(c.name) like v_lower_pattern
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where not v_prefix and c.name ilike v_pattern
      union all
      select ac.account_id, c.name from public.contacts c
        join public.account_contacts ac on ac.contact_id = c.id
       where p_by_spelling and p_text operator(public.<%) c.name
      union all
      select ac.account_id, null from public.contact_phones ph
        join public.account_contacts ac on ac.contact_id = ph.contact_id
       where ph.e164_reversed ^@ v_phone
    ),
    site_texts as (
      select cs.id as site_id, cs.village as text from public.customer_sites cs
       where v_prefix and pg_catalog.lower(cs.village) like v_lower_pattern
      union all
      select cs.id, cs.village from public.customer_sites cs
       where not v_prefix and cs.village ilike v_pattern
      union all
      select cs.id, cs.village from public.customer_sites cs
       where p_by_spelling and p_text operator(public.<%) cs.village
    ),
    -- Their leads that the caller may read, as the policies read them.
    leads as materialized (
      select o.id, o.account_id, o.site_id, o.updated_at from public.opportunities o
       where o.account_id in (select account_id from account_texts)
         and o.archived_at is null
         and o.entity_id = any (v_entities)
         and (v_lead_entity
           or (v_lead_team and o.team_id = v_team)
           or (v_lead_own and o.owner_id = v_user))
         and (not v_agent or exists (
           select 1 from public.account_entities ae
            where ae.account_id = o.account_id
              and ae.entity_id = any (v_entities)
              and (v_account_entity
                or (v_account_team and ae.team_id = v_team)
                or (v_account_own and ae.owner_id = v_user))))
      union
      select o.id, o.account_id, o.site_id, o.updated_at from public.opportunities o
       where o.site_id in (select site_id from site_texts)
         and o.archived_at is null
         and o.entity_id = any (v_entities)
         and (v_lead_entity
           or (v_lead_team and o.team_id = v_team)
           or (v_lead_own and o.owner_id = v_user))
         and (not v_agent or exists (
           select 1 from public.account_entities ae
            where ae.account_id = o.account_id
              and ae.entity_id = any (v_entities)
              and (v_account_entity
                or (v_account_team and ae.team_id = v_team)
                or (v_account_own and ae.owner_id = v_user))))
    ),
    -- Each matched text of those leads scored once however many leads carry it, with the tier and
    -- closeness of matchTier() and similarityTo() (packages/domain/src/queries).
    lead_texts as (
      select l.id, t.text from leads l join account_texts t on t.account_id = l.account_id
      union all
      select l.id, t.text from leads l join site_texts t on t.site_id = l.site_id
    ),
    text_scores as (
      select t.text,
             case when pg_catalog.lower(t.text) = v_lower then 2
                  when t.text ilike v_starts then 1 else 0 end as tier,
             coalesce(public.word_similarity(p_text, t.text), 0) as closeness
        from (select distinct text from lead_texts) t
    ),
    -- A lead's best matched text.
    matched as (
      select lt.id, max(coalesce(s.tier, 0)) as tier, max(coalesce(s.closeness, 0)) as closeness
        from lead_texts lt left join text_scores s on s.text = lt.text
       group by lt.id
    ),
    -- The leads a text that did not match may still lift: each scored on all its texts, each
    -- name and village once however many leads carry it.
    unsure as (
      select l.id, a.name as account_name, cs.village, l.account_id
        from leads l
        join matched m on m.id = l.id
        join public.accounts a on a.id = l.account_id
        left join public.customer_sites cs on cs.id = l.site_id
       where m.closeness < v_sure
    ),
    unsure_contacts as (
      select ac.account_id, c.name
        from (select distinct account_id from unsure) u
        join public.account_contacts ac on ac.account_id = u.account_id
        join public.contacts c on c.id = ac.contact_id
    ),
    scores as (
      select t.text,
             case when pg_catalog.lower(t.text) = v_lower then 2
                  when t.text ilike v_starts then 1 else 0 end as tier,
             coalesce(public.word_similarity(p_text, t.text), 0) as closeness
        from (select account_name as text from unsure
              union select village from unsure
              union select name from unsure_contacts) t
    ),
    contact_scores as materialized (
      select uc.account_id, max(sc.tier) as tier, max(sc.closeness) as closeness
        from unsure_contacts uc join scores sc on sc.text = uc.name
       group by uc.account_id
    ),
    ranked as (
      select l.id, m.tier, m.closeness, l.updated_at
        from leads l
        join matched m on m.id = l.id
       where m.closeness >= v_sure
      union all
      select u.id,
             greatest(sa.tier, sv.tier, sc.tier),
             greatest(sa.closeness, sv.closeness, sc.closeness),
             l.updated_at
        from unsure u
        join leads l on l.id = u.id
        join scores sa on sa.text = u.account_name
        left join scores sv on sv.text = u.village
        left join contact_scores sc on sc.account_id = u.account_id
    )
    select (select pg_catalog.count(*) from leads),
           array(select r.id from ranked r
                  order by r.tier desc, r.closeness desc, r.updated_at desc, r.id desc
                  limit v_want)
      into v_found, v_ids;

    exit when v_pattern = v_contains or v_found >= v_want;
  end loop;
  if p_by_spelling then
    perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', v_threshold, true);
  end if;

  return query select x.id from pg_catalog.unnest(v_ids) with ordinality as x(id, n) order by x.n;
end
$$;
