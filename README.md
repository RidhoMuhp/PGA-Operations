# PGA Operations

PGA Operations is a Next.js application for production, warehouse, attendance, and operational reporting. The UI is built with React and TypeScript; operational records are read and written through server-side Next.js route handlers and PostgreSQL.

## Development

Requirements: Node.js, PostgreSQL, and the project dependencies.

```powershell
npm install
Copy-Item .env.example .env.local
# Set DATABASE_URL in .env.local, then:
npm run dev
```

Useful checks:

```powershell
npx tsc --noEmit
npm run lint
npm run build
```

PostgreSQL schema bootstrap, app-role setup, and data migration notes are documented in [supabase/README.md](./supabase/README.md). Keep `DATABASE_URL` in the server-only `.env.local` file; never expose it through a `NEXT_PUBLIC_` variable.

## Production access

Production pages and operations API routes require a signed session. Configure these server-only variables in `.env.local` (or the production service environment):

- `OPERATIONS_LOGIN_PASSWORD`: a unique password with at least 16 characters. This is a shared login, not an individual user account.
- `OPERATIONS_AUTH_SECRET`: a separate random signing secret with at least 32 characters.
- `OPERATIONS_API_ALLOW_PROTECTED_PRODUCTION=true`: enables the PostgreSQL operations API; API requests still require a valid session.

Generate a signing secret locally with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Never put real credentials in `.env.example`, source control, or `NEXT_PUBLIC_` variables. Restart the production server after changing environment variables. Keep the service restricted by Tailscale ACLs as an additional network boundary; the shared login does not provide per-user roles or activity attribution.

## Project structure

- `src/app/` — Next.js pages and route handlers. `src/app/api/operations/` contains the server-side operations API.
- `src/components/` — Reusable interface components, report forms, report details, and attendance workflows.
- `src/data/` — Production-type definitions and demo/reference data.
- `src/lib/` — Validation, PostgreSQL access, database mapping, and API access checks.
- `src/types/` — Shared TypeScript types for reports, attendance, and production payloads.
- `supabase/private-postgresql-import.sql` — Schema bootstrap for a clean PostgreSQL database.
- `supabase/migrations/` — Historical Supabase migrations; use the standalone bootstrap for PostgreSQL.

## Data flow

### Reports

1. A report form gathers user input and submits it through `OperationsProvider`.
2. The corresponding route handler validates untrusted request data before writing.
3. `operationsMappers.ts` translates between application types and PostgreSQL rows. Form-specific report data is stored in `operations_reports.payload`.
4. The provider refreshes application data; report list and detail components render the saved record.

When adding a production-report field, keep its type, form, validation, mapper, and detail display in sync. The payload parser is the authoritative boundary for accepted report data.

### Attendance

Attendance terminals submit scans to `src/app/api/operations/attendance/`. The API validates the terminal, employee, date, and any required category before inserting the record. Keep attendance role categories aligned with the constraints and indexes in [the PostgreSQL schema](./supabase/private-postgresql-import.sql).

## Maintenance and documentation conventions

- Treat API request bodies and database JSON payloads as untrusted input; validate them at the boundary.
- Keep shared domain types in `src/types/` and avoid duplicating payload shapes between forms, APIs, and display components.
- Document exported functions and non-obvious business rules with concise JSDoc or comments. Comments should explain intent, constraints, or compatibility behavior rather than repeat the implementation.
- Prefer focused modules organized around a domain responsibility; update related documentation when behavior or data flow changes.
