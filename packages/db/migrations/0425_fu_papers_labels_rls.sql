-- Papers, labels and emails (docs/runs/phase7/fu-papers.md).
-- 1. A company's phone, email and website, printed on its papers once recorded: granted by name to
--    the request roles, as every column of `entities` but the sealed bank account is.
grant select (phone, email, website) on entities to app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. What a sheet of labels prints, now a dispatch's packages too (INV-07): for a package of the
--    request's companies, the hub it leaves from, its challan's number, its place among the
--    dispatch's packages, and who and where it goes to: a delivery's customer and their site
--    (the village, or the address of a site with none), a transfer's receiving hub and its
--    address, or a collection's customer with no place. A cancelled dispatch's packages are left
--    out. Serials and bins as before; still only for a holder of files.process.
create or replace function app.labels_for_print(p_kind text, p_ids uuid[]) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_labels jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if cardinality(coalesce(app.entity_ids(), '{}'::int[])) = 0 then
    raise exception 'no company in the request' using errcode = '42501';
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'at most 500 labels in a sheet' using errcode = '22023';
  end if;
  if p_kind = 'serial' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id,
             'serialNo', s.serial_no,
             'sku', i.sku,
             'itemName', i.name,
             'companyName', e.brand_name) order by o.ord), '[]'::jsonb)
      into v_labels
      from (select distinct on (u.id) u.id, u.ord
              from unnest(p_ids) with ordinality as u(id, ord)
             order by u.id, u.ord) o
      join public.serials s on s.id = o.id
      join public.items i on i.id = s.item_id
      join public.entities e on e.id = s.entity_id
     where s.entity_id = any (app.entity_ids());
  elsif p_kind = 'bin' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', b.id,
             'binCode', b.code,
             'hubCode', w.code,
             'hubName', w.name) order by o.ord), '[]'::jsonb)
      into v_labels
      from (select distinct on (u.id) u.id, u.ord
              from unnest(p_ids) with ordinality as u(id, ord)
             order by u.id, u.ord) o
      join public.bins b on b.id = o.id
      join public.warehouses w on w.id = b.warehouse_id
     where b.archived_at is null;
  elsif p_kind = 'package' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id,
             'hubName', fw.name,
             'challanNo', c.challan_no,
             'packageNo', p.package_no,
             'packageCount', (select count(*) from public.dispatch_packages x
                               where x.dispatch_id = p.dispatch_id),
             'toName', case when d.kind = 'transfer' then tw.name else a.name end,
             'place', case d.kind
                        when 'delivery' then nullif(concat_ws(', ',
                          coalesce(nullif(btrim(cs.village), ''), nullif(btrim(cs.address), '')),
                          nullif(btrim(cs.tehsil), ''),
                          nullif(concat_ws(' ', nullif(btrim(cs.district), ''), cs.pin), '')), '')
                        when 'transfer' then nullif(concat_ws(', ',
                          nullif(btrim(tw.address), ''), tw.pin_code), '')
                      end) order by o.ord), '[]'::jsonb)
      into v_labels
      from (select distinct on (u.id) u.id, u.ord
              from unnest(p_ids) with ordinality as u(id, ord)
             order by u.id, u.ord) o
      join public.dispatch_packages p on p.id = o.id
      join public.dispatches d on d.id = p.dispatch_id and d.entity_id = p.entity_id
      join public.delivery_challans c on c.dispatch_id = d.id
      join public.warehouses fw on fw.id = d.from_warehouse_id
      left join public.warehouses tw on tw.id = d.to_warehouse_id
      left join public.sales_orders so on so.id = d.sales_order_id
      left join public.accounts a on a.id = so.account_id
      left join public.customer_sites cs on cs.id = so.site_id
     where p.entity_id = any (app.entity_ids())
       and d.state <> 'cancelled';
  else
    return null;
  end if;
  return jsonb_build_object('labelKind', p_kind, 'labels', v_labels);
end
$$;
