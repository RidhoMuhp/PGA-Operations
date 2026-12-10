-- =============================================================================
-- PGA Operations — General Morning Attendance Terminal (Absensi Awal)
-- =============================================================================
-- Purpose:
--   Adds the dedicated morning attendance terminal `TERM-GENERAL-01`
--   (division_id = 'operations', production_type_id = NULL) so SPV can record
--   initial attendance for ALL employees before 08:00 WIB prior to assigning
--   them into individual production lines (Sagu, Tapioka, Maizena RK, etc.).
--
-- Safe & Additive:
--   - Does NOT drop or modify any existing attendance data or employees.
--   - Only relaxes CHECK constraints to permit `division_id = 'operations'`
--     for barcode Check-In / Check-Out attendance and inserts `TERM-GENERAL-01`.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261210_general_morning_attendance.sql
-- =============================================================================

begin;

alter table public.operations_attendance_terminals
  drop constraint if exists operations_attendance_terminals_division_type_check;

alter table public.operations_attendance_terminals
  add constraint operations_attendance_terminals_division_type_check
  check (
    (
      division_id = 'production'
      and production_type_id is not null
      and production_type_id in (
        'sagu',
        'tapioka-1kg',
        'tapioka-200gr',
        'tapioka-500gr',
        'tapioka-2kg',
        'maizena',
        'maizena-rk'
      )
    )
    or (
      division_id in ('warehouse', 'cleaning', 'operations')
      and production_type_id is null
    )
  );

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_barcode_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_records_barcode_check
  check (
    method <> 'barcode'
    or (
      terminal_id is not null
      and session_id is not null
      and (
        (division_id = 'production' and production_type_id is not null)
        or (
          division_id in ('warehouse', 'cleaning', 'operations')
          and production_type_id is null
        )
      )
    )
  );

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_attendance_status_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_records_attendance_status_check
  check (
    attendance_status is null
    or (
      attendance_status in ('present', 'permission', 'sick', 'absent')
      and division_id in ('warehouse', 'cleaning', 'operations')
    )
    or (
      attendance_status = 'present'
      and division_id = 'production'
    )
  );

insert into public.operations_attendance_terminals (
  id,
  division_id,
  production_type_id,
  location
)
values (
  'TERM-GENERAL-01',
  'operations',
  null,
  'Absensi Awal — Seluruh Pegawai (Apel Pagi)'
)
on conflict (id) do nothing;

commit;
