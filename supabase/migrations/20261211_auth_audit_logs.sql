-- =============================================================================
-- PGA Operations — Authentication & Login Audit Log Migration
-- =============================================================================
-- Purpose:
--   Adds public.operations_auth_audit_logs to record staff login success,
--   failed login attempts, and logout events along with role, device/browser
--   summary, and client IP address. Never stores passwords or session tokens.
--
-- Safe & Additive:
--   Does NOT modify or delete any existing tables or operational data.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261211_auth_audit_logs.sql
-- =============================================================================

begin;

create table if not exists public.operations_auth_audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null
    check (event_type in ('login_success', 'login_failed', 'logout')),
  role text
    check (
      role is null
      or role in ('developer', 'manager', 'admin_staff', 'production_spv', 'it')
    ),
  role_label text,
  ip_address text,
  device_label text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists operations_auth_audit_logs_created_idx
  on public.operations_auth_audit_logs (created_at desc);

create index if not exists operations_auth_audit_logs_event_role_idx
  on public.operations_auth_audit_logs (event_type, role, created_at desc);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'pga_app') then
    execute 'grant select, insert on public.operations_auth_audit_logs to pga_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert on public.operations_auth_audit_logs to service_role';
  end if;
end
$$;

commit;
