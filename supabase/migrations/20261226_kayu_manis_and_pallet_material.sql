-- =============================================================================
-- PGA Operations — Produksi Kayu Manis & Pallet Bahan Baku (Tanpa Lini) Migration
-- =============================================================================
-- Purpose:
--   1. Memperluas CHECK constraint production_type_id untuk mendukung lini baru
--      'kayu-manis' pada:
--      - public.operations_attendance_terminals
--      - public.operations_attendance_records
--      - public.operations_reports
--   2. Memperluas CHECK constraint operations_attendance_role_check agar lini
--      'kayu-manis' mendukung role pekerjaan produksi (packing, tumpah,
--      pallet_output, machine_operator, dll).
--   3. Mendaftarkan terminal 'TERM-KAYU-MANIS-01' (Area Produksi Kayu Manis)
--      dan memastikan 'TERM-PALLET-MATERIAL-01' (Pallet Bahan Baku, tanpa lini)
--      aktif di public.operations_attendance_terminals.
--   4. Menambahkan aturan pemetaan payroll_activity_rules (idempoten):
--      - TERM-PALLET-MATERIAL-01 -> daily_standard (Harian Biasa Rp131.000/hari)
--      - Produksi Kayu Manis (packing / tumpah / pallet_output / production_staff)
--        -> piecework_cinnamon (Borongan Kayu Manis)
--
-- Safe & Idempotent: aman dijalankan berulang kali tanpa menghapus/mengubah data existing.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d <nama_database> -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261226_kayu_manis_and_pallet_material.sql
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Extend production_type_id CHECK constraints to include 'kayu-manis'
-- -----------------------------------------------------------------------------

do $$
declare
  c_name text;
begin
  -- operations_attendance_terminals
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.operations_attendance_terminals'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%production_type_id%'
  loop
    execute format(
      'alter table public.operations_attendance_terminals drop constraint if exists %I',
      c_name
    );
  end loop;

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
          'maizena-rk',
          'kayu-manis'
        )
      )
      or (
        division_id in ('warehouse', 'cleaning', 'operations')
        and production_type_id is null
      )
    );

  -- operations_attendance_records: production_type_id & attendance_role constraints
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.operations_attendance_records'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%maizena-rk%'
        or conname in (
          'operations_attendance_records_production_type_id_check',
          'operations_attendance_role_check',
          'operations_attendance_records_attendance_role_check'
        )
      )
  loop
    execute format(
      'alter table public.operations_attendance_records drop constraint if exists %I',
      c_name
    );
  end loop;

  alter table public.operations_attendance_records
    add constraint operations_attendance_records_production_type_id_check
    check (
      production_type_id is null
      or production_type_id in (
        'sagu',
        'tapioka-1kg',
        'tapioka-200gr',
        'tapioka-500gr',
        'tapioka-2kg',
        'maizena',
        'maizena-rk',
        'kayu-manis'
      )
    );

  alter table public.operations_attendance_records
    add constraint operations_attendance_role_check
    check (
      attendance_role is null
      or (
        production_type_id in (
          'maizena-rk',
          'sagu',
          'tapioka-1kg',
          'tapioka-200gr',
          'tapioka-500gr',
          'tapioka-2kg',
          'kayu-manis'
        )
        and attendance_role in (
          'machine_operator',
          'technician',
          'packing',
          'tumpah',
          'pallet_output',
          'pallet_material',
          'production_staff'
        )
      )
    );

  -- operations_reports: production_type_id constraint
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.operations_reports'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%production_type_id%'
  loop
    execute format(
      'alter table public.operations_reports drop constraint if exists %I',
      c_name
    );
  end loop;

  alter table public.operations_reports
    add constraint operations_reports_production_type_id_check
    check (
      production_type_id is null
      or production_type_id in (
        'sagu',
        'tapioka-1kg',
        'tapioka-200gr',
        'tapioka-500gr',
        'tapioka-2kg',
        'maizena',
        'maizena-rk',
        'kayu-manis'
      )
    );
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Register TERM-KAYU-MANIS-01 & ensure TERM-PALLET-MATERIAL-01 is active
-- -----------------------------------------------------------------------------

