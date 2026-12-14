-- Covering indexes for foreign keys (Supabase performance advisor 0001).
-- Composite (member/poll/expense, space) keys are used by cascades and lookups.
create index availability_member_idx on public.availability (member_id, space_id);
create index availability_created_by_idx on public.availability (created_by);
create index events_from_poll_idx on public.events (from_poll_id, space_id);
create index events_created_by_idx on public.events (created_by);
create index expense_shares_expense_idx on public.expense_shares (expense_id, space_id);
create index expense_shares_member_idx on public.expense_shares (member_id, space_id);
create index expenses_paid_by_idx on public.expenses (paid_by, space_id);
create index expenses_created_by_idx on public.expenses (created_by);
create index invitations_member_idx on public.invitations (member_id, space_id);
create index invitations_created_by_idx on public.invitations (created_by);
create index invitations_claimed_by_idx on public.invitations (claimed_by);
create index notes_created_by_idx on public.notes (created_by);
create index poll_options_poll_space_idx on public.poll_options (poll_id, space_id);
create index poll_votes_member_idx on public.poll_votes (member_id, space_id);
create index poll_votes_option_space_idx on public.poll_votes (option_id, space_id);
create index poll_votes_created_by_idx on public.poll_votes (created_by);
create index polls_confirmed_option_idx on public.polls (confirmed_option_id, space_id);
create index polls_event_idx on public.polls (event_id, space_id);
create index polls_created_by_idx on public.polls (created_by);
create index settlements_from_idx on public.settlements (from_member, space_id);
create index settlements_to_idx on public.settlements (to_member, space_id);
create index settlements_created_by_idx on public.settlements (created_by);
create index shopping_items_created_by_idx on public.shopping_items (created_by);
create index tasks_assignee_idx on public.tasks (assignee_id, space_id);
create index tasks_created_by_idx on public.tasks (created_by);
