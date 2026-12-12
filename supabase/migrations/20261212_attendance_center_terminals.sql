-- =============================================================================
-- PGA Operations — Absensi Center Work-Unit Terminals Migration (Idempotent)
-- =============================================================================
-- Purpose:
--   Ensures division_id = 'operations' (production_type_id IS NULL) is allowed
--   for barcode Check-In / Check-Out attendance and registers all Absensi Center
--   operational terminals:
--     - TERM-GENERAL-01       : Absensi Awal — Seluruh Pegawai (Apel Pagi) [AWAL]
--     - TERM-HELPER-GUDANG-01 : Helper Gudang [HLP-GDG]
--     - TERM-GARDENER-01      : Tukang Kebun [KBN]
--     - TERM-PLASTIC-PRESS-01 : Press Plastik [PRS]
--     - TERM-CLEANING-OPS-01    : Kebersihan [KBR]
--     - TERM-SACK-FOLDING-01    : Lipat Karung [LPT-KRG]
--     - TERM-PALLET-MATERIAL-01 : Pallet Bahan Baku [PLT-BB]
--     - TERM-HELPER-TECH-01     : Helper Teknisi [HLP-TEK]
--     - TERM-TRUCK-SWEEP-01     : Sapu Mobil [SPU-MBL]
--     - TERM-SIFTING-01         : Ayak [AYK]
--     - TERM-FORKLIFT-01        : Forklift [FKL]
--
-- Safe & Additive:
--   Does NOT modify or delete any existing attendance data, employees, or reports.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261212_attendance_center_terminals.sql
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
values
  ('TERM-GENERAL-01', 'operations', null, 'Absensi Awal — Seluruh Pegawai (Apel Pagi)'),
  ('TERM-HELPER-GUDANG-01', 'operations', null, 'Helper Gudang'),
  ('TERM-GARDENER-01', 'operations', null, 'Tukang Kebun'),
  ('TERM-PLASTIC-PRESS-01', 'operations', null, 'Press Plastik'),
  ('TERM-CLEANING-OPS-01', 'operations', null, 'Kebersihan'),
  ('TERM-SACK-FOLDING-01', 'operations', null, 'Lipat Karung'),
  ('TERM-PALLET-MATERIAL-01', 'operations', null, 'Pallet Bahan Baku'),
  ('TERM-HELPER-TECH-01', 'operations', null, 'Helper Teknisi'),
  ('TERM-TRUCK-SWEEP-01', 'operations', null, 'Sapu Mobil'),
  ('TERM-SIFTING-01', 'operations', null, 'Ayak'),
  ('TERM-FORKLIFT-01', 'operations', null, 'Forklift')
on conflict (id) do nothing;

commit;
