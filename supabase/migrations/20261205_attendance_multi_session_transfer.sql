-- =============================================================================
-- PGA Operations — Multi-Session Production Transfer Attendance Index Migration
-- =============================================================================
-- Purpose:
--   Allows production staff to transfer back and forth to the same production
--   line within the same day (e.g. SG -> TP-1K -> SG) after checking out of
--   the previous session, while STILL blocking duplicate check-ins while an
--   active session (check_out_at IS NULL) is open.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261205_attendance_multi_session_transfer.sql
-- =============================================================================

begin;

drop index if exists public.operations_attendance_barcode_session_unique;

create unique index operations_attendance_barcode_session_unique
  on public.operations_attendance_records (
    employee_id,
    division_id,
    (coalesce(production_type_id, '')),
    terminal_id,
    session_id,
    (coalesce(attendance_role, ''))
  )
  where method = 'barcode' and check_out_at is null;

commit;
