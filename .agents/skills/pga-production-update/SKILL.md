---
name: pga-production-update
description: >-
  Use ONLY when the user explicitly asks to update, promote, or deploy PGA
  Operations from Development to Production, check Production deployment status,
  or build/run the PGA Production deployment automation scripts. Do NOT activate
  during routine Development work.
---

# PGA Production Update & Deployment Runbook

Authoritative full specification: [`docs/Instruksi_Antigravity_Automasi_Update_PGA.md`](../../../docs/Instruksi_Antigravity_Automasi_Update_PGA.md). **Always read that file in full before acting** to ensure no requirement or safety check is missed.

## Environment Map
- **OS**: Windows Server 2019 Standard
- **Development**: `D:\PGA\applications\PGA-Development` | branch `development` | port `3001` | own `.env.local` & Dev DB
- **Production**: `D:\PGA\applications\PGA` | branch `main` | port `3000` | NSSM service `PGA-Next` (`C:\Tools\nssm-2.24\win64\nssm.exe`) | own `.env.local` & Prod DB
- **Database**: PostgreSQL service `postgresql-x64-18` (port `5432`) — never restart, migrate, wipe, or restore DB during app deployment
- **GitHub Remote**: `https://github.com/RidhoMuhp/PGA-Operations.git`

## Deployment-Specific Safety Rules
All baseline security, secret, database, and Production protection rules in `GEMINI.md` apply with highest priority. In addition, for Production updates and deployment automation:
1. **No Destructive Git**: Never run `git reset --hard`, force push, destructive rebase, or branch deletion. Prefer fast-forward; stop and report conflicts if any.
2. **No In-Place Build Over Live `.next`**: Never run `npm run build` directly inside an actively serving Production `.next` folder; use staging/atomic release or controlled-downtime backup-stop-build-start with verified rollback.
3. **No Auto-Deploy**: Keep deployment manual (one operator command + explicit confirmation); never create scheduled tasks or push-triggered deploys.

## Execution Sequence (When User Requests Production Update)
1. **Read Full Spec**: Read `docs/Instruksi_Antigravity_Automasi_Update_PGA.md` in full.
2. **Read-Only Audit First** (if automation scripts do not yet exist or environment changed):
   - Audit repo status/branches, `.gitignore`, folder layout under `D:\PGA`, existing scripts, NSSM `PGA-Next` config (read-only, no secrets), and runtime/health endpoints.
   - Present the audit findings, release strategy recommendation, and file plan for user approval before modifying anything.
3. **Deliverables (when building automation)**:
   - `scripts/deploy-production.ps1` (`-Preflight`, `-Deploy`, `-Rollback`, `-Status`)
   - `scripts/promote-development.ps1` (safe `development` -> `main` promotion with commit summary & explicit confirmation)
   - `scripts/check-production.ps1` (Git, service, port `3000`, and safe DB-verified health check)
   - `DEPLOYMENT.md` (usage, prerequisites, normal flow, rollback, troubleshooting)
   - Execution logs written to `D:\PGA\logs\deployments\` (sanitized, zero secrets).
4. **Validation Before Any Live Deploy**:
   - Run `-Preflight` and `-Status` only, test failure guards & rollback on staging/copy first.
   - Show target commit, diff summary, and backup plan, then obtain explicit user approval before running `-Deploy` or promoting `main`.
