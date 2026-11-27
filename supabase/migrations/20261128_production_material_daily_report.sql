begin;

create unique index if not exists operations_reports_production_material_daily_uidx
  on public.operations_reports (report_date)
  where report_type_slug = 'pemakaian-bahan-baku-produksi';

commit;
