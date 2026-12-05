-- =============================================================================
-- PGA Operations — Internal Staff Chat Table Migration
-- =============================================================================
-- Purpose:
--   Adds public.operations_internal_messages for authenticated staff internal
--   chat (3 channels: general, production, review) with sender identity derived
--   from the signed login session.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261204_internal_chat.sql
-- =============================================================================

begin;

create table if not exists public.operations_internal_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'general'
    check (channel in ('general', 'production', 'review')),
  sender_role text not null
    check (sender_role in ('developer', 'manager', 'admin_staff', 'production_spv')),
  sender_label text not null,
  message text not null
    check (length(trim(message)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists operations_internal_messages_channel_created_idx
  on public.operations_internal_messages (channel, created_at desc);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'pga_app') then
    execute 'grant select, insert, delete on public.operations_internal_messages to pga_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, delete on public.operations_internal_messages to service_role';
  end if;
end
$$;

commit;
