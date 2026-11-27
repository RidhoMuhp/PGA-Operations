alter table public.operations_attendance_records
  add column if not exists attendance_role text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'operations_attendance_role_check'
      and conrelid = 'public.operations_attendance_records'::regclass
  ) then
    alter table public.operations_attendance_records
      add constraint operations_attendance_role_check
      check (
        attendance_role is null
        or (
          production_type_id is not null
          and production_type_id = 'maizena-rk'
          and attendance_role in ('machine_operator', 'technician', 'production_staff')
        )
      );
  end if;
end
$$;

drop index if exists public.operations_attendance_barcode_session_unique;

create unique index operations_attendance_barcode_session_unique
  on public.operations_attendance_records (
    employee_id,
    production_type_id,
    terminal_id,
    session_id,
    (coalesce(attendance_role, ''))
  )
  where method = 'barcode';
