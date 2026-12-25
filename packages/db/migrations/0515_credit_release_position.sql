-- Whoever decides the release of a held order reads the figures the release is held to.
--
-- app.dealer_credit_position() answered Accounts and whoever may confirm the order. A role that an
-- Executive gives sales.credit.release and that confirms no orders was refused the very figures its
-- press repeats, so it could release nothing. It is now answered too: for the dealer of an order
-- that is held for credit and still a draft, in person, and only an order it reads itself.
create or replace function app.dealer_credit_position(p_entity smallint, p_account uuid, p_exclude uuid)
  returns table (credit_limit numeric, credit_days integer, terms_at timestamptz,
                 outstanding numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not app.has_perm('sales.credit.write:entity')
     and not (p_exclude is not null
              and exists (select 1 from public.sales_orders so
                           where so.id = p_exclude
                             and so.entity_id = p_entity
                             and so.account_id = p_account)
              and app.may_confirm_order(p_exclude))
     and not (p_exclude is not null
              and app.has_perm('sales.credit.release:all')
              and exists (select 1 from public.sales_orders so
                           where so.id = p_exclude
                             and so.entity_id = p_entity
                             and so.account_id = p_account
                             and so.state = 'draft'
                             and so.credit_held_at is not null)
              and app.order_person_reads(p_exclude)) then
    raise exception 'sales.credit.write or sales.order.confirm over the order is required, or sales.credit.release over a held one'
      using errcode = '42501';
  end if;
  return query select * from app.dealer_credit_figures(p_entity, p_account, p_exclude);
end
$$;
--> statement-breakpoint
revoke execute on function app.dealer_credit_position(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_credit_position(smallint, uuid, uuid) to app_user, app_reader;
