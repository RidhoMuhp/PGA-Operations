begin;

alter table public.operations_employees
  add column if not exists gender text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'operations_employees_gender_check'
  ) then
    alter table public.operations_employees
      add constraint operations_employees_gender_check
      check (gender is null or gender in ('Laki-laki', 'Perempuan'));
  end if;
end $$;

commit;
