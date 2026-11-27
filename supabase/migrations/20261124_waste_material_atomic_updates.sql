begin;

alter table public.reports
  add column if not exists updated_at timestamptz not null default now();

alter table public.waste_material_items
  alter column weight_kg drop not null;

alter table public.waste_material_items
  add column if not exists created_at timestamptz not null default now();

alter table public.reports enable row level security;
alter table public.waste_material_items enable row level security;

revoke all on public.reports, public.waste_material_items
  from public, anon, authenticated;
grant select, insert, update, delete on public.reports, public.waste_material_items
  to service_role;
grant usage, select on sequence public.report_number_seq to service_role;

create or replace function public.create_waste_material_report(
  p_report_date date,
  p_submitted_by text,
  p_department text,
  p_status text,
  p_notes text,
  p_materials jsonb
)
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  new_report_id bigint;
begin
  if p_report_date is null
    or p_department is null
    or p_department not in ('Produksi', 'Gudang', 'Operasional')
    or p_status is null
    or p_status not in ('draft', 'submitted')
    or p_submitted_by is null
    or length(trim(p_submitted_by)) = 0
    or jsonb_typeof(p_materials) is distinct from 'array'
  then
    raise exception 'Data laporan barang bekas tidak valid.';
  end if;

  if jsonb_array_length(p_materials) not between 1 and 5 then
    raise exception 'Jumlah detail barang bekas tidak valid.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_materials) as item(
      item_name text,
      quantity numeric,
      quantity_unit text
    )
    where item.item_name is null
      or item.item_name not in (
        'Karung bekas 25 kg',
        'Karung bekas 50 kg',
        'Kardus bekas',
        'Plastik daun bekas',
        'Plastik PE bekas'
      )
      or item.quantity is null
      or item.quantity <= 0
      or item.quantity > 9999999999.99
      or item.quantity <> round(item.quantity, 2)
      or item.quantity_unit is null
      or item.quantity_unit not in ('kg', 'bal')
  ) or (
    select count(*) <> count(distinct item.item_name)
    from jsonb_to_recordset(p_materials) as item(
      item_name text,
      quantity numeric,
      quantity_unit text
    )
  ) then
    raise exception 'Detail barang bekas tidak valid.';
  end if;

  insert into public.reports (
    report_number,
    report_type,
    report_name,
    department,
    report_date,
    submitted_by,
    status,
    notes
  )
  values (
    '',
    'laporan-plastik-kardus-bekas',
    'Laporan Harian Plastik/Kardus Bekas',
    p_department,
    p_report_date,
    trim(p_submitted_by),
    p_status,
    nullif(trim(p_notes), '')
  )
  returning id into new_report_id;

  insert into public.waste_material_items (
    report_id,
    item_name,
    quantity,
    quantity_unit
  )
  select
    new_report_id,
    item.item_name,
    item.quantity,
    item.quantity_unit
  from jsonb_to_recordset(p_materials) as item(
    item_name text,
    quantity numeric,
    quantity_unit text
  );

  return new_report_id;
end;
$$;

create or replace function public.update_waste_material_report(
  p_report_id bigint,
  p_report_date date,
  p_department text,
  p_status text,
  p_notes text,
  p_materials jsonb
)
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  current_status text;
begin
  if p_report_date is null
    or p_department is null
    or p_department not in ('Produksi', 'Gudang', 'Operasional')
    or p_status is null
    or p_status not in ('draft', 'submitted')
    or jsonb_typeof(p_materials) is distinct from 'array'
  then
    raise exception 'Data laporan barang bekas tidak valid.';
  end if;

  if jsonb_array_length(p_materials) not between 1 and 5 then
    raise exception 'Jumlah detail barang bekas tidak valid.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_materials) as item(
      item_name text,
      quantity numeric,
      quantity_unit text
    )
    where item.item_name is null
      or item.item_name not in (
        'Karung bekas 25 kg',
        'Karung bekas 50 kg',
        'Kardus bekas',
        'Plastik daun bekas',
        'Plastik PE bekas'
      )
      or item.quantity is null
      or item.quantity <= 0
      or item.quantity > 9999999999.99
      or item.quantity <> round(item.quantity, 2)
      or item.quantity_unit is null
      or item.quantity_unit not in ('kg', 'bal')
  ) or (
    select count(*) <> count(distinct item.item_name)
    from jsonb_to_recordset(p_materials) as item(
      item_name text,
      quantity numeric,
      quantity_unit text
    )
  ) then
    raise exception 'Detail barang bekas tidak valid.';
  end if;

  select report.status into current_status
  from public.reports as report
  where report.id = p_report_id
    and report.report_type = 'laporan-plastik-kardus-bekas'
  for update;

  if not found then
    raise exception 'Laporan barang bekas tidak ditemukan.';
  end if;
  if current_status not in ('draft', 'revision_requested') then
    raise exception 'Status laporan tidak mengizinkan pengeditan.';
  end if;

  update public.reports
  set report_date = p_report_date,
      department = p_department,
      status = p_status,
      notes = nullif(trim(p_notes), ''),
      updated_at = now()
  where id = p_report_id;

  delete from public.waste_material_items
  where report_id = p_report_id;

  insert into public.waste_material_items (
    report_id,
    item_name,
    quantity,
    quantity_unit
  )
  select
    p_report_id,
    item.item_name,
    item.quantity,
    item.quantity_unit
  from jsonb_to_recordset(p_materials) as item(
    item_name text,
    quantity numeric,
    quantity_unit text
  );

  return p_report_id;
end;
$$;

revoke all on function public.create_waste_material_report(date, text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.update_waste_material_report(bigint, date, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_waste_material_report(date, text, text, text, text, jsonb)
  to service_role;
grant execute on function public.update_waste_material_report(bigint, date, text, text, text, jsonb)
  to service_role;

commit;
