# PostgreSQL setup and migration

The application now accesses PostgreSQL directly from server-side Next.js Route Handlers using the `pg` driver. The PostgreSQL connection string is server-only; never expose it through a `NEXT_PUBLIC_` variable.

## Bootstrap a database

For a clean PostgreSQL database, run [`private-postgresql-import.sql`](./private-postgresql-import.sql) as a database administrator. It creates the tables, constraints, indexes, report-number trigger, and report functions required by the app. It creates the non-login `pga_app` role and does not add employee, terminal, or operational data.

Example PowerShell commands:

```powershell
createdb -U postgres pga_operations
psql -U postgres -d pga_operations -v ON_ERROR_STOP=1 -f .\supabase\private-postgresql-import.sql
psql -U postgres -d pga_operations
```

Create a dedicated login and grant it the application role (replace the placeholder with a strong secret without committing it):

```sql
CREATE ROLE pga_app_user LOGIN PASSWORD 'replace-with-a-secret';
GRANT pga_app TO pga_app_user;
```

Copy `.env.example` to `.env.local` and set `DATABASE_URL`, for example:

```text
DATABASE_URL=postgresql://pga_app_user:your-secret@localhost:5432/pga_operations
```

URL-encode special characters in usernames/passwords. For hosted PostgreSQL, use the provider's connection string and TLS settings. Configure the environment variable in the hosting provider's server/function runtime as well as local development.

The standalone import creates the schema and inserts the default employee roster and attendance terminals. It does not migrate existing Supabase attendance, report, or custom employee data. Export and load operational records separately, then verify row counts and application behavior before switching traffic. Keep an export/backup of the source until that verification is complete.

For an existing standalone database, apply [`migrations/20261127_report_vault.sql`](./migrations/20261127_report_vault.sql) once before deploying the Vault feature. The schema-only bootstrap scripts already include the Vault table for new databases.

## Application and deployment notes

Run `npm install`, configure `DATABASE_URL`, then run `npm run dev`. The app reads data from `GET /api/operations`; scan, report, and approval changes use the corresponding `/api/operations/*` routes. Database connection and query errors are surfaced in the UI and are not replaced with mock data.

The waste-report form uses the employee roster only as a **demo identity selector**. The application does not implement login or role-based authorization. Keep this workflow local or behind access protection until real authentication and authorization are implemented. Grant the application login only the `pga_app` role; do not connect as a database administrator.

`netlify.toml` configures the Next.js build only; it does not protect a site. Set `DATABASE_URL` and API access flags in the Netlify UI or API, not only in `.env.local`, and redeploy after changing them. The Netlify scheduled function in `netlify/functions/` purges report-vault entries hourly after their 30-day retention expires. The Vault API also removes expired entries when the Vault is opened. On other hosting providers, configure an equivalent hourly scheduled task to run `delete from public.operations_deleted_reports where expires_at <= now()`.

Do not enable the production API flag or expose this service without protecting API requests as well as pages.

The SQL files under `supabase/migrations/` and `supabase/schema.sql` are retained as historical Supabase deployment assets. They are not needed for a standalone PostgreSQL bootstrap; use `private-postgresql-import.sql` for a new PostgreSQL database.
