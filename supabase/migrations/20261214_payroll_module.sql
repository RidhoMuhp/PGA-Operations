-- =============================================================================
-- PGA Operations — Modul Penggajian (Payroll Management) & Role HRD Migration
-- =============================================================================
-- Purpose:
--   1. Menambahkan role 'hrd' pada constraint tabel existing yang memvalidasi role
--      (operations_internal_messages & operations_auth_audit_logs).
--   2. Membuat 10 tabel modul Penggajian (prefix payroll_) terintegrasi langsung
--      dengan operations_employees, operations_attendance_terminals,
--      operations_attendance_records, dan operations_reports tanpa duplikasi data.
--   3. Menyisipkan data awal Master Tarif dan Aturan Pemetaan Aktivitas secara
--      idempoten (ON CONFLICT DO NOTHING).
--   4. Memberikan hak akses least-privilege ke role aplikasi pga_app
--      (payroll_rate_history & payroll_audit_logs bersifat append-only).
--
-- Safe & Additive:
--   TIDAK mengubah, menimpa, atau menghapus data karyawan, absensi, atau laporan
--   existing. Aman dijalankan berulang kali (idempoten).
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261214_payroll_module.sql
-- =============================================================================

begin;

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Extend existing role CHECK constraints to allow 'hrd'
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.operations_internal_messages') is not null then
    alter table public.operations_internal_messages
      drop constraint if exists operations_internal_messages_sender_role_check;
    alter table public.operations_internal_messages
      add constraint operations_internal_messages_sender_role_check
      check (
        sender_role in (
          'developer',
          'manager',
          'hrd',
          'admin_staff',
          'production_spv',
          'it'
        )
      );
  end if;

  if to_regclass('public.operations_auth_audit_logs') is not null then
    alter table public.operations_auth_audit_logs
      drop constraint if exists operations_auth_audit_logs_role_check;
    alter table public.operations_auth_audit_logs
      add constraint operations_auth_audit_logs_role_check
      check (
        role is null
        or role in (
          'developer',
          'manager',
          'hrd',
          'admin_staff',
          'production_spv',
          'it'
        )
      );
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Master Tarif Penggajian (Harian Biasa, Harian Mesin per Karyawan, Borongan)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_rate_configs (
  id uuid primary key default gen_random_uuid(),
  rate_category text not null check (
    rate_category in (
      'daily_standard',
      'daily_machine',
      'piecework_kanji',
      'piecework_cinnamon'
    )
  ),
  code text not null,
  label text not null,
  employee_id text null
    references public.operations_employees(employee_id),
  product_variant text null,
  unit text not null check (unit in ('hari', 'zak', 'dus')),
  rate_amount numeric(14, 2) not null check (rate_amount > 0),
  effective_from date not null,
  effective_to date null,
  is_active boolean not null default true,
  notes text null,
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_rate_configs_employee_scope_check check (
    (rate_category = 'daily_machine' and employee_id is not null and product_variant is null)
    or (rate_category = 'daily_standard' and employee_id is null and product_variant is null)
    or (rate_category in ('piecework_kanji', 'piecework_cinnamon') and employee_id is null and product_variant is not null)
  ),
  constraint payroll_rate_configs_effective_range_check check (
    effective_to is null or effective_to >= effective_from
  )
);

create unique index if not exists payroll_rate_configs_scope_effective_uidx
  on public.payroll_rate_configs (
    rate_category,
    coalesce(employee_id, ''),
    coalesce(product_variant, ''),
    effective_from
  );

create index if not exists payroll_rate_configs_lookup_idx
  on public.payroll_rate_configs (rate_category, is_active, effective_from desc);

create index if not exists payroll_rate_configs_employee_idx
  on public.payroll_rate_configs (employee_id, effective_from desc)
  where employee_id is not null;

-- Riwayat perubahan tarif (append-only)
create table if not exists public.payroll_rate_history (
  id uuid primary key default gen_random_uuid(),
  rate_config_id uuid not null
    references public.payroll_rate_configs(id),
  action text not null check (
    action in ('created', 'updated', 'activated', 'deactivated')
  ),
  old_rate_amount numeric(14, 2) null,
  new_rate_amount numeric(14, 2) not null,
  effective_from date not null,
  reason text not null,
  changed_by_role text not null,
  changed_by_label text not null,
  changed_at timestamptz not null default now()
);