insert into public.operations_attendance_terminals (
  id, division_id, production_type_id, location, is_active
)
values
  ('TERM-KAYU-MANIS-01', 'production', 'kayu-manis', 'Area Produksi Kayu Manis', true),
  ('TERM-PALLET-MATERIAL-01', 'operations', null, 'Pallet Bahan Baku', true)
on conflict (id) do update
  set division_id = excluded.division_id,
      production_type_id = excluded.production_type_id,
      location = excluded.location,
      is_active = true;

-- -----------------------------------------------------------------------------
-- 3. Seed payroll_activity_rules for Pallet Bahan Baku & Produksi Kayu Manis
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.payroll_activity_rules') is not null then
    -- Pallet Bahan Baku (tanpa lini) -> Harian Biasa
    insert into public.payroll_activity_rules (
      rule_code,
      label,
      division_id,
      terminal_id,
      production_type_id,
      attendance_role,
      payroll_scheme,
      priority,
      is_active,
      notes,
      updated_by
    )
    select
      'RULE-OPS-PALLET-MATERIAL',
      'Pallet Bahan Baku (Umum / Tanpa Lini)',
      null,
      'TERM-PALLET-MATERIAL-01',
      null,
      null,
      'daily_standard',
      32,
      true,
      'Pallet Bahan Baku umum tanpa lini masuk skema Harian Biasa.',
      'System Migration'
    where not exists (
      select 1
      from public.payroll_activity_rules
      where rule_code = 'RULE-OPS-PALLET-MATERIAL'
         or terminal_id = 'TERM-PALLET-MATERIAL-01'
    );

    -- Produksi Kayu Manis: Packing, Tumpah, Pallet Hasil, Staf Produksi -> Borongan Kayu Manis
    insert into public.payroll_activity_rules (
      rule_code,
      label,
      division_id,
      terminal_id,
      production_type_id,
      attendance_role,
      payroll_scheme,
      priority,
      is_active,
      notes,
      updated_by
    )
    values
      (
        'RULE-KAYU-MANIS-PACKING',
        'Packing — Produksi Kayu Manis',
        'production',
        null,
        'kayu-manis',
        'packing',
        'piecework_cinnamon',
        48,
        true,
        'Pekerjaan Packing pada lini Produksi Kayu Manis masuk Borongan Kayu Manis.',
        'System Migration'
      ),
      (
        'RULE-KAYU-MANIS-TUMPAH',
        'Tumpah — Produksi Kayu Manis',
        'production',
        null,
        'kayu-manis',
        'tumpah',
        'piecework_cinnamon',
        48,
        true,
        'Pekerjaan Tumpah pada lini Produksi Kayu Manis masuk Borongan Kayu Manis.',
        'System Migration'
      ),
      (
        'RULE-KAYU-MANIS-PALLET-OUTPUT',
        'Pallet Hasil — Produksi Kayu Manis',
        'production',
        null,
        'kayu-manis',
        'pallet_output',
        'piecework_cinnamon',
        48,
        true,
        'Pekerjaan Pallet Hasil pada lini Produksi Kayu Manis masuk Borongan Kayu Manis.',
        'System Migration'
      ),
      (
        'RULE-KAYU-MANIS-STAFF',
        'Staf Produksi — Produksi Kayu Manis',
        'production',
        null,
        'kayu-manis',
        'production_staff',
        'piecework_cinnamon',
        49,
        true,
        'Staf Produksi (legacy) pada lini Produksi Kayu Manis masuk Borongan Kayu Manis.',
        'System Migration'
      )
    on conflict (rule_code) do nothing;
  end if;
end
$$;

commit;
