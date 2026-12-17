-- =============================================================================
-- PGA Operations — PGA NFC Studio Database Migration (Additive & Idempotent)
-- =============================================================================
-- Purpose:
--   Adds isolated PostgreSQL tables for PGA NFC Studio:
--     1. public.nfc_reader_devices : Observed NFC reader hardware metadata
--     2. public.nfc_cards          : Registered NFC cards & visual metadata
--                                    linked to public.operations_employees
--     3. public.nfc_card_events    : Append-only audit & activity history
--
-- Safety:
--   - Does NOT create a second employee table (uses FK to operations_employees).
--   - Does NOT modify or delete any unrelated PGA tables or existing records.
--   - Never stores secret card authentication keys in plaintext.
--   - Grants least-privilege permissions to pga_app (nfc_card_events is
--     append-only: SELECT, INSERT only — no UPDATE or DELETE).
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261216_nfc_studio.sql
-- =============================================================================

begin;

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. NFC Reader Devices (Observed Hardware Inventory)
-- -----------------------------------------------------------------------------

create table if not exists public.nfc_reader_devices (
  id uuid primary key default gen_random_uuid(),
  device_fingerprint text not null unique,
  device_name text not null,
  vendor_id text null,
  product_id text null,
  protocol text not null check (
    protocol in ('simulator', 'webusb', 'webhid', 'keyboard_wedge', 'unknown')
  ),
  is_verified_compatible boolean not null default false,
  notes text null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists nfc_reader_devices_last_seen_idx
  on public.nfc_reader_devices (last_seen_at desc);

-- -----------------------------------------------------------------------------
-- 2. NFC Card Registry (Linked to Existing operations_employees)
-- -----------------------------------------------------------------------------

create table if not exists public.nfc_cards (
  id uuid primary key default gen_random_uuid(),
  card_uid text not null unique,
  employee_id text null
    references public.operations_employees(employee_id)
    on update cascade
    on delete restrict,
  display_name text not null,
  card_category text not null check (
    card_category in (
      'employee_attendance',
      'supervisor',
      'visitor',
      'maintenance',
      'test_card'
    )
  ),
  card_type text not null default 'unverified',
  memory_bytes integer null check (memory_bytes is null or memory_bytes > 0),
  memory_verified boolean not null default false,
  physical_write_synced boolean not null default false,
  status text not null default 'active' check (
    status in ('active', 'inactive', 'lost', 'damaged', 'revoked')
  ),
  description text null,
  registered_at timestamptz not null default now(),
  registered_by_role text not null,
  registered_by_label text not null,
  updated_at timestamptz not null default now(),
  updated_by_label text not null
);

-- Prevent assigning multiple active attendance cards to the same employee
create unique index if not exists nfc_cards_active_attendance_employee_uidx
  on public.nfc_cards (employee_id)
  where employee_id is not null
    and card_category = 'employee_attendance'
    and status = 'active';

create index if not exists nfc_cards_employee_idx
  on public.nfc_cards (employee_id)
  where employee_id is not null;

create index if not exists nfc_cards_status_registered_idx
  on public.nfc_cards (status, registered_at desc);

-- -----------------------------------------------------------------------------
-- 3. NFC Activity History (Append-Only Audit Trail)
-- -----------------------------------------------------------------------------

create table if not exists public.nfc_card_events (
  id uuid primary key default gen_random_uuid(),
  card_id uuid null
    references public.nfc_cards(id)
    on delete set null,
  card_uid text null,
  employee_id text null
    references public.operations_employees(employee_id)
    on update cascade
    on delete set null,
  reader_device_id uuid null
    references public.nfc_reader_devices(id)
    on delete set null,
  event_type text not null check (
    event_type in (
      'scan',
      'register',
      'associate_employee',
      'status_change',
      'design_update',
      'reader_connect',
      'reader_disconnect',
      'memory_read_sim',
      'memory_write_sim',
      'error'
    )
  ),
  source_mode text not null check (source_mode in ('simulation', 'hardware')),
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  actor_role text not null,
  actor_label text not null,
  created_at timestamptz not null default now()
);

create index if not exists nfc_card_events_created_idx
  on public.nfc_card_events (created_at desc);

create index if not exists nfc_card_events_card_idx
  on public.nfc_card_events (card_id, created_at desc)
  where card_id is not null;

create index if not exists nfc_card_events_uid_idx
  on public.nfc_card_events (card_uid, created_at desc)
  where card_uid is not null;

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege Grants for pga_app & service_role
-- -----------------------------------------------------------------------------

do $$
declare
  role_name text;
begin
  foreach role_name in array array['pga_app', 'service_role']
  loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format(
        'grant select, insert, update on public.nfc_reader_devices, public.nfc_cards to %I',
        role_name
      );
      -- Append-only event history: SELECT & INSERT only
      execute format(
        'grant select, insert on public.nfc_card_events to %I',
        role_name
      );
    end if;
  end loop;
end
$$;

commit;