create index if not exists payroll_rate_history_config_idx
  on public.payroll_rate_history (rate_config_id, changed_at desc);

-- -----------------------------------------------------------------------------
-- 3. Pemetaan Aktivitas Absensi Produksi -> Skema Penggajian (Dikelola HRD)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_activity_rules (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null unique,
  label text not null,
  division_id text null check (
    division_id is null
    or division_id in ('production', 'warehouse', 'operations', 'cleaning')
  ),
  terminal_id text null
    references public.operations_attendance_terminals(id),
  production_type_id text null,
  attendance_role text null check (
    attendance_role is null
    or attendance_role in ('machine_operator', 'technician', 'production_staff')
  ),
  payroll_scheme text not null check (
    payroll_scheme in (
      'daily_standard',
      'daily_machine',
      'piecework_kanji',
      'piecework_cinnamon',
      'excluded'
    )
  ),
  priority integer not null default 100,
  is_active boolean not null default true,
  notes text null,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create index if not exists payroll_activity_rules_active_priority_idx
  on public.payroll_activity_rules (is_active, priority asc);

-- -----------------------------------------------------------------------------
-- 4. Periode Penggajian & Workflow Persetujuan
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  period_code text not null unique,
  title text not null,
  start_date date not null,
  end_date date not null,
  status text not null default 'draft' check (
    status in (
      'draft',
      'calculated',
      'reviewed',
      'approved',
      'paid',
      'revision_requested'
    )
  ),
  is_locked boolean not null default false,
  last_calculated_at timestamptz null,
  last_calculated_by text null,
  reviewed_at timestamptz null,
  reviewed_by text null,
  approved_at timestamptz null,
  approved_by text null,
  paid_at timestamptz null,
  paid_by text null,
  notes text null,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_periods_date_range_check check (end_date >= start_date)
);

create index if not exists payroll_periods_dates_idx
  on public.payroll_periods (start_date desc, end_date desc);

