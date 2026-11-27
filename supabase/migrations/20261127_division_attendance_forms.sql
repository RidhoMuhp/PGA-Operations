begin;

alter table public.operations_attendance_terminals
  add column if not exists division_id text not null default 'production';

alter table public.operations_attendance_terminals
  alter column production_type_id drop not null;

alter table public.operations_attendance_terminals
  drop constraint if exists operations_attendance_terminals_production_type_id_check;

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
      division_id in ('warehouse', 'cleaning')
      and production_type_id is null
    )
  );

alter table public.operations_attendance_records
  add column if not exists attendance_status text;

alter table public.operations_attendance_records
  add column if not exists notes text;

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_attendance_status_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_records_attendance_status_check
  check (
    attendance_status is null
    or (
      attendance_status in ('present', 'permission', 'sick', 'absent')
      and division_id in ('warehouse', 'cleaning')
    )
  );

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
  where method = 'barcode';

create unique index if not exists operations_attendance_department_daily_unique
  on public.operations_attendance_records (
    employee_id,
    division_id,
    work_date
  )
  where division_id in ('warehouse', 'cleaning')
    and attendance_status is not null;

insert into public.operations_attendance_terminals (
  id,
  division_id,
  production_type_id,
  location
)
values
  ('TERM-WAREHOUSE-01', 'warehouse', null, 'Area Gudang'),
  ('TERM-CLEANING-01', 'cleaning', null, 'Area Kebersihan')
on conflict (id) do nothing;

commit;
