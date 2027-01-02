-- Polish złoty for costs, budgets and the profile (WCW-259). Prices of WeCanWhen itself (Stripe tables) are not touched.
-- The checks only get wider: every row there is still fits, and older app versions never send the new value.
-- Rollback: the same four checks without PLN (only while no row has it).
alter table public.profiles drop constraint profiles_currency_check,
  add constraint profiles_currency_check check (currency in ('EUR', 'CZK', 'GBP', 'USD', 'PLN'));
alter table public.expenses drop constraint expenses_currency_check,
  add constraint expenses_currency_check check (currency in ('EUR', 'CZK', 'GBP', 'USD', 'PLN'));
alter table public.settlements drop constraint settlements_currency_check,
  add constraint settlements_currency_check check (currency in ('EUR', 'CZK', 'GBP', 'USD', 'PLN'));
alter table public.space_budgets drop constraint space_budgets_currency_check,
  add constraint space_budgets_currency_check check (currency in ('EUR', 'CZK', 'GBP', 'USD', 'PLN'));
