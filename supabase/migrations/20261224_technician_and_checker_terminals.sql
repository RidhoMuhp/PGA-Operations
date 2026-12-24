-- =============================================================================
-- PGA Operations — Line-Free Teknisi & Checker (Rp136.000/hari) Migration
-- =============================================================================
-- Purpose:
--   1. Menambahkan terminal operasional tanpa lini:
--      - TERM-TECHNICIAN-01 : Teknisi (bebas di semua lini produksi)
--      - TERM-CHECKER-01    : Checker (pekerjaan baru)
--   2. Memperluas constraint payroll_rate_configs agar daily_standard mendukung
--      varian pekerjaan opsional (mis. product_variant = 'checker' -> Rp136.000/hari)
--      tanpa mengubah tarif Harian Biasa standar (Rp131.000/hari, product_variant IS NULL).
--   3. Menyisipkan Master Tarif awal 'HARIAN-CHECKER' (Rp136.000/hari) dan
--      mapping payroll_activity_rules untuk TERM-TECHNICIAN-01 (daily_machine)
--      serta TERM-CHECKER-01 (daily_standard).
--
-- Safe & Idempotent: aman dijalankan berulang kali tanpa menghapus/mengubah data existing.
--
-- Run manually as database owner / postgres:
--   psql -U postgres -d <nama_database> -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261224_technician_and_checker_terminals.sql
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Register line-free Teknisi & Checker operational terminals
-- -----------------------------------------------------------------------------

insert into public.operations_attendance_terminals (
  id, division_id, production_type_id, location, is_active
)
values
  ('TERM-TECHNICIAN-01', 'operations', null, 'Teknisi', true),
  ('TERM-CHECKER-01', 'operations', null, 'Checker', true)
on conflict (id) do update
  set division_id = excluded.division_id,
      production_type_id = excluded.production_type_id,
      location = excluded.location,
      is_active = true;

-- -----------------------------------------------------------------------------
-- 2. Allow optional product_variant on daily_standard rates & seed Checker Rp136.000
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.payroll_rate_configs') is not null then
    alter table public.payroll_rate_configs
      drop constraint if exists payroll_rate_configs_employee_scope_check;

    alter table public.payroll_rate_configs
      add constraint payroll_rate_configs_employee_scope_check
      check (
        (rate_category = 'daily_machine' and employee_id is not null and product_variant is null)
        or (rate_category = 'daily_standard' and employee_id is null)
        or (rate_category in ('piecework_kanji', 'piecework_cinnamon') and employee_id is null and product_variant is not null)
      );

    -- Seed default Checker rate Rp136.000/hari (idempotent)
    insert into public.payroll_rate_configs (
      rate_category,
      code,
      label,
      employee_id,
      product_variant,
      unit,
      rate_amount,
      effective_from,
      effective_to,
      is_active,
      notes,
      created_by,
      updated_by
    )
    select
      'daily_standard',
      'HARIAN-CHECKER',
      'Tarif Harian — Checker',
      null,
      'checker',
      'hari',
      136000.00,
      date '2026-01-01',
      null,
      true,
      'Tarif harian standar khusus posisi Checker (Rp136.000/hari).',
      'System Migration',
      'System Migration'
    where not exists (
      select 1
      from public.payroll_rate_configs
      where rate_category = 'daily_standard'
        and employee_id is null
        and product_variant = 'checker'
    );
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Seed payroll_activity_rules for TERM-TECHNICIAN-01 & TERM-CHECKER-01
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.payroll_activity_rules') is not null then
    -- Teknisi (tanpa lini) -> Harian Mesin (tarif per karyawan)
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
      'RULE-OPS-TECHNICIAN',
      'Teknisi (Lintas Lini / Tanpa Lini)',
      null,
      'TERM-TECHNICIAN-01',
      null,
      null,
      'daily_machine',
      26,
      true,
      'Teknisi bebas tanpa lini masuk skema Harian Mesin (tarif per karyawan).',
      'System Migration'
    where not exists (
      select 1
      from public.payroll_activity_rules
      where rule_code = 'RULE-OPS-TECHNICIAN'
         or terminal_id = 'TERM-TECHNICIAN-01'
    );

    -- Checker -> Harian Biasa (varian Checker Rp136.000/hari)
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
      'RULE-OPS-CHECKER',
      'Checker (Harian Rp136.000)',
      null,
      'TERM-CHECKER-01',
      null,
      null,
      'daily_standard',
      34,
      true,
      'Checker menggunakan tarif harian khusus Checker (Rp136.000/hari).',
      'System Migration'
    where not exists (
      select 1
      from public.payroll_activity_rules
      where rule_code = 'RULE-OPS-CHECKER'
         or terminal_id = 'TERM-CHECKER-01'
    );
  end if;
end
$$;

commit;