create index if not exists payroll_periods_status_idx
  on public.payroll_periods (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Transaksi Perhitungan Harian (Snapshot Tarif & Anti-Duplikasi)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_daily_entries (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null
    references public.payroll_periods(id) on delete cascade,
  employee_id text not null
    references public.operations_employees(employee_id),
  work_date date not null,
  attendance_record_id uuid not null
    references public.operations_attendance_records(id),
  division_id text not null,
  terminal_id text null,
  production_type_id text null,
  attendance_role text null,
  activity_label text not null,
  payroll_scheme text not null check (
    payroll_scheme in ('daily_standard', 'daily_machine', 'unmapped')
  ),
  check_in_at timestamptz null,
  check_out_at timestamptz null,
  work_duration_minutes integer null,
  rate_config_id uuid null
    references public.payroll_rate_configs(id),
  rate_snapshot numeric(14, 2) null,
  quantity_days numeric(6, 4) not null default 0 check (quantity_days >= 0),
  gross_amount numeric(14, 2) not null default 0 check (gross_amount >= 0),
  validation_status text not null check (
    validation_status in (
      'valid',
      'pending_validation',
      'incomplete_attendance',
      'missing_rate',
      'multi_activity_review',
      'same_day_secondary_segment'
    )
  ),
  validation_note text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_daily_entries_period_attendance_unique
    unique (period_id, attendance_record_id)
);

create index if not exists payroll_daily_entries_period_employee_date_idx
  on public.payroll_daily_entries (period_id, employee_id, work_date);

create index if not exists payroll_daily_entries_attendance_idx
  on public.payroll_daily_entries (attendance_record_id);

-- -----------------------------------------------------------------------------
-- 6. Batch Nilai Produksi Borongan (Terpisah dari Alokasi Gaji Individual)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_piecework_batches (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null
    references public.payroll_periods(id) on delete cascade,
  work_date date not null,
  payroll_scheme text not null check (
    payroll_scheme in ('piecework_kanji', 'piecework_cinnamon')
  ),
  source_type text not null check (
    source_type in ('operations_report', 'manual_verified')
  ),
  source_report_id uuid null
    references public.operations_reports(id),
  product_variant text not null,
  product_label text not null,
  output_quantity numeric(14, 2) not null check (output_quantity >= 0),
  output_unit text not null check (output_unit in ('zak', 'dus')),
  rate_config_id uuid null
    references public.payroll_rate_configs(id),
  rate_snapshot numeric(14, 2) null,
  total_production_value numeric(14, 2) not null default 0 check (total_production_value >= 0),
  allocation_status text not null default 'pending_validation' check (
    allocation_status in (
      'pending_validation',
      'allocated',
      'blocked_missing_rate'
    )
  ),
  allocation_rule_code text null,
  validation_note text null,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists payroll_piecework_batches_report_variant_uidx
  on public.payroll_piecework_batches (period_id, source_report_id, product_variant)
  where source_report_id is not null;

create index if not exists payroll_piecework_batches_period_date_idx
  on public.payroll_piecework_batches (period_id, work_date, payroll_scheme);

-- Pekerja bertugas pada batch borongan (allocated_amount NULL sampai aturan alokasi disahkan)
create table if not exists public.payroll_piecework_participants (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null
    references public.payroll_piecework_batches(id) on delete cascade,
  employee_id text not null
    references public.operations_employees(employee_id),
  attendance_record_id uuid null
    references public.operations_attendance_records(id),
  work_role text null,
  work_duration_minutes integer null,
  weight_factor numeric(8, 4) null,
  allocated_amount numeric(18, 6) null,
  status text not null default 'pending_validation' check (
    status in ('pending_validation', 'allocated')
  ),
  created_at timestamptz not null default now(),
  constraint payroll_piecework_participants_batch_employee_unique
    unique (batch_id, employee_id)
);

create index if not exists payroll_piecework_participants_employee_idx
  on public.payroll_piecework_participants (employee_id, batch_id);

-- -----------------------------------------------------------------------------
-- 7. Rekap Penggajian per Karyawan per Periode
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_employee_summaries (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null
    references public.payroll_periods(id) on delete cascade,
  employee_id text not null
    references public.operations_employees(employee_id),
  daily_standard_days numeric(8, 2) not null default 0,
  daily_standard_amount numeric(14, 2) not null default 0,
  daily_machine_days numeric(8, 2) not null default 0,
  daily_machine_amount numeric(14, 2) not null default 0,
  piecework_batch_count integer not null default 0,
  piecework_allocated_amount numeric(18, 6) not null default 0,
  adjustment_amount numeric(14, 2) not null default 0,
  total_confirmed_pay numeric(14, 2) not null default 0,
  pending_validation_count integer not null default 0,
  status text not null default 'ready' check (
    status in ('ready', 'pending_validation')
  ),
  updated_at timestamptz not null default now(),
  constraint payroll_employee_summaries_period_employee_unique
    unique (period_id, employee_id)
);

create index if not exists payroll_employee_summaries_period_idx
  on public.payroll_employee_summaries (period_id, status);

-- -----------------------------------------------------------------------------
-- 8. Koreksi Beraudit (Pasca Approval / Pembayaran Tanpa Ubah Transaksi Asli)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_adjustments (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null
    references public.payroll_periods(id),
  employee_id text not null
    references public.operations_employees(employee_id),
  adjustment_type text not null check (
    adjustment_type in ('addition', 'deduction', 'piecework_settlement')
  ),
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null,
  status text not null default 'proposed' check (
    status in ('proposed', 'approved', 'rejected')
  ),
  created_by_role text not null,
  created_by_label text not null,
  approved_by_role text null,
  approved_by_label text null,
  created_at timestamptz not null default now(),
  approved_at timestamptz null
);

create index if not exists payroll_adjustments_period_employee_idx
  on public.payroll_adjustments (period_id, employee_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 9. Audit Log Penggajian (Append-Only)
-- -----------------------------------------------------------------------------

create table if not exists public.payroll_audit_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text not null,
  action text not null,
  actor_role text not null,
  actor_label text not null,
  before_snapshot jsonb null,
  after_snapshot jsonb null,
  reason text null,
  created_at timestamptz not null default now()
);

create index if not exists payroll_audit_logs_created_idx
  on public.payroll_audit_logs (created_at desc);

create index if not exists payroll_audit_logs_entity_idx
  on public.payroll_audit_logs (entity_type, entity_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 10. Data Awal Master Tarif & Pemetaan Aktivitas (Idempoten)
-- -----------------------------------------------------------------------------

insert into public.payroll_rate_configs (
  rate_category,
  code,
  label,
  employee_id,
  product_variant,
  unit,
  rate_amount,
  effective_from,
  is_active,
  notes,
  created_by,
  updated_by
) values
  (
    'daily_standard',
    'HARIAN-BIASA',
    'Tarif Harian Biasa (Standar)',
    null,
    null,
    'hari',
    131000.00,
    '2026-01-01',
    true,
    'Tarif awal standar untuk pekerjaan Harian Biasa (Cleaning & Sapu Mobil Kanji).',
    'Sistem (Seed Awal)',
    'Sistem (Seed Awal)'
  ),
  (
    'piecework_kanji',
    'KANJI-1KG',
    'Borongan Kanji 1 kg',
    null,
    'kanji_1kg',
    'zak',
    455.00,
    '2026-01-01',
    true,
    'Tarif borongan awal Kanji ukuran 1 kg per zak.',
    'Sistem (Seed Awal)',
    'Sistem (Seed Awal)'
  ),
  (
    'piecework_kanji',
    'KANJI-500GR',
    'Borongan Kanji 1/2 kg',
    null,
    'kanji_500gr',
    'zak',
    565.00,
    '2026-01-01',
    true,
    'Tarif borongan awal Kanji ukuran 1/2 kg (500 gr) per zak.',
    'Sistem (Seed Awal)',
    'Sistem (Seed Awal)'
  ),
  (
    'piecework_kanji',
    'KANJI-2KG',
    'Borongan Kanji 2 kg',
    null,
    'kanji_2kg',
    'zak',
    538.00,
    '2026-01-01',
    true,
    'Tarif borongan awal Kanji ukuran 2 kg per zak.',
    'Sistem (Seed Awal)',
    'Sistem (Seed Awal)'
  ),
  (
    'piecework_cinnamon',
    'KAYU-MANIS-DUS',
    'Borongan Kayu Manis',
    null,
    'cinnamon_dus',
    'dus',
    38400.00,
    '2026-01-01',
    true,
    'Tarif borongan awal Kayu Manis per dus.',
    'Sistem (Seed Awal)',
    'Sistem (Seed Awal)'
  )
on conflict do nothing;

-- Pemetaan aktivitas Absensi Produksi -> Skema Gaji:
-- - Absensi Awal (Apel Pagi): excluded (bukan aktivitas kerja terpisah)
-- - Cleaning & Sapu Mobil: daily_standard (Harian Biasa)
-- - Semua pekerjaan operasional lainnya + Operator Mesin + Teknisi: daily_machine (Harian Mesin per karyawan)
-- - Staf Produksi Lini Tapioka/Kanji: piecework_kanji (Borongan Kanji)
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
) values
  (
    'RULE-AWAL-EXCLUDED',
    'Absensi Awal (Apel Pagi)',
    'operations',
    'TERM-GENERAL-01',
    null,
    null,
    'excluded',
    10,
    true,
    'Apel pagi hanya penanda kehadiran awal, bukan unit aktivitas gaji terpisah.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-CLEANING-OPS',
    'Kebersihan (Absensi Produksi)',
    'operations',
    'TERM-CLEANING-OPS-01',
    null,
    null,
    'daily_standard',
    20,
    true,
    'Pekerjaan kebersihan masuk kategori Harian Biasa.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-CLEANING-DIV',
    'Divisi Kebersihan',
    'cleaning',
    null,
    null,
    null,
    'daily_standard',
    25,
    true,
    'Absensi divisi kebersihan masuk kategori Harian Biasa.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-SAPU-MOBIL',
    'Sapu Mobil (Kanji)',
    'operations',
    'TERM-TRUCK-SWEEP-01',
    null,
    null,
    'daily_standard',
    20,
    true,
    'Sapu mobil kanji dikecualikan dari Harian Mesin dan masuk Harian Biasa.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-HELPER-GUDANG',
    'Helper Gudang',
    'operations',
    'TERM-HELPER-GUDANG-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-GARDENER',
    'Tukang Kebun',
    'operations',
    'TERM-GARDENER-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-PLASTIC-PRESS',
    'Press Plastik',
    'operations',
    'TERM-PLASTIC-PRESS-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-SACK-FOLDING',
    'Lipat Karung',
    'operations',
    'TERM-SACK-FOLDING-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-PALLET-MATERIAL',
    'Pallet Bahan Baku',
    'operations',
    'TERM-PALLET-MATERIAL-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-HELPER-TECH',
    'Helper Teknisi',
    'operations',
    'TERM-HELPER-TECH-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-SIFTING',
    'Ayak',
    'operations',
    'TERM-SIFTING-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-OPS-FORKLIFT',
    'Forklift',
    'operations',
    'TERM-FORKLIFT-01',
    null,
    null,
    'daily_machine',
    30,
    true,
    'Pekerjaan operasional menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-WAREHOUSE-DIV',
    'Divisi Gudang',
    'warehouse',
    null,
    null,
    null,
    'daily_machine',
    35,
    true,
    'Aktivitas divisi gudang menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-PROD-OPERATOR',
    'Operator Mesin (Semua Lini Produksi)',
    'production',
    null,
    null,
    'machine_operator',
    'daily_machine',
    40,
    true,
    'Operator mesin di lini produksi menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-PROD-TECHNICIAN',
    'Teknisi (Semua Lini Produksi)',
    'production',
    null,
    null,
    'technician',
    'daily_machine',
    40,
    true,
    'Teknisi di lini produksi menggunakan tarif Harian Mesin per karyawan.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-TAPIOKA-1KG-STAFF',
    'Staf Produksi Tapioka 1 kg (Borongan Kanji)',
    'production',
    null,
    'tapioka-1kg',
    'production_staff',
    'piecework_kanji',
    50,
    true,
    'Staf produksi lini Tapioka 1 kg masuk kelompok Borongan Kanji.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-TAPIOKA-500GR-STAFF',
    'Staf Produksi Tapioka 500 gr (Borongan Kanji)',
    'production',
    null,
    'tapioka-500gr',
    'production_staff',
    'piecework_kanji',
    50,
    true,
    'Staf produksi lini Tapioka 500 gr masuk kelompok Borongan Kanji.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-TAPIOKA-200GR-STAFF',
    'Staf Produksi Tapioka 200 gr (Borongan Kanji)',
    'production',
    null,
    'tapioka-200gr',
    'production_staff',
    'piecework_kanji',
    50,
    true,
    'Staf produksi lini Tapioka 200 gr masuk kelompok Borongan Kanji.',
    'Sistem (Seed Awal)'
  ),
  (
    'RULE-TAPIOKA-2KG-STAFF',
    'Staf Produksi Tapioka 2 kg (Borongan Kanji)',
    'production',
    null,
    'tapioka-2kg',
    'production_staff',
    'piecework_kanji',
    50,
    true,
    'Staf produksi lini Tapioka 2 kg masuk kelompok Borongan Kanji.',
    'Sistem (Seed Awal)'
  )
on conflict (rule_code) do nothing;

-- -----------------------------------------------------------------------------
-- 11. Least-Privilege Grants untuk Role Aplikasi (pga_app & service_role)
-- -----------------------------------------------------------------------------

do $$
declare
  role_name text;
begin
  foreach role_name in array array['pga_app', 'service_role']
  loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      -- Operational payroll tables (SELECT, INSERT, UPDATE, DELETE where needed for recalculation of unlocked periods)
      execute format(
        'grant select, insert, update on public.payroll_rate_configs, public.payroll_activity_rules, public.payroll_periods, public.payroll_adjustments to %I',
        role_name
      );
      execute format(
        'grant select, insert, update, delete on public.payroll_daily_entries, public.payroll_piecework_batches, public.payroll_piecework_participants, public.payroll_employee_summaries to %I',
        role_name
      );
      -- Append-only audit tables: NO UPDATE, NO DELETE
      execute format(
        'grant select, insert on public.payroll_rate_history, public.payroll_audit_logs to %I',
        role_name
      );
    end if;
  end loop;
end
$$;

commit;
