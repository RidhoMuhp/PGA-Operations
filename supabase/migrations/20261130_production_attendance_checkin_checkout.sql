-- Additive, backward-compatible migration for Production Check-In / Check-Out attendance.
-- Existing attendance records remain valid (check_in_at falls back to scanned_at; check_out_at is NULL).

begin;

alter table public.operations_attendance_records
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz,
  add column if not exists work_duration_minutes integer;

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
    or (
      attendance_status = 'present'
      and division_id = 'production'
    )
  );

alter table public.operations_attendance_records
  drop constraint if exists operations_attendance_records_checkout_check;

alter table public.operations_attendance_records
  add constraint operations_attendance_records_checkout_check
  check (
    (check_out_at is null and work_duration_minutes is null)
    or (
      check_out_at is not null
      and check_out_at >= coalesce(check_in_at, scanned_at)
      and work_duration_minutes is not null
      and work_duration_minutes >= 0
    )
  );

commit;
