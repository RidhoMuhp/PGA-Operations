"use client";

import { useCallback, useEffect, useState } from "react";
import {
  History,
  LogIn,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import type { AuthAuditEventType, AuthAuditLogItem } from "@/lib/authAudit";
import { AUTH_ROLES, authRoleMeta, type AuthRole } from "@/lib/authRoles";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  controlBaseClass,
  Pagination,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";

interface AuditSummary {
  todayTotal: number;
  todaySuccess: number;
  todayFailed: number;
  todayLogout: number;
}

const PAGE_SIZE = 15;

function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(/\./g, ":");
}

function renderEventBadge(eventType: AuthAuditEventType) {
  if (eventType === "login_success") {
    return (
      <Badge tone="success" dot>
        <span className="inline-flex items-center gap-1">
          <LogIn size={12} aria-hidden="true" />
          Login Berhasil
        </span>
      </Badge>
    );
  }
  if (eventType === "login_failed") {
    return (
      <Badge tone="danger" dot>
        <span className="inline-flex items-center gap-1">
          <ShieldAlert size={12} aria-hidden="true" />
          Password Salah
        </span>
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" dot>
      <span className="inline-flex items-center gap-1">
        <LogOut size={12} aria-hidden="true" />
        Logout
      </span>
    </Badge>
  );
}

export default function LoginAuditLogCard() {
  const [logs, setLogs] = useState<AuthAuditLogItem[]>([]);
  const [summary, setSummary] = useState<AuditSummary>({
    todayTotal: 0,
    todaySuccess: 0,
    todayFailed: 0,
    todayLogout: 0,
  });
  const [eventFilter, setEventFilter] = useState<"all" | AuthAuditEventType>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | AuthRole>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(
    async (
      nextEvent: "all" | AuthAuditEventType,
      nextRole: "all" | AuthRole,
      isManualRefresh = false,
    ) => {
      if (isManualRefresh) setRefreshing(true);
      try {
        const params = new URLSearchParams({
          eventType: nextEvent,
          role: nextRole,
          limit: "150",
        });
        const response = await fetch(`/api/auth/audit-logs?${params.toString()}`, {
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok) {
          const rec =
            typeof payload === "object" && payload !== null
              ? (payload as Record<string, unknown>)
              : {};
          setMigrationRequired(Boolean(rec.migrationRequired));
          setError(
            typeof rec.error === "string"
              ? rec.error
              : "Gagal memuat catatan login.",
          );
          return;
        }

        if (
          typeof payload === "object" &&
          payload !== null &&
          "logs" in payload &&
          Array.isArray((payload as { logs: unknown }).logs)
        ) {
          const typed = payload as {
            logs: AuthAuditLogItem[];
            summary?: AuditSummary;
          };
          setLogs(typed.logs);
          if (typed.summary) setSummary(typed.summary);
          setError("");
          setMigrationRequired(false);
        }
      } catch {
        setError("Tidak dapat terhubung ke server untuk memuat catatan login.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const run = async () => {
      const params = new URLSearchParams({
        eventType: eventFilter,
        role: roleFilter,
        limit: "150",
      });
      try {
        const response = await fetch(`/api/auth/audit-logs?${params.toString()}`, {
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!active) return;

        if (!response.ok) {
          const rec =
            typeof payload === "object" && payload !== null
              ? (payload as Record<string, unknown>)
              : {};
          setMigrationRequired(Boolean(rec.migrationRequired));
          setError(
            typeof rec.error === "string"
              ? rec.error
              : "Gagal memuat catatan login.",
          );
          return;
        }

        if (
          typeof payload === "object" &&
          payload !== null &&
          "logs" in payload &&
          Array.isArray((payload as { logs: unknown }).logs)
        ) {
          const typed = payload as {
            logs: AuthAuditLogItem[];
            summary?: AuditSummary;
          };
          setLogs(typed.logs);
          if (typed.summary) setSummary(typed.summary);
          setError("");
          setMigrationRequired(false);
        }
      } catch {
        if (active) {
          setError("Tidak dapat terhubung ke server untuk memuat catatan login.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [eventFilter, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = logs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <Card>
      <CardHeader
        title="Catatan Login & Akses Perangkat"
        description="Rekaman otomatis setiap aktivitas login berhasil, percobaan password salah, dan logout beserta perangkat & IP."
        icon={
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700">
            <History size={18} />
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {!loading && !error && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="success" dot>
                  Berhasil hari ini:{" "}
                  <span className="tabular font-semibold">
                    {summary.todaySuccess}
                  </span>
                </Badge>
                {summary.todayFailed > 0 && (
                  <Badge tone="danger" dot>
                    Gagal hari ini:{" "}
                    <span className="tabular font-semibold">
                      {summary.todayFailed}
                    </span>
                  </Badge>
                )}
                <Badge tone="neutral">
                  Logout:{" "}
                  <span className="tabular font-semibold">
                    {summary.todayLogout}
                  </span>
                </Badge>
              </div>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadLogs(eventFilter, roleFilter, true)}
              disabled={refreshing || loading}
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : undefined}
              />
              Muat Ulang
            </Button>
          </div>
        }
      />

      {error && (
        <div className="border-b border-slate-100 p-4">
          <Alert
            tone={migrationRequired ? "warning" : "danger"}
            title={
              migrationRequired
                ? "Migrasi Database Diperlukan"
                : "Gagal Memuat Catatan Login"
            }
          >
            {error}
          </Alert>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={eventFilter}
            onChange={(event) => {
              setEventFilter(event.target.value as "all" | AuthAuditEventType);
              setPage(1);
            }}
            aria-label="Filter aktivitas login"
            className={`${controlBaseClass} min-h-9 w-48 text-xs`}
          >
            <option value="all">Semua aktivitas</option>
            <option value="login_success">Login Berhasil</option>
            <option value="login_failed">Password Salah</option>
            <option value="logout">Logout</option>
          </select>

          <select
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value as "all" | AuthRole);
              setPage(1);
            }}
            aria-label="Filter akun atau role"
            className={`${controlBaseClass} min-h-9 w-52 text-xs`}
          >
            <option value="all">Semua akun / level</option>
            {AUTH_ROLES.map((roleId) => (
              <option key={roleId} value={roleId}>
                {authRoleMeta[roleId].label}
              </option>
            ))}
          </select>
        </div>

        <p className="tabular text-xs text-slate-500">
          Menampilkan {logs.length} catatan terbaru (maks. 150) · Waktu WITA
        </p>
      </div>

      {/* Audit Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">Waktu (WITA)</th>
              <th className="px-4 py-3">Akun / Level</th>
              <th className="px-4 py-3">Aktivitas</th>
              <th className="px-4 py-3">Perangkat & Browser</th>
              <th className="px-5 py-3">Alamat IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <TableLoadingRow colSpan={5} label="Memuat catatan login..." />
            ) : paginatedLogs.length > 0 ? (
              paginatedLogs.map((item) => {
                const roleMeta = item.role ? authRoleMeta[item.role] : null;
                return (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="tabular whitespace-nowrap px-5 py-3 text-xs font-medium text-slate-800">
                      {formatAuditTimestamp(item.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {roleMeta ? (
                        <Badge tone={roleMeta.badgeTone}>
                          {roleMeta.label}
                        </Badge>
                      ) : (
                        <span className="text-xs italic text-slate-400">
                          {item.roleLabel}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {renderEventBadge(item.eventType)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <MonitorSmartphone
                          size={14}
                          className="shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                        {item.deviceLabel}
                      </span>
                    </td>
                    <td className="font-mono text-xs text-slate-600 px-5 py-3">
                      {item.ipAddress ?? "—"}
                    </td>
                  </tr>
                );
              })
            ) : (
              <TableEmptyRow
                colSpan={5}
                title="Belum ada catatan login"
                description="Riwayat login, logout, dan percobaan akses akan muncul otomatis di sini."
              />
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={safePage}
        pageSize={PAGE_SIZE}
        totalItems={logs.length}
        onPageChange={setPage}
      />
    </Card>
  );
}
