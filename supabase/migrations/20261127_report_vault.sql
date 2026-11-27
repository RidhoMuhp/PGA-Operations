begin;

create table if not exists public.operations_deleted_reports (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('operations', 'legacy_waste')),
  original_report_id text not null,
  report_type text not null,
  report_name text not null,
  report_number text not null,
  report_date date not null,
  submitted_by text not null,
  status text not null,
  deleted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  unique (source, original_report_id)
);

create index if not exists operations_deleted_reports_expiry_idx
  on public.operations_deleted_reports (expires_at);
create index if not exists operations_deleted_reports_type_idx
  on public.operations_deleted_reports (report_type, deleted_at desc);

revoke all on public.operations_deleted_reports from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.operations_deleted_reports from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.operations_deleted_reports from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.operations_deleted_reports to service_role';
  end if;
  if exists (select 1 from pg_roles where rolname = 'pga_app') then
    execute 'grant select, insert, update, delete on public.operations_deleted_reports to pga_app';
  end if;
end
$$;

commit;
