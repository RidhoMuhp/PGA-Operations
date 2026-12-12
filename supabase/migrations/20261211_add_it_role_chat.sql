-- =============================================================================
-- PGA Operations — Add 'it' Role to Internal Staff Chat Constraint
-- =============================================================================
-- Purpose:
--   Allows the new 'it' (IT) monitoring account to send messages in
--   public.operations_internal_messages.
--
-- Safe & Additive:
--   Does NOT modify or delete existing chat messages.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261211_add_it_role_chat.sql
-- =============================================================================

begin;

alter table public.operations_internal_messages
  drop constraint if exists operations_internal_messages_sender_role_check;

alter table public.operations_internal_messages
  add constraint operations_internal_messages_sender_role_check
  check (
    sender_role in (
      'developer',
      'manager',
      'admin_staff',
      'production_spv',
      'it'
    )
  );

commit;
