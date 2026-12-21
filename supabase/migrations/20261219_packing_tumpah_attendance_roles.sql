-- =============================================================================
-- PGA Operations — Production Roles (Packing, Tumpah, Pallet Hasil, Pallet Bahan Baku)
-- & Confirmed Payroll Activity Scheme Mapping
-- Aman, non-destruktif, idempoten (aman dijalankan ulang)
-- =============================================================================

begin;

-- 1. Perbarui CHECK constraint attendance_role pada operations_attendance_records
alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_role_check;

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_attendance_role_check;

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
        'tapioka-2kg'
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

-- 2. Perbarui CHECK constraint & aturan pemetaan pada payroll_activity_rules
do $$
declare
  c_name text;
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'payroll_activity_rules'
  ) then
    for c_name in
      select conname
      from pg_constraint
      where conrelid = 'public.payroll_activity_rules'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%attendance_role%'
    loop
      execute format(
        'alter table public.payroll_activity_rules drop constraint if exists %I',
        c_name
      );
    end loop;

    alter table public.payroll_activity_rules
      add constraint payroll_activity_rules_attendance_role_check
      check (
        attendance_role is null
        or attendance_role in (
          'machine_operator',
          'technician',
          'packing',
          'tumpah',
          'pallet_output',
          'pallet_material',
          'production_staff'
        )
      );

    -- 3. Sinkronkan seluruh aturan skema gaji sesuai ketetapan HRD:
    --    - Harian Mesin (daily_machine): Operator Mesin, Forklift, Teknisi, Helper Teknisi
    --    - Borongan Kanji (piecework_kanji): Packing, Tumpah, Pallet Hasil, Staf Produksi (legacy) di lini Tapioka
    --    - Harian Biasa (daily_standard): Kebersihan, Sapu Mobil, Helper Gudang, Tukang Kebun,
    --      Press Plastik, Lipat Karung, Pallet Bahan Baku (operasional & produksi), Ayak, Gudang,
    --      serta Packing/Tumpah/Pallet Hasil/Staf di lini Sagu & Maizena RK.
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
      -- Harian Biasa (Operasional & Divisi Gudang)
      (
        'RULE-OPS-HELPER-GUDANG',
        'Helper Gudang',
        'operations',
        'TERM-HELPER-GUDANG-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Helper Gudang menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-OPS-GARDENER',
        'Tukang Kebun',
        'operations',
        'TERM-GARDENER-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Tukang Kebun menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-OPS-PLASTIC-PRESS',
        'Press Plastik',
        'operations',
        'TERM-PLASTIC-PRESS-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Press Plastik menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-OPS-SACK-FOLDING',
        'Lipat Karung',
        'operations',
        'TERM-SACK-FOLDING-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Lipat Karung menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-OPS-PALLET-MATERIAL',
        'Pallet Bahan Baku (Terminal Lama)',
        'operations',
        'TERM-PALLET-MATERIAL-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Pallet Bahan Baku menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-OPS-SIFTING',
        'Ayak',
        'operations',
        'TERM-SIFTING-01',
        null,
        null,
        'daily_standard',
        30,
        true,
        'Ayak menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-WAREHOUSE-DIV',
        'Divisi Gudang',
        'warehouse',
        null,
        null,
        null,
        'daily_standard',
        35,
        true,
        'Aktivitas divisi gudang menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      -- Harian Mesin (Tarif per Karyawan di Master Tarif)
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
        'Forklift menggunakan tarif Harian Mesin per karyawan.',
        'Sistem (Aturan HRD 2026-12-19)'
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
        'Helper Teknisi menggunakan tarif Harian Mesin per karyawan.',
        'Sistem (Aturan HRD 2026-12-19)'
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
        'Operator Mesin di lini produksi menggunakan tarif Harian Mesin per karyawan.',
        'Sistem (Aturan HRD 2026-12-19)'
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
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      -- Pallet Bahan Baku pada semua lini produksi -> Harian Biasa
      (
        'RULE-PROD-PALLET-MATERIAL',
        'Pallet Bahan Baku (Semua Lini Produksi)',
        'production',
        null,
        null,
        'pallet_material',
        'daily_standard',
        40,
        true,
        'Pallet Bahan Baku di lini produksi menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      -- Borongan Kanji (Tapioka 1 kg, 500 gr, 200 gr, 2 kg): Packing, Tumpah, Pallet Hasil
      (
        'RULE-TAPIOKA-1KG-PACKING',
        'Packing Tapioka 1 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-1kg',
        'packing',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Packing lini Tapioka 1 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-1KG-TUMPAH',
        'Tumpah Tapioka 1 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-1kg',
        'tumpah',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Tumpah lini Tapioka 1 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-1KG-PALLET-OUTPUT',
        'Pallet Hasil Tapioka 1 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-1kg',
        'pallet_output',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Tapioka 1 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-500GR-PACKING',
        'Packing Tapioka 500 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-500gr',
        'packing',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Packing lini Tapioka 500 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-500GR-TUMPAH',
        'Tumpah Tapioka 500 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-500gr',
        'tumpah',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Tumpah lini Tapioka 500 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-500GR-PALLET-OUTPUT',
        'Pallet Hasil Tapioka 500 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-500gr',
        'pallet_output',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Tapioka 500 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-200GR-PACKING',
        'Packing Tapioka 200 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-200gr',
        'packing',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Packing lini Tapioka 200 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-200GR-TUMPAH',
        'Tumpah Tapioka 200 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-200gr',
        'tumpah',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Tumpah lini Tapioka 200 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-200GR-PALLET-OUTPUT',
        'Pallet Hasil Tapioka 200 gr (Borongan Kanji)',
        'production',
        null,
        'tapioka-200gr',
        'pallet_output',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Tapioka 200 gr dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-2KG-PACKING',
        'Packing Tapioka 2 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-2kg',
        'packing',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Packing lini Tapioka 2 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-2KG-TUMPAH',
        'Tumpah Tapioka 2 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-2kg',
        'tumpah',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Tumpah lini Tapioka 2 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-TAPIOKA-2KG-PALLET-OUTPUT',
        'Pallet Hasil Tapioka 2 kg (Borongan Kanji)',
        'production',
        null,
        'tapioka-2kg',
        'pallet_output',
        'piecework_kanji',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Tapioka 2 kg dihitung Borongan Kanji.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      -- Sagu & Maizena RK (Packing, Tumpah, Pallet Hasil, Staf legacy) -> Harian Biasa
      (
        'RULE-SAGU-PACKING',
        'Packing Sagu (Harian Biasa)',
        'production',
        null,
        'sagu',
        'packing',
        'daily_standard',
        50,
        true,
        'Pekerjaan Packing lini Sagu menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-SAGU-TUMPAH',
        'Tumpah Sagu (Harian Biasa)',
        'production',
        null,
        'sagu',
        'tumpah',
        'daily_standard',
        50,
        true,
        'Pekerjaan Tumpah lini Sagu menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-SAGU-PALLET-OUTPUT',
        'Pallet Hasil Sagu (Harian Biasa)',
        'production',
        null,
        'sagu',
        'pallet_output',
        'daily_standard',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Sagu menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-SAGU-STAFF-LEGACY',
        'Staf Produksi Sagu (Harian Biasa)',
        'production',
        null,
        'sagu',
        'production_staff',
        'daily_standard',
        55,
        true,
        'Histori Staf Produksi lini Sagu menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-MAIZENA-RK-PACKING',
        'Packing Maizena RK (Harian Biasa)',
        'production',
        null,
        'maizena-rk',
        'packing',
        'daily_standard',
        50,
        true,
        'Pekerjaan Packing lini Maizena RK menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-MAIZENA-RK-TUMPAH',
        'Tumpah Maizena RK (Harian Biasa)',
        'production',
        null,
        'maizena-rk',
        'tumpah',
        'daily_standard',
        50,
        true,
        'Pekerjaan Tumpah lini Maizena RK menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-MAIZENA-RK-PALLET-OUTPUT',
        'Pallet Hasil Maizena RK (Harian Biasa)',
        'production',
        null,
        'maizena-rk',
        'pallet_output',
        'daily_standard',
        50,
        true,
        'Pekerjaan Pallet Hasil lini Maizena RK menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      ),
      (
        'RULE-MAIZENA-RK-STAFF-LEGACY',
        'Staf Produksi Maizena RK (Harian Biasa)',
        'production',
        null,
        'maizena-rk',
        'production_staff',
        'daily_standard',
        55,
        true,
        'Histori Staf Produksi lini Maizena RK menggunakan tarif Harian Biasa.',
        'Sistem (Aturan HRD 2026-12-19)'
      )
    on conflict (rule_code) do update
      set label = excluded.label,
          division_id = excluded.division_id,
          terminal_id = excluded.terminal_id,
          production_type_id = excluded.production_type_id,
          attendance_role = excluded.attendance_role,
          payroll_scheme = excluded.payroll_scheme,
          priority = excluded.priority,
          is_active = excluded.is_active,
          notes = excluded.notes,
          updated_by = excluded.updated_by,
          updated_at = now();
  end if;
end
$$;

commit;
