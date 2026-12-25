-- The blind count of leftover stock, company by company (vs-returns), as the counts' other tables
-- have it: a request over several companies comes without inventory.count.record when the person's
-- role in one of them does not hold it, so the companies in which their counts are blind are asked
-- of app.stock_count_blind(), once a statement, and not of the request's rights.
alter policy surplus_pool_count_blind on surplus_pool
  using (not (select cardinality(app.stock_count_blind()) > 0)
         or entity_id <> all ((select app.stock_count_blind())::int[])
         or not app.stock_count_hidden(entity_id, bin_id, item_id));
