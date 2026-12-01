-- Additive, backward-compatible migration enabling attendance roles
-- (machine_operator, technician, production_staff) for Tapioka production terminals.
-- Existing Tapioka records with attendance_role IS NULL remain valid.

begin;

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_role_check;

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_attendance_role_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_role_check
  check (
    attendance_role is null
    or (
      production_type_id is not null
      and production_type_id in (
        'maizena-rk',
        'sagu',
        'tapioka-1kg',
        'tapioka-200gr',
        'tapioka-500gr',
        'tapioka-2kg'
      )
      and attendance_role in ('machine_operator', 'technician', 'production_staff')
    )
  );

commit;
