alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_role_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_role_check
  check (
    attendance_role is null
    or (
      production_type_id is not null
      and production_type_id in ('maizena-rk', 'sagu')
      and attendance_role in ('machine_operator', 'technician', 'production_staff')
    )
  );
