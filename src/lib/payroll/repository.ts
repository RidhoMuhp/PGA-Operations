import "server-only";

import type { PoolClient, QueryResultRow } from "pg";
import { PAYROLL_APPROVE_ROLES } from "@/lib/authRoles";
import {
  buildDailyEmployeeAttendanceSummaries,
  isMorningAttendanceRecord,
} from "@/lib/attendance";
import { mapAttendanceRow, mapEmployeeRow, mapOperationsReportRow } from "@/lib/operationsMappers";
import {
  PayrollDomainError,
  type PayrollActor,
} from "@/lib/payroll/apiAccess";
import {
  calculatePayrollPeriod,
  describeAttendanceActivity,
  resolveEffectiveRate,
  type ManualPieceworkBatchInput,
} from "@/lib/payroll/engine";
import {
  addMoney,
  multiplyQuantityByRate,
  sumHighPrecisionMoney,
  sumMoney,
} from "@/lib/payroll/money";
import { resolvePieceworkAllocationStrategy } from "@/lib/payroll/allocation";
import type {
  CreateAdjustmentPayload,
  CreateManualPieceworkPayload,
  CreatePeriodPayload,
  CreateRatePayload,
  TransitionPeriodStatusPayload,
  UpdateActivityRulePayload,
  UpdateRatePayload,
} from "@/lib/payroll/validation";
import type {
  AttendanceRow,
  EmployeeRow,
  OperationsReportRow,
} from "@/lib/postgres/database.types";
import { getDatabasePool, query } from "@/lib/postgres/db";
import type { AttendanceRole, DivisionId, ProductionTypeId } from "@/types/operations";
import type {
  PayrollActivityRule,
  PayrollAdjustment,
  PayrollAuditLog,
  PayrollCalculationWarning,
  PayrollDailyEntry,
  PayrollDivisionRecap,
  PayrollEmployeeDetailResponse,
  PayrollEmployeeSummary,
  PayrollEmployeeWorkSummary,
  PayrollLiveEmployeeEstimate,
  PayrollLiveEmployeeStatus,
  PayrollLiveEstimateResponse,
  PayrollPeriod,
  PayrollPeriodDetailResponse,
  PayrollPeriodStatus,
  PayrollPieceworkBatch,
  PayrollPieceworkParticipant,
  PayrollRateConfig,
  PayrollRateHistoryEntry,
  PayrollScheme,
} from "@/types/payroll";

// -----------------------------------------------------------------------------
// Row Interfaces & Mappers
// -----------------------------------------------------------------------------

interface RateConfigRow extends QueryResultRow {
  id: string;
  rate_category: PayrollRateConfig["rateCategory"];
  code: string;
  label: string;
  employee_id: string | null;
  employee_name?: string | null;
  employee_barcode?: string | null;
  product_variant: string | null;
  unit: PayrollRateConfig["unit"];
  rate_amount: number;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  notes: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

interface RateHistoryRow extends QueryResultRow {
  id: string;
  rate_config_id: string;
  rate_code?: string;
  rate_label?: string;
  rate_category?: PayrollRateConfig["rateCategory"];
  action: PayrollRateHistoryEntry["action"];
  old_rate_amount: number | null;
  new_rate_amount: number;
  effective_from: string;
  reason: string;
  changed_by_role: string;
  changed_by_label: string;
  changed_at: string;
}

interface ActivityRuleRow extends QueryResultRow {
  id: string;
  rule_code: string;
  label: string;
  division_id: DivisionId | null;
  terminal_id: string | null;
  production_type_id: ProductionTypeId | null;
  attendance_role: AttendanceRole | null;
  payroll_scheme: PayrollScheme;
  priority: number;
  is_active: boolean;
  notes: string | null;
  updated_by: string;
  updated_at: string;
}

interface PeriodRow extends QueryResultRow {
  id: string;
  period_code: string;
  title: string;
  start_date: string;
  end_date: string;
  status: PayrollPeriodStatus;
  is_locked: boolean;
  last_calculated_at: string | null;
  last_calculated_by: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  approved_at: string | null;
  approved_by: string | null;
  paid_at: string | null;
  paid_by: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  active_employee_count?: number;
  total_daily_standard_amount?: number;
  total_daily_machine_amount?: number;
  total_piecework_gross_value?: number;
  total_piecework_allocated_amount?: number;
  total_adjustment_amount?: number;
  total_confirmed_pay?: number;
  pending_validation_count?: number;
}

interface DailyEntryRow extends QueryResultRow {
  id: string;
  period_id: string;
  employee_id: string;
  employee_name?: string;
  employee_barcode?: string;
  work_date: string;
  attendance_record_id: string;
  division_id: DivisionId;
  terminal_id: string | null;
  production_type_id: ProductionTypeId | null;
  attendance_role: AttendanceRole | null;
  activity_label: string;
  payroll_scheme: PayrollDailyEntry["payrollScheme"];
  check_in_at: string | null;
  check_out_at: string | null;
  work_duration_minutes: number | null;
  rate_config_id: string | null;
  rate_snapshot: number | null;
  quantity_days: number;
  gross_amount: number;
  validation_status: PayrollDailyEntry["validationStatus"];
  validation_note: string | null;
  created_at: string;
  updated_at: string;
}

interface PieceworkBatchRow extends QueryResultRow {
  id: string;
  period_id: string;
  work_date: string;
  payroll_scheme: PayrollPieceworkBatch["payrollScheme"];
  source_type: PayrollPieceworkBatch["sourceType"];
  source_report_id: string | null;
  source_report_number?: string | null;
  product_variant: string;
  product_label: string;
  output_quantity: number;
  output_unit: "zak" | "dus";
  rate_config_id: string | null;
  rate_snapshot: number | null;
  total_production_value: number;
  allocation_status: PayrollPieceworkBatch["allocationStatus"];
  allocation_rule_code: string | null;
  validation_note: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface PieceworkParticipantRow extends QueryResultRow {
  id: string;
  batch_id: string;
  employee_id: string;
  employee_name?: string;
  employee_barcode?: string;
  attendance_record_id: string | null;
  work_role: string | null;
  work_duration_minutes: number | null;
  weight_factor: number | null;
  allocated_amount: number | null;
  status: "pending_validation" | "allocated";
  created_at: string;
}

interface EmployeeSummaryRow extends QueryResultRow {
  id: string;
  period_id: string;
  employee_id: string;
  employee_name?: string;
  employee_barcode?: string;
  employee_role?: string;
  daily_standard_days: number;
  daily_standard_amount: number;
  daily_machine_days: number;
  daily_machine_amount: number;
  piecework_batch_count: number;
  piecework_allocated_amount: number;
  adjustment_amount: number;
  total_confirmed_pay: number;
  pending_validation_count: number;
  status: "ready" | "pending_validation";
  updated_at: string;
}

interface AdjustmentRow extends QueryResultRow {
  id: string;
  period_id: string;
  employee_id: string;
  employee_name?: string;
  adjustment_type: PayrollAdjustment["adjustmentType"];
  amount: number;
  reason: string;
  status: PayrollAdjustment["status"];
  created_by_role: string;
  created_by_label: string;
  approved_by_role: string | null;
  approved_by_label: string | null;
  created_at: string;
  approved_at: string | null;
}

interface AuditLogRow extends QueryResultRow {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  actor_role: string;
  actor_label: string;
  before_snapshot: Record<string, unknown> | null;
  after_snapshot: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

function mapRateConfig(row: RateConfigRow): PayrollRateConfig {
  return {
    id: row.id,
    rateCategory: row.rate_category,
    code: row.code,
    label: row.label,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? null,
    employeeBarcode: row.employee_barcode ?? null,
    productVariant: row.product_variant,
    unit: row.unit,
    rateAmount: Number(row.rate_amount),
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    isActive: row.is_active,
    notes: row.notes,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRateHistory(row: RateHistoryRow): PayrollRateHistoryEntry {
  return {
    id: row.id,
    rateConfigId: row.rate_config_id,
    rateCode: row.rate_code,
    rateLabel: row.rate_label,
    rateCategory: row.rate_category,
    action: row.action,
    oldRateAmount: row.old_rate_amount !== null ? Number(row.old_rate_amount) : null,
    newRateAmount: Number(row.new_rate_amount),
    effectiveFrom: row.effective_from,
    reason: row.reason,
    changedByRole: row.changed_by_role,
    changedByLabel: row.changed_by_label,
    changedAt: row.changed_at,
  };
}

function mapActivityRule(row: ActivityRuleRow): PayrollActivityRule {
  return {
    id: row.id,
    ruleCode: row.rule_code,
    label: row.label,
    divisionId: row.division_id,
    terminalId: row.terminal_id,
    productionTypeId: row.production_type_id,
    attendanceRole: row.attendance_role,
    payrollScheme: row.payroll_scheme,
    priority: Number(row.priority),
    isActive: row.is_active,
    notes: row.notes,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

function mapPeriod(row: PeriodRow): PayrollPeriod {
  const dailyStd = Number(row.total_daily_standard_amount ?? 0);
  const dailyMach = Number(row.total_daily_machine_amount ?? 0);
  return {
    id: row.id,
    periodCode: row.period_code,
    title: row.title,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    isLocked: row.is_locked,
    lastCalculatedAt: row.last_calculated_at,
    lastCalculatedBy: row.last_calculated_by,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    approvedAt: row.approved_at,
    approvedBy: row.approved_by,
    paidAt: row.paid_at,
    paidBy: row.paid_by,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    activeEmployeeCount:
      row.active_employee_count !== undefined
        ? Number(row.active_employee_count)
        : undefined,
    totalDailyStandardAmount: dailyStd,
    totalDailyMachineAmount: dailyMach,
    totalDailyAmount: addMoney(dailyStd, dailyMach),
    totalPieceworkGrossValue: Number(row.total_piecework_gross_value ?? 0),
    totalPieceworkAllocatedAmount: Number(row.total_piecework_allocated_amount ?? 0),
    totalAdjustmentAmount: Number(row.total_adjustment_amount ?? 0),
    totalConfirmedPay: Number(row.total_confirmed_pay ?? 0),
    pendingValidationCount: Number(row.pending_validation_count ?? 0),
  };
}

function mapDailyEntry(row: DailyEntryRow): PayrollDailyEntry {
  return {
    id: row.id,
    periodId: row.period_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    employeeBarcode: row.employee_barcode,
    workDate: row.work_date,
    attendanceRecordId: row.attendance_record_id,
    divisionId: row.division_id,
    terminalId: row.terminal_id,
    productionTypeId: row.production_type_id,
    attendanceRole: row.attendance_role,
    activityLabel: row.activity_label,
    payrollScheme: row.payroll_scheme,
    checkInAt: row.check_in_at,
    checkOutAt: row.check_out_at,
    workDurationMinutes:
      row.work_duration_minutes !== null ? Number(row.work_duration_minutes) : null,
    rateConfigId: row.rate_config_id,
    rateSnapshot: row.rate_snapshot !== null ? Number(row.rate_snapshot) : null,
    quantityDays: Number(row.quantity_days),
    grossAmount: Number(row.gross_amount),
    validationStatus: row.validation_status,
    validationNote: row.validation_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPieceworkParticipant(
  row: PieceworkParticipantRow,
): PayrollPieceworkParticipant {
  return {
    id: row.id,
    batchId: row.batch_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    employeeBarcode: row.employee_barcode,
    attendanceRecordId: row.attendance_record_id,
    workRole: row.work_role,
    workDurationMinutes:
      row.work_duration_minutes !== null ? Number(row.work_duration_minutes) : null,
    weightFactor: row.weight_factor !== null ? Number(row.weight_factor) : null,
    allocatedAmount:
      row.allocated_amount !== null ? Number(row.allocated_amount) : null,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapEmployeeSummary(row: EmployeeSummaryRow): PayrollEmployeeSummary {
  return {
    id: row.id,
    periodId: row.period_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    employeeBarcode: row.employee_barcode,
    employeeRole: row.employee_role,
    dailyStandardDays: Number(row.daily_standard_days),
    dailyStandardAmount: Number(row.daily_standard_amount),
    dailyMachineDays: Number(row.daily_machine_days),
    dailyMachineAmount: Number(row.daily_machine_amount),
    pieceworkBatchCount: Number(row.piecework_batch_count),
    pieceworkAllocatedAmount: Number(row.piecework_allocated_amount),
    adjustmentAmount: Number(row.adjustment_amount),
    totalConfirmedPay: Number(row.total_confirmed_pay),
    pendingValidationCount: Number(row.pending_validation_count),
    status: row.status,
    updatedAt: row.updated_at,
  };
}

function mapAdjustment(row: AdjustmentRow): PayrollAdjustment {
  return {
    id: row.id,
    periodId: row.period_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    adjustmentType: row.adjustment_type,
    amount: Number(row.amount),
    reason: row.reason,
    status: row.status,
    createdByRole: row.created_by_role,
    createdByLabel: row.created_by_label,
    approvedByRole: row.approved_by_role,
    approvedByLabel: row.approved_by_label,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
  };
}

function mapAuditLog(row: AuditLogRow): PayrollAuditLog {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    actorRole: row.actor_role,
    actorLabel: row.actor_label,
    beforeSnapshot: row.before_snapshot,
    afterSnapshot: row.after_snapshot,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function insertAuditLog(
  client: PoolClient,
  params: {
    entityType: string;
    entityId: string;
    action: string;
    actor: PayrollActor;
    beforeSnapshot?: Record<string, unknown> | null;
    afterSnapshot?: Record<string, unknown> | null;
    reason?: string | null;
  },
) {
  await client.query(
    `insert into public.payroll_audit_logs (
       entity_type, entity_id, action, actor_role, actor_label,
       before_snapshot, after_snapshot, reason
     ) values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
    [
      params.entityType,
      params.entityId,
      params.action,
      params.actor.role,
      params.actor.label,
      params.beforeSnapshot ? JSON.stringify(params.beforeSnapshot) : null,
      params.afterSnapshot ? JSON.stringify(params.afterSnapshot) : null,
      params.reason ?? null,
    ],
  );
}

// -----------------------------------------------------------------------------
// Master Tarif & Activity Rules
// -----------------------------------------------------------------------------

export async function listPayrollRatesAndHistory() {
  const [ratesResult, historyResult, rulesResult, employeesResult] =
    await Promise.all([
      query<RateConfigRow>(
        `select
           r.*,
           e.full_name as employee_name,
           e.barcode as employee_barcode
         from public.payroll_rate_configs r
         left join public.operations_employees e
           on e.employee_id = r.employee_id
         order by r.rate_category asc, r.is_active desc, r.effective_from desc, r.code asc`,
      ),
      query<RateHistoryRow>(
        `select
           h.*,
           r.code as rate_code,
           r.label as rate_label,
           r.rate_category as rate_category
         from public.payroll_rate_history h
         join public.payroll_rate_configs r
           on r.id = h.rate_config_id
         order by h.changed_at desc
         limit 100`,
      ),
      query<ActivityRuleRow>(
        `select * from public.payroll_activity_rules
         order by priority asc, rule_code asc`,
      ),
      query<EmployeeRow>(
        `select * from public.operations_employees
         where is_test_record = false
         order by employee_id asc`,
      ),
    ]);

  return {
    rates: ratesResult.rows.map(mapRateConfig),
    history: historyResult.rows.map(mapRateHistory),
    activityRules: rulesResult.rows.map(mapActivityRule),
    employees: employeesResult.rows.map(mapEmployeeRow),
  };
}

export async function createPayrollRate(
  payload: CreateRatePayload,
  actor: PayrollActor,
): Promise<PayrollRateConfig> {
  return withTransaction(async (client) => {
    if (payload.employeeId) {
      const empCheck = await client.query<{ employee_id: string; is_test_record: boolean }>(
        `select employee_id, is_test_record from public.operations_employees where employee_id = $1`,
        [payload.employeeId],
      );
      if (empCheck.rows.length === 0) {
        throw new PayrollDomainError(
          `Karyawan dengan ID ${payload.employeeId} tidak ditemukan.`,
          404,
        );
      }
      if (empCheck.rows[0].is_test_record) {
        throw new PayrollDomainError(
          "Karyawan uji coba (test record) tidak dapat diberikan tarif payroll produksi.",
          400,
        );
      }
    }

    const inserted = await client.query<RateConfigRow>(
      `insert into public.payroll_rate_configs (
         rate_category, code, label, employee_id, product_variant,
         unit, rate_amount, effective_from, effective_to, is_active,
         notes, created_by, updated_by
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10, $11, $11)
       returning *`,
      [
        payload.rateCategory,
        payload.code,
        payload.label,
        payload.employeeId,
        payload.productVariant,
        payload.unit,
        payload.rateAmount,
        payload.effectiveFrom,
        payload.effectiveTo,
        payload.notes,
        actor.label,
      ],
    );

    const created = mapRateConfig(inserted.rows[0]);

    await client.query(
      `insert into public.payroll_rate_history (
         rate_config_id, action, old_rate_amount, new_rate_amount,
         effective_from, reason, changed_by_role, changed_by_label
       ) values ($1, 'created', null, $2, $3, $4, $5, $6)`,
      [
        created.id,
        created.rateAmount,
        created.effectiveFrom,
        payload.reason,
        actor.role,
        actor.label,
      ],
    );

    await insertAuditLog(client, {
      entityType: "payroll_rate_config",
      entityId: created.id,
      action: "rate_created",
      actor,
      beforeSnapshot: null,
      afterSnapshot: {
        code: created.code,
        rateCategory: created.rateCategory,
        employeeId: created.employeeId,
        productVariant: created.productVariant,
        rateAmount: created.rateAmount,
        effectiveFrom: created.effectiveFrom,
      },
      reason: payload.reason,
    });

    return created;
  });
}

export async function updatePayrollRate(
  rateId: string,
  payload: UpdateRatePayload,
  actor: PayrollActor,
): Promise<PayrollRateConfig> {
  return withTransaction(async (client) => {
    const existingRes = await client.query<RateConfigRow>(
      `select * from public.payroll_rate_configs where id = $1 for update`,
      [rateId],
    );
    if (existingRes.rows.length === 0) {
      throw new PayrollDomainError("Master tarif tidak ditemukan.", 404);
    }

    const before = mapRateConfig(existingRes.rows[0]);
    const nextLabel = payload.label ?? before.label;
    const nextRateAmount = payload.rateAmount ?? before.rateAmount;
    const nextEffectiveFrom = payload.effectiveFrom ?? before.effectiveFrom;
    const nextEffectiveTo =
      payload.effectiveTo !== undefined ? payload.effectiveTo : before.effectiveTo;
    const nextIsActive = payload.isActive ?? before.isActive;
    const nextNotes = payload.notes !== undefined ? payload.notes : before.notes;

    if (nextEffectiveTo && nextEffectiveTo < nextEffectiveFrom) {
      throw new PayrollDomainError(
        "Tanggal berakhir tarif tidak boleh lebih awal dari tanggal mulai berlaku.",
        400,
      );
    }

    const updatedRes = await client.query<RateConfigRow>(
      `update public.payroll_rate_configs
       set label = $2,
           rate_amount = $3,
           effective_from = $4,
           effective_to = $5,
           is_active = $6,
           notes = $7,
           updated_by = $8,
           updated_at = now()
       where id = $1
       returning *`,
      [
        rateId,
        nextLabel,
        nextRateAmount,
        nextEffectiveFrom,
        nextEffectiveTo,
        nextIsActive,
        nextNotes,
        actor.label,
      ],
    );

    const after = mapRateConfig(updatedRes.rows[0]);
    const historyAction: PayrollRateHistoryEntry["action"] =
      payload.isActive !== undefined && payload.isActive !== before.isActive
        ? payload.isActive
          ? "activated"
          : "deactivated"
        : "updated";

    await client.query(
      `insert into public.payroll_rate_history (
         rate_config_id, action, old_rate_amount, new_rate_amount,
         effective_from, reason, changed_by_role, changed_by_label
       ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        rateId,
        historyAction,
        before.rateAmount,
        after.rateAmount,
        after.effectiveFrom,
        payload.reason,
        actor.role,
        actor.label,
      ],
    );

    await insertAuditLog(client, {
      entityType: "payroll_rate_config",
      entityId: rateId,
      action: `rate_${historyAction}`,
      actor,
      beforeSnapshot: {
        label: before.label,
        rateAmount: before.rateAmount,
        effectiveFrom: before.effectiveFrom,
        effectiveTo: before.effectiveTo,
        isActive: before.isActive,
      },
      afterSnapshot: {
        label: after.label,
        rateAmount: after.rateAmount,
        effectiveFrom: after.effectiveFrom,
        effectiveTo: after.effectiveTo,
        isActive: after.isActive,
      },
      reason: payload.reason,
    });

    return after;
  });
}

export async function updatePayrollActivityRule(
  payload: UpdateActivityRulePayload,
  actor: PayrollActor,
): Promise<PayrollActivityRule> {
  return withTransaction(async (client) => {
    const existingRes = await client.query<ActivityRuleRow>(
      `select * from public.payroll_activity_rules where id = $1 for update`,
      [payload.id],
    );
    if (existingRes.rows.length === 0) {
      throw new PayrollDomainError("Aturan aktivitas tidak ditemukan.", 404);
    }
    const before = mapActivityRule(existingRes.rows[0]);

    const updatedRes = await client.query<ActivityRuleRow>(
      `update public.payroll_activity_rules
       set payroll_scheme = $2,
           is_active = $3,
           notes = $4,
           updated_by = $5,
           updated_at = now()
       where id = $1
       returning *`,
      [payload.id, payload.payrollScheme, payload.isActive, payload.notes, actor.label],
    );
    const after = mapActivityRule(updatedRes.rows[0]);

    await insertAuditLog(client, {
      entityType: "payroll_activity_rule",
      entityId: after.id,
      action: "activity_rule_updated",
      actor,
      beforeSnapshot: {
        ruleCode: before.ruleCode,
        payrollScheme: before.payrollScheme,
        isActive: before.isActive,
      },
      afterSnapshot: {
        ruleCode: after.ruleCode,
        payrollScheme: after.payrollScheme,
        isActive: after.isActive,
      },
      reason: payload.notes,
    });

    return after;
  });
}

// -----------------------------------------------------------------------------
// Payroll Periods & Calculation
// -----------------------------------------------------------------------------

export async function listPayrollPeriods(): Promise<PayrollPeriod[]> {
  const result = await query<PeriodRow>(
    `select
       p.*,
       coalesce(s.active_employee_count, 0) as active_employee_count,
       coalesce(s.total_daily_standard_amount, 0) as total_daily_standard_amount,
       coalesce(s.total_daily_machine_amount, 0) as total_daily_machine_amount,
       coalesce(s.total_piecework_allocated_amount, 0) as total_piecework_allocated_amount,
       coalesce(s.total_adjustment_amount, 0) as total_adjustment_amount,
       coalesce(s.total_confirmed_pay, 0) as total_confirmed_pay,
       coalesce(s.pending_validation_count, 0) as pending_validation_count,
       coalesce(b.total_piecework_gross_value, 0) as total_piecework_gross_value
     from public.payroll_periods p
     left join (
       select
         period_id,
         count(*) as active_employee_count,
         sum(daily_standard_amount) as total_daily_standard_amount,
         sum(daily_machine_amount) as total_daily_machine_amount,
         sum(piecework_allocated_amount) as total_piecework_allocated_amount,
         sum(adjustment_amount) as total_adjustment_amount,
         sum(total_confirmed_pay) as total_confirmed_pay,
         sum(pending_validation_count) as pending_validation_count
       from public.payroll_employee_summaries
       group by period_id
     ) s on s.period_id = p.id
     left join (
       select
         period_id,
         sum(total_production_value) as total_piecework_gross_value
       from public.payroll_piecework_batches
       group by period_id
     ) b on b.period_id = p.id
     order by p.start_date desc, p.created_at desc`,
  );

  return result.rows.map(mapPeriod);
}

export async function createPayrollPeriod(
  payload: CreatePeriodPayload,
  actor: PayrollActor,
): Promise<PayrollPeriod> {
  return withTransaction(async (client) => {
    const startCompact = payload.startDate.replaceAll("-", "");
    const endCompact = payload.endDate.replaceAll("-", "").slice(4);
    const seqRes = await client.query<{ cnt: number }>(
      `select count(*) as cnt from public.payroll_periods where start_date = $1 and end_date = $2`,
      [payload.startDate, payload.endDate],
    );
    const suffix = Number(seqRes.rows[0]?.cnt ?? 0) + 1;
    const periodCode =
      suffix === 1
        ? `PAY-${startCompact}-${endCompact}`
        : `PAY-${startCompact}-${endCompact}-${suffix}`;

    const inserted = await client.query<PeriodRow>(
      `insert into public.payroll_periods (
         period_code, title, start_date, end_date, status, is_locked, notes, created_by
       ) values ($1, $2, $3, $4, 'draft', false, $5, $6)
       returning *`,
      [
        periodCode,
        payload.title,
        payload.startDate,
        payload.endDate,
        payload.notes,
        actor.label,
      ],
    );

    const period = mapPeriod(inserted.rows[0]);

    await insertAuditLog(client, {
      entityType: "payroll_period",
      entityId: period.id,
      action: "period_created",
      actor,
      beforeSnapshot: null,
      afterSnapshot: {
        periodCode: period.periodCode,
        title: period.title,
        startDate: period.startDate,
        endDate: period.endDate,
      },
      reason: payload.notes,
    });

    return period;
  });
}

export async function runPayrollPeriodCalculation(
  periodId: string,
  actor: PayrollActor,
): Promise<{
  period: PayrollPeriod;
  warnings: PayrollCalculationWarning[];
  summaryCount: number;
  dailyEntryCount: number;
  pieceworkBatchCount: number;
}> {
  return withTransaction(async (client) => {
    const periodRes = await client.query<PeriodRow>(
      `select * from public.payroll_periods where id = $1 for update`,
      [periodId],
    );
    if (periodRes.rows.length === 0) {
      throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
    }

    const period = mapPeriod(periodRes.rows[0]);
    if (period.isLocked || period.status === "approved" || period.status === "paid") {
      throw new PayrollDomainError(
        "Periode yang sudah disetujui atau dibayarkan terkunci dan tidak dapat dihitung ulang. Gunakan mekanisme Koreksi (Adjustment).",
        409,
      );
    }

    // Load operational source data & payroll config inside transaction
    const [
      employeesRes,
      attendanceRes,
      reportsRes,
      ratesRes,
      rulesRes,
      manualBatchesRes,
      approvedAdjRes,
      lockedAttendanceRes,
    ] = await Promise.all([
      client.query<EmployeeRow>(
        `select * from public.operations_employees order by employee_id asc`,
      ),
      client.query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where work_date between $1 and $2
         order by work_date asc, coalesce(check_in_at, scanned_at) asc`,
        [period.startDate, period.endDate],
      ),
      client.query<OperationsReportRow>(
        `select * from public.operations_reports
         where report_date between $1 and $2
         order by report_date asc, created_at asc`,
        [period.startDate, period.endDate],
      ),
      client.query<RateConfigRow>(
        `select * from public.payroll_rate_configs order by effective_from desc`,
      ),
      client.query<ActivityRuleRow>(
        `select * from public.payroll_activity_rules order by priority asc, rule_code asc`,
      ),
      client.query<
        PieceworkBatchRow & { participant_ids: string[] | null }
      >(
        `select
           b.*,
           coalesce(
             array_agg(p.employee_id) filter (where p.employee_id is not null),
             array[]::text[]
           ) as participant_ids
         from public.payroll_piecework_batches b
         left join public.payroll_piecework_participants p on p.batch_id = b.id
         where b.period_id = $1 and b.source_type = 'manual_verified'
         group by b.id`,
        [periodId],
      ),
      client.query<{ employee_id: string; adjustment_type: string; amount: number }>(
        `select employee_id, adjustment_type, amount
         from public.payroll_adjustments
         where period_id = $1 and status = 'approved'`,
        [periodId],
      ),
      // Anti-double-calculation guard: check attendance records already finalized in other locked periods
      client.query<{ attendance_record_id: string; period_code: string }>(
        `select d.attendance_record_id, p.period_code
         from public.payroll_daily_entries d
         join public.payroll_periods p on p.id = d.period_id
         where p.id <> $1
           and p.is_locked = true
           and d.work_date between $2 and $3`,
        [periodId, period.startDate, period.endDate],
      ),
    ]);

    const lockedAttendanceMap = new Map<string, string>(
      lockedAttendanceRes.rows.map((row) => [
        row.attendance_record_id,
        row.period_code,
      ]),
    );

    const allAttendance = attendanceRes.rows.map(mapAttendanceRow);
    const eligibleAttendance = allAttendance.filter(
      (record) => !lockedAttendanceMap.has(record.id),
    );
    const skippedLockedCount = allAttendance.length - eligibleAttendance.length;

    const approvedAdjustmentsByEmployee = new Map<string, number>();
    for (const adj of approvedAdjRes.rows) {
      const signed =
        adj.adjustment_type === "deduction"
          ? -Number(adj.amount)
          : Number(adj.amount);
      approvedAdjustmentsByEmployee.set(
        adj.employee_id,
        addMoney(approvedAdjustmentsByEmployee.get(adj.employee_id) ?? 0, signed),
      );
    }

    const manualInputs: ManualPieceworkBatchInput[] = manualBatchesRes.rows.map(
      (row) => ({
        id: row.id,
        workDate: row.work_date,
        payrollScheme: row.payroll_scheme,
        productVariant: row.product_variant,
        productLabel: row.product_label,
        outputQuantity: Number(row.output_quantity),
        outputUnit: row.output_unit,
        participantEmployeeIds: Array.isArray(row.participant_ids)
          ? row.participant_ids
          : [],
        createdBy: row.created_by,
      }),
    );

    const calc = calculatePayrollPeriod({
      startDate: period.startDate,
      endDate: period.endDate,
      employees: employeesRes.rows.map(mapEmployeeRow),
      attendanceRecords: eligibleAttendance,
      operationsReports: reportsRes.rows.map(mapOperationsReportRow),
      manualPieceworkBatches: manualInputs,
      rateConfigs: ratesRes.rows.map(mapRateConfig),
      activityRules: rulesRes.rows.map(mapActivityRule),
      approvedAdjustmentsByEmployee,
      calculatedBy: actor.label,
    });

    if (skippedLockedCount > 0) {
      calc.warnings.unshift({
        code: "duplicate_locked_attendance_skipped",
        severity: "warning",
        message: `${skippedLockedCount} catatan absensi sudah terkunci pada periode payroll lain yang disetujui/dibayarkan sehingga otomatis dilewati untuk mencegah perhitungan ganda.`,
      });
    }

    // Clear previous draft/calculated rows cleanly inside transaction
    await client.query(
      `delete from public.payroll_daily_entries where period_id = $1`,
      [periodId],
    );
    await client.query(
      `delete from public.payroll_piecework_batches
       where period_id = $1 and source_type = 'operations_report'`,
      [periodId],
    );
    await client.query(
      `delete from public.payroll_employee_summaries where period_id = $1`,
      [periodId],
    );

    // Insert fresh daily entries with rate snapshots
    for (const entry of calc.dailyEntries) {
      await client.query(
        `insert into public.payroll_daily_entries (
           period_id, employee_id, work_date, attendance_record_id,
           division_id, terminal_id, production_type_id, attendance_role,
           activity_label, payroll_scheme, check_in_at, check_out_at,
           work_duration_minutes, rate_config_id, rate_snapshot,
           quantity_days, gross_amount, validation_status, validation_note
         ) values (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9, $10, $11, $12,
           $13, $14, $15,
           $16, $17, $18, $19
         )`,
        [
          periodId,
          entry.employeeId,
          entry.workDate,
          entry.attendanceRecordId,
          entry.divisionId,
          entry.terminalId,
          entry.productionTypeId,
          entry.attendanceRole,
          entry.activityLabel,
          entry.payrollScheme,
          entry.checkInAt,
          entry.checkOutAt,
          entry.workDurationMinutes,
          entry.rateConfigId,
          entry.rateSnapshot,
          entry.quantityDays,
          entry.grossAmount,
          entry.validationStatus,
          entry.validationNote,
        ],
      );
    }

    // Insert or refresh piecework batches & participants
    for (const batch of calc.pieceworkBatches) {
      let batchId: string;
      if (batch.sourceType === "manual_verified" && batch.existingManualBatchId) {
        batchId = batch.existingManualBatchId;
        await client.query(
          `update public.payroll_piecework_batches
           set rate_config_id = $2,
               rate_snapshot = $3,
               total_production_value = $4,
               allocation_status = $5,
               allocation_rule_code = $6,
               validation_note = $7,
               updated_at = now()
           where id = $1`,
          [
            batchId,
            batch.rateConfigId,
            batch.rateSnapshot,
            batch.totalProductionValue,
            batch.allocationStatus,
            batch.allocationRuleCode,
            batch.validationNote,
          ],
        );
        await client.query(
          `delete from public.payroll_piecework_participants where batch_id = $1`,
          [batchId],
        );
      } else {
        const insertedBatch = await client.query<{ id: string }>(
          `insert into public.payroll_piecework_batches (
             period_id, work_date, payroll_scheme, source_type, source_report_id,
             product_variant, product_label, output_quantity, output_unit,
             rate_config_id, rate_snapshot, total_production_value,
             allocation_status, allocation_rule_code, validation_note, created_by
           ) values (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9,
             $10, $11, $12,
             $13, $14, $15, $16
           ) returning id`,
          [
            periodId,
            batch.workDate,
            batch.payrollScheme,
            batch.sourceType,
            batch.sourceReportId,
            batch.productVariant,
            batch.productLabel,
            batch.outputQuantity,
            batch.outputUnit,
            batch.rateConfigId,
            batch.rateSnapshot,
            batch.totalProductionValue,
            batch.allocationStatus,
            batch.allocationRuleCode,
            batch.validationNote,
            batch.createdBy,
          ],
        );
        batchId = insertedBatch.rows[0].id;
      }

      for (const participant of batch.participants) {
        await client.query(
          `insert into public.payroll_piecework_participants (
             batch_id, employee_id, attendance_record_id, work_role,
             work_duration_minutes, weight_factor, allocated_amount, status
           ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            batchId,
            participant.employeeId,
            participant.attendanceRecordId,
            participant.workRole,
            participant.workDurationMinutes,
            participant.weightFactor,
            participant.allocatedAmount,
            participant.status,
          ],
        );
      }
    }

    // Insert aggregated employee summaries
    for (const summary of calc.employeeSummaries) {
      await client.query(
        `insert into public.payroll_employee_summaries (
           period_id, employee_id, daily_standard_days, daily_standard_amount,
           daily_machine_days, daily_machine_amount, piecework_batch_count,
           piecework_allocated_amount, adjustment_amount, total_confirmed_pay,
           pending_validation_count, status
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          periodId,
          summary.employeeId,
          summary.dailyStandardDays,
          summary.dailyStandardAmount,
          summary.dailyMachineDays,
          summary.dailyMachineAmount,
          summary.pieceworkBatchCount,
          summary.pieceworkAllocatedAmount,
          summary.adjustmentAmount,
          summary.totalConfirmedPay,
          summary.pendingValidationCount,
          summary.status,
        ],
      );
    }

    const updatedPeriodRes = await client.query<PeriodRow>(
      `update public.payroll_periods
       set status = 'calculated',
           last_calculated_at = now(),
           last_calculated_by = $2,
           updated_at = now()
       where id = $1
       returning *`,
      [periodId, actor.label],
    );

    const updatedPeriod = mapPeriod(updatedPeriodRes.rows[0]);

    await insertAuditLog(client, {
      entityType: "payroll_period",
      entityId: periodId,
      action: "period_calculated",
      actor,
      beforeSnapshot: { status: period.status },
      afterSnapshot: {
        status: updatedPeriod.status,
        summaryCount: calc.employeeSummaries.length,
        dailyEntryCount: calc.dailyEntries.length,
        pieceworkBatchCount: calc.pieceworkBatches.length,
        warningCount: calc.warnings.length,
      },
      reason: `Perhitungan ulang periode ${period.periodCode}`,
    });

    return {
      period: updatedPeriod,
      warnings: calc.warnings,
      summaryCount: calc.employeeSummaries.length,
      dailyEntryCount: calc.dailyEntries.length,
      pieceworkBatchCount: calc.pieceworkBatches.length,
    };
  });
}

// -----------------------------------------------------------------------------
// Period Detail, Division Recap, & Employee Detail
// -----------------------------------------------------------------------------

const DIVISION_RECAP_LABELS: Record<DivisionId, string> = {
  production: "Produksi",
  warehouse: "Gudang",
  operations: "Operasional",
  cleaning: "Kebersihan",
};

function buildPayrollWorkSummariesFromAttendance(
  attendanceRows: readonly AttendanceRow[],
): Record<string, PayrollEmployeeWorkSummary> {
  const mappedRecords = attendanceRows.map(mapAttendanceRow);
  const dailySummaries = buildDailyEmployeeAttendanceSummaries(mappedRecords);

  const byEmployee = new Map<
    string,
    {
      jobs: Set<string>;
      totalTransferCount: number;
      dailyRoutes: PayrollEmployeeWorkSummary["dailyRoutes"];
    }
  >();

  for (const day of dailySummaries) {
    if (!day.present) continue;
    const bucket = byEmployee.get(day.employeeId) ?? {
      jobs: new Set<string>(),
      totalTransferCount: 0,
      dailyRoutes: [],
    };

    const dayJobs: string[] = [];
    for (const seg of day.segments) {
      if (isMorningAttendanceRecord(seg.record)) continue;
      const jobLabel = describeAttendanceActivity(seg.record);
      if (jobLabel) {
        bucket.jobs.add(jobLabel);
        if (!dayJobs.includes(jobLabel)) dayJobs.push(jobLabel);
      }
    }

    bucket.totalTransferCount += day.transferCount;
    bucket.dailyRoutes.push({
      workDate: day.workDate,
      routeShort: day.routeShort,
      routeDetailed: day.routeDetailed,
      transferCount: day.transferCount,
      jobs: dayJobs,
    });
    byEmployee.set(day.employeeId, bucket);
  }

  const result: Record<string, PayrollEmployeeWorkSummary> = {};
  for (const [employeeId, bucket] of byEmployee.entries()) {
    result[employeeId] = {
      employeeId,
      actualJobs: Array.from(bucket.jobs),
      totalTransferCount: bucket.totalTransferCount,
      dailyRoutes: bucket.dailyRoutes,
    };
  }
  return result;
}

export async function getPayrollPeriodDetail(
  periodId: string,
): Promise<PayrollPeriodDetailResponse> {
  const periodRes = await query<PeriodRow>(
    `select * from public.payroll_periods where id = $1`,
    [periodId],
  );
  if (periodRes.rows.length === 0) {
    throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
  }
  const period = mapPeriod(periodRes.rows[0]);

  const [
    summariesRes,
    dailyRes,
    batchesRes,
    participantsRes,
    adjRes,
    unapprovedReportsRes,
    attendanceRes,
  ] = await Promise.all([
      query<EmployeeSummaryRow>(
        `select
           s.*,
           e.full_name as employee_name,
           e.barcode as employee_barcode,
           e.role as employee_role
         from public.payroll_employee_summaries s
         join public.operations_employees e on e.employee_id = s.employee_id
         where s.period_id = $1
         order by e.employee_id asc`,
        [periodId],
      ),
      query<DailyEntryRow>(
        `select
           d.*,
           e.full_name as employee_name,
           e.barcode as employee_barcode
         from public.payroll_daily_entries d
         join public.operations_employees e on e.employee_id = d.employee_id
         where d.period_id = $1
         order by d.work_date desc, e.employee_id asc, d.check_in_at asc`,
        [periodId],
      ),
      query<PieceworkBatchRow>(
        `select
           b.*,
           r.report_number as source_report_number
         from public.payroll_piecework_batches b
         left join public.operations_reports r on r.id = b.source_report_id
         where b.period_id = $1
         order by b.work_date desc, b.payroll_scheme asc, b.product_variant asc`,
        [periodId],
      ),
      query<PieceworkParticipantRow>(
        `select
           p.*,
           e.full_name as employee_name,
           e.barcode as employee_barcode
         from public.payroll_piecework_participants p
         join public.payroll_piecework_batches b on b.id = p.batch_id
         join public.operations_employees e on e.employee_id = p.employee_id
         where b.period_id = $1
         order by e.employee_id asc`,
        [periodId],
      ),
      query<AdjustmentRow>(
        `select
           a.*,
           e.full_name as employee_name
         from public.payroll_adjustments a
         join public.operations_employees e on e.employee_id = a.employee_id
         where a.period_id = $1
         order by a.created_at desc`,
        [periodId],
      ),
      query<{ report_number: string; report_date: string; status: string }>(
        `select report_number, report_date, status
         from public.operations_reports
         where report_date between $1 and $2
           and payload ? 'tapiocaProduction'
           and status not in ('approved', 'collected')
         order by report_date desc`,
        [period.startDate, period.endDate],
      ),
      query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where work_date between $1 and $2
         order by work_date asc, coalesce(check_in_at, scanned_at) asc`,
        [period.startDate, period.endDate],
      ),
    ]);

  const participantsByBatch = new Map<string, PayrollPieceworkParticipant[]>();
  for (const row of participantsRes.rows) {
    const mapped = mapPieceworkParticipant(row);
    const list = participantsByBatch.get(mapped.batchId) ?? [];
    list.push(mapped);
    participantsByBatch.set(mapped.batchId, list);
  }

  const pieceworkBatches: PayrollPieceworkBatch[] = batchesRes.rows.map((row) => ({
    id: row.id,
    periodId: row.period_id,
    workDate: row.work_date,
    payrollScheme: row.payroll_scheme,
    sourceType: row.source_type,
    sourceReportId: row.source_report_id,
    sourceReportNumber: row.source_report_number ?? null,
    productVariant: row.product_variant,
    productLabel: row.product_label,
    outputQuantity: Number(row.output_quantity),
    outputUnit: row.output_unit,
    rateConfigId: row.rate_config_id,
    rateSnapshot: row.rate_snapshot !== null ? Number(row.rate_snapshot) : null,
    totalProductionValue: Number(row.total_production_value),
    allocationStatus: row.allocation_status,
    allocationRuleCode: row.allocation_rule_code,
    validationNote: row.validation_note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    participants: participantsByBatch.get(row.id) ?? [],
  }));

  const dailyEntries = dailyRes.rows.map(mapDailyEntry);
  const summaries = summariesRes.rows.map(mapEmployeeSummary);
  const adjustments = adjRes.rows.map(mapAdjustment);

  // Build division recap from daily entries
  const divisionMap = new Map<
    DivisionId,
    {
      employees: Set<string>;
      stdAmounts: number[];
      machAmounts: number[];
      pendingCount: number;
    }
  >();

  for (const entry of dailyEntries) {
    const bucket = divisionMap.get(entry.divisionId) ?? {
      employees: new Set<string>(),
      stdAmounts: [],
      machAmounts: [],
      pendingCount: 0,
    };
    bucket.employees.add(entry.employeeId);
    if (entry.payrollScheme === "daily_standard") {
      bucket.stdAmounts.push(entry.grossAmount);
    } else if (entry.payrollScheme === "daily_machine") {
      bucket.machAmounts.push(entry.grossAmount);
    }
    if (
      entry.validationStatus !== "valid" &&
      entry.validationStatus !== "same_day_secondary_segment"
    ) {
      bucket.pendingCount += 1;
    }
    divisionMap.set(entry.divisionId, bucket);
  }

  const divisionRecap: PayrollDivisionRecap[] = [...divisionMap.entries()].map(
    ([divisionId, bucket]) => {
      const dailyStandardAmount = sumMoney(bucket.stdAmounts);
      const dailyMachineAmount = sumMoney(bucket.machAmounts);
      return {
        divisionId,
        divisionLabel: DIVISION_RECAP_LABELS[divisionId] ?? divisionId,
        employeeCount: bucket.employees.size,
        dailyStandardAmount,
        dailyMachineAmount,
        totalDailyAmount: addMoney(dailyStandardAmount, dailyMachineAmount),
        pendingValidationCount: bucket.pendingCount,
      };
    },
  );

  // Populate computed totals on period header
  const totalDailyStandardAmount = sumMoney(
    summaries.map((s) => s.dailyStandardAmount),
  );
  const totalDailyMachineAmount = sumMoney(
    summaries.map((s) => s.dailyMachineAmount),
  );
  const totalPieceworkGrossValue = sumMoney(
    pieceworkBatches.map((b) => b.totalProductionValue),
  );
  const totalPieceworkAllocatedAmount = sumMoney(
    summaries.map((s) => s.pieceworkAllocatedAmount),
  );
  const totalAdjustmentAmount = sumMoney(
    summaries.map((s) => s.adjustmentAmount),
  );
  const totalConfirmedPay = sumMoney(summaries.map((s) => s.totalConfirmedPay));
  const pendingValidationCount = summaries.reduce(
    (sum, s) => sum + s.pendingValidationCount,
    0,
  );

  const enrichedPeriod: PayrollPeriod = {
    ...period,
    activeEmployeeCount: summaries.length,
    totalDailyStandardAmount,
    totalDailyMachineAmount,
    totalDailyAmount: addMoney(totalDailyStandardAmount, totalDailyMachineAmount),
    totalPieceworkGrossValue,
    totalPieceworkAllocatedAmount,
    totalAdjustmentAmount,
    totalConfirmedPay,
    pendingValidationCount,
  };

  const warnings: PayrollCalculationWarning[] = unapprovedReportsRes.rows.map(
    (rep) => ({
      code: "unapproved_tapioca_report",
      severity: "warning",
      workDate: rep.report_date,
      reportNumber: rep.report_number,
      message: `Laporan Tapioka ${rep.report_number} (${rep.report_date}) masih berstatus '${rep.status}' dan belum masuk perhitungan Borongan Kanji.`,
    }),
  );

  const attendanceRoutesByEmployee = buildPayrollWorkSummariesFromAttendance(
    attendanceRes.rows,
  );

  return {
    period: enrichedPeriod,
    summaries,
    dailyEntries,
    pieceworkBatches,
    divisionRecap,
    adjustments,
    warnings,
    attendanceRoutesByEmployee,
  };
}

export async function getPayrollEmployeeDetail(
  periodId: string,
  employeeId: string,
): Promise<PayrollEmployeeDetailResponse> {
  const [periodRes, empRes, summaryRes, dailyRes, batchRowsRes, adjRes] =
    await Promise.all([
      query<PeriodRow>(`select * from public.payroll_periods where id = $1`, [
        periodId,
      ]),
      query<EmployeeRow>(
        `select * from public.operations_employees where employee_id = $1`,
        [employeeId],
      ),
      query<EmployeeSummaryRow>(
        `select s.*, e.full_name as employee_name, e.barcode as employee_barcode, e.role as employee_role
         from public.payroll_employee_summaries s
         join public.operations_employees e on e.employee_id = s.employee_id
         where s.period_id = $1 and s.employee_id = $2`,
        [periodId, employeeId],
      ),
      query<DailyEntryRow>(
        `select d.*, e.full_name as employee_name, e.barcode as employee_barcode
         from public.payroll_daily_entries d
         join public.operations_employees e on e.employee_id = d.employee_id
         where d.period_id = $1 and d.employee_id = $2
         order by d.work_date asc, d.check_in_at asc`,
        [periodId, employeeId],
      ),
      query<PieceworkBatchRow>(
        `select distinct b.*, r.report_number as source_report_number
         from public.payroll_piecework_batches b
         join public.payroll_piecework_participants p on p.batch_id = b.id
         left join public.operations_reports r on r.id = b.source_report_id
         where b.period_id = $1 and p.employee_id = $2
         order by b.work_date asc`,
        [periodId, employeeId],
      ),
      query<AdjustmentRow>(
        `select a.*, e.full_name as employee_name
         from public.payroll_adjustments a
         join public.operations_employees e on e.employee_id = a.employee_id
         where a.period_id = $1 and a.employee_id = $2
         order by a.created_at desc`,
        [periodId, employeeId],
      ),
    ]);

  if (periodRes.rows.length === 0) {
    throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
  }
  if (empRes.rows.length === 0) {
    throw new PayrollDomainError("Karyawan tidak ditemukan.", 404);
  }

  const batchIds = batchRowsRes.rows.map((b) => b.id);
  const participantsByBatch = new Map<string, PayrollPieceworkParticipant[]>();

  if (batchIds.length > 0) {
    const partRes = await query<PieceworkParticipantRow>(
      `select p.*, e.full_name as employee_name, e.barcode as employee_barcode
       from public.payroll_piecework_participants p
       join public.operations_employees e on e.employee_id = p.employee_id
       where p.batch_id = any($1::uuid[])
       order by e.employee_id asc`,
      [batchIds],
    );
    for (const row of partRes.rows) {
      const mapped = mapPieceworkParticipant(row);
      const list = participantsByBatch.get(mapped.batchId) ?? [];
      list.push(mapped);
      participantsByBatch.set(mapped.batchId, list);
    }
  }

  const pieceworkBatches: PayrollPieceworkBatch[] = batchRowsRes.rows.map(
    (row) => ({
      id: row.id,
      periodId: row.period_id,
      workDate: row.work_date,
      payrollScheme: row.payroll_scheme,
      sourceType: row.source_type,
      sourceReportId: row.source_report_id,
      sourceReportNumber: row.source_report_number ?? null,
      productVariant: row.product_variant,
      productLabel: row.product_label,
      outputQuantity: Number(row.output_quantity),
      outputUnit: row.output_unit,
      rateConfigId: row.rate_config_id,
      rateSnapshot: row.rate_snapshot !== null ? Number(row.rate_snapshot) : null,
      totalProductionValue: Number(row.total_production_value),
      allocationStatus: row.allocation_status,
      allocationRuleCode: row.allocation_rule_code,
      validationNote: row.validation_note,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      participants: participantsByBatch.get(row.id) ?? [],
    }),
  );

  const mappedPeriod = mapPeriod(periodRes.rows[0]);
  const empAttendanceRes = await query<AttendanceRow>(
    `select * from public.operations_attendance_records
     where employee_id = $1
       and work_date between $2 and $3
     order by work_date asc, coalesce(check_in_at, scanned_at) asc`,
    [employeeId, mappedPeriod.startDate, mappedPeriod.endDate],
  );
  const workSummaries = buildPayrollWorkSummariesFromAttendance(
    empAttendanceRes.rows,
  );

  const emp = mapEmployeeRow(empRes.rows[0]);
  return {
    period: mappedPeriod,
    employee: {
      id: emp.id,
      barcode: emp.barcode,
      name: emp.name,
      role: emp.role,
    },
    summary: summaryRes.rows[0] ? mapEmployeeSummary(summaryRes.rows[0]) : null,
    dailyEntries: dailyRes.rows.map(mapDailyEntry),
    pieceworkBatches,
    adjustments: adjRes.rows.map(mapAdjustment),
    workSummary: workSummaries[employeeId] ?? null,
  };
}

// -----------------------------------------------------------------------------
// Manual Verified Piecework Batch (e.g. Kayu Manis per dus)
// -----------------------------------------------------------------------------

export async function createManualPieceworkBatch(
  payload: CreateManualPieceworkPayload,
  actor: PayrollActor,
): Promise<PayrollPieceworkBatch> {
  return withTransaction(async (client) => {
    const periodRes = await client.query<PeriodRow>(
      `select * from public.payroll_periods where id = $1 for update`,
      [payload.periodId],
    );
    if (periodRes.rows.length === 0) {
      throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
    }
    const period = mapPeriod(periodRes.rows[0]);
    if (period.isLocked || period.status === "approved" || period.status === "paid") {
      throw new PayrollDomainError(
        "Periode sudah terkunci. Tidak dapat menambah batch borongan baru.",
        409,
      );
    }
    if (payload.workDate < period.startDate || payload.workDate > period.endDate) {
      throw new PayrollDomainError(
        `Tanggal produksi harus berada dalam rentang periode (${period.startDate} s/d ${period.endDate}).`,
        400,
      );
    }

    const ratesRes = await client.query<RateConfigRow>(
      `select * from public.payroll_rate_configs order by effective_from desc`,
    );
    const rate = resolveEffectiveRate(ratesRes.rows.map(mapRateConfig), {
      rateCategory: payload.payrollScheme,
      workDate: payload.workDate,
      productVariant: payload.productVariant,
    });

    const totalProductionValue = rate
      ? multiplyQuantityByRate(payload.outputQuantity, rate.rateAmount)
      : 0;

    const strategy = resolvePieceworkAllocationStrategy();
    const allocation = strategy.allocate({
      totalProductionValue,
      hasValidRate: Boolean(rate),
      participants: payload.participantEmployeeIds.map((employeeId) => ({
        employeeId,
        attendanceRecordId: null,
        workRole:
          payload.payrollScheme === "piecework_cinnamon"
            ? "Borongan Kayu Manis"
            : "Borongan Kanji",
        workDurationMinutes: null,
      })),
    });

    const insertedBatch = await client.query<PieceworkBatchRow>(
      `insert into public.payroll_piecework_batches (
         period_id, work_date, payroll_scheme, source_type, source_report_id,
         product_variant, product_label, output_quantity, output_unit,
         rate_config_id, rate_snapshot, total_production_value,
         allocation_status, allocation_rule_code, validation_note, created_by
       ) values (
         $1, $2, $3, 'manual_verified', null,
         $4, $5, $6, $7,
         $8, $9, $10,
         $11, $12, $13, $14
       ) returning *`,
      [
        payload.periodId,
        payload.workDate,
        payload.payrollScheme,
        payload.productVariant,
        payload.productLabel,
        payload.outputQuantity,
        payload.outputUnit,
        rate?.id ?? null,
        rate?.rateAmount ?? null,
        totalProductionValue,
        allocation.allocationStatus,
        allocation.allocationRuleCode,
        allocation.validationNote,
        actor.label,
      ],
    );

    const batchRow = insertedBatch.rows[0];
    const participants: PayrollPieceworkParticipant[] = [];

    for (const participant of allocation.participants) {
      const partRes = await client.query<PieceworkParticipantRow>(
        `insert into public.payroll_piecework_participants (
           batch_id, employee_id, attendance_record_id, work_role,
           work_duration_minutes, weight_factor, allocated_amount, status
         ) values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning *`,
        [
          batchRow.id,
          participant.employeeId,
          participant.attendanceRecordId,
          participant.workRole,
          participant.workDurationMinutes,
          participant.weightFactor,
          participant.allocatedAmount,
          participant.status,
        ],
      );
      participants.push(mapPieceworkParticipant(partRes.rows[0]));
    }

    await insertAuditLog(client, {
      entityType: "payroll_piecework_batch",
      entityId: batchRow.id,
      action: "manual_piecework_created",
      actor,
      beforeSnapshot: null,
      afterSnapshot: {
        periodId: payload.periodId,
        workDate: payload.workDate,
        payrollScheme: payload.payrollScheme,
        productVariant: payload.productVariant,
        outputQuantity: payload.outputQuantity,
        rateSnapshot: rate?.rateAmount ?? null,
        totalProductionValue,
        participantCount: participants.length,
      },
      reason: `Input batch borongan terverifikasi (${payload.productLabel})`,
    });

    return {
      id: batchRow.id,
      periodId: batchRow.period_id,
      workDate: batchRow.work_date,
      payrollScheme: batchRow.payroll_scheme,
      sourceType: batchRow.source_type,
      sourceReportId: batchRow.source_report_id,
      productVariant: batchRow.product_variant,
      productLabel: batchRow.product_label,
      outputQuantity: Number(batchRow.output_quantity),
      outputUnit: batchRow.output_unit,
      rateConfigId: batchRow.rate_config_id,
      rateSnapshot:
        batchRow.rate_snapshot !== null ? Number(batchRow.rate_snapshot) : null,
      totalProductionValue: Number(batchRow.total_production_value),
      allocationStatus: batchRow.allocation_status,
      allocationRuleCode: batchRow.allocation_rule_code,
      validationNote: batchRow.validation_note,
      createdBy: batchRow.created_by,
      createdAt: batchRow.created_at,
      updatedAt: batchRow.updated_at,
      participants,
    };
  });
}

export async function deleteManualPieceworkBatch(
  batchId: string,
  actor: PayrollActor,
): Promise<void> {
  return withTransaction(async (client) => {
    const batchRes = await client.query<
      PieceworkBatchRow & { period_locked: boolean; period_status: PayrollPeriodStatus }
    >(
      `select b.*, p.is_locked as period_locked, p.status as period_status
       from public.payroll_piecework_batches b
       join public.payroll_periods p on p.id = b.period_id
       where b.id = $1 for update`,
      [batchId],
    );
    if (batchRes.rows.length === 0) {
      throw new PayrollDomainError("Batch borongan tidak ditemukan.", 404);
    }
    const row = batchRes.rows[0];
    if (row.source_type !== "manual_verified") {
      throw new PayrollDomainError(
        "Batch borongan dari laporan produksi otomatis tidak dapat dihapus manual.",
        400,
      );
    }
    if (
      row.period_locked ||
      row.period_status === "approved" ||
      row.period_status === "paid"
    ) {
      throw new PayrollDomainError(
        "Periode sudah terkunci. Batch tidak dapat dihapus.",
        409,
      );
    }

    await client.query(
      `delete from public.payroll_piecework_batches where id = $1`,
      [batchId],
    );

    await insertAuditLog(client, {
      entityType: "payroll_piecework_batch",
      entityId: batchId,
      action: "manual_piecework_deleted",
      actor,
      beforeSnapshot: {
        periodId: row.period_id,
        workDate: row.work_date,
        productLabel: row.product_label,
        outputQuantity: Number(row.output_quantity),
        totalProductionValue: Number(row.total_production_value),
      },
      afterSnapshot: null,
      reason: "Penghapusan batch borongan manual sebelum persetujuan",
    });
  });
}

// -----------------------------------------------------------------------------
// Workflow Approval, Locking, & Post-Approval Adjustments
// -----------------------------------------------------------------------------

export async function transitionPayrollPeriodStatus(
  periodId: string,
  payload: TransitionPeriodStatusPayload,
  actor: PayrollActor,
): Promise<PayrollPeriod> {
  return withTransaction(async (client) => {
    const periodRes = await client.query<PeriodRow>(
      `select * from public.payroll_periods where id = $1 for update`,
      [periodId],
    );
    if (periodRes.rows.length === 0) {
      throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
    }
    const current = mapPeriod(periodRes.rows[0]);

    if (current.status === "paid") {
      throw new PayrollDomainError(
        "Periode yang sudah dibayarkan bersifat permanen (immutable). Gunakan fitur Koreksi (Adjustment) bila diperlukan penyesuaian.",
        409,
      );
    }

    const { targetStatus, reason } = payload;

    // Validate workflow state machine & role authority
    if (targetStatus === "reviewed") {
      if (current.status !== "calculated" && current.status !== "revision_requested") {
        throw new PayrollDomainError(
          "Periode harus dihitung terlebih dahulu sebelum diajukan sebagai Diperiksa HRD.",
          400,
        );
      }
    } else if (targetStatus === "approved") {
      if (!PAYROLL_APPROVE_ROLES.includes(actor.role)) {
        throw new PayrollDomainError(
          "Hanya Manajer atau Developer yang berwenang menyetujui periode penggajian.",
          403,
        );
      }
      if (current.status !== "reviewed") {
        throw new PayrollDomainError(
          "Periode harus berstatus 'Diperiksa HRD' sebelum dapat disetujui Manajer.",
          400,
        );
      }
    } else if (targetStatus === "revision_requested") {
      if (!PAYROLL_APPROVE_ROLES.includes(actor.role)) {
        throw new PayrollDomainError(
          "Hanya Manajer atau Developer yang berwenang mengembalikan periode untuk revisi.",
          403,
        );
      }
      if (current.status !== "reviewed" && current.status !== "calculated") {
        throw new PayrollDomainError(
          "Hanya periode berstatus Terhitung atau Diperiksa HRD yang dapat dikembalikan untuk revisi.",
          400,
        );
      }
    } else if (targetStatus === "paid") {
      if (current.status !== "approved") {
        throw new PayrollDomainError(
          "Pembayaran hanya dapat diproses setelah periode disetujui Manajer.",
          400,
        );
      }
    }

    let updatedRes;
    if (targetStatus === "reviewed") {
      updatedRes = await client.query<PeriodRow>(
        `update public.payroll_periods
         set status = 'reviewed', reviewed_at = now(), reviewed_by = $2, updated_at = now()
         where id = $1 returning *`,
        [periodId, actor.label],
      );
    } else if (targetStatus === "approved") {
      updatedRes = await client.query<PeriodRow>(
        `update public.payroll_periods
         set status = 'approved', is_locked = true, approved_at = now(), approved_by = $2, updated_at = now()
         where id = $1 returning *`,
        [periodId, actor.label],
      );
    } else if (targetStatus === "paid") {
      updatedRes = await client.query<PeriodRow>(
        `update public.payroll_periods
         set status = 'paid', is_locked = true, paid_at = now(), paid_by = $2, updated_at = now()
         where id = $1 returning *`,
        [periodId, actor.label],
      );
    } else {
      updatedRes = await client.query<PeriodRow>(
        `update public.payroll_periods
         set status = 'revision_requested', is_locked = false, notes = coalesce($2, notes), updated_at = now()
         where id = $1 returning *`,
        [periodId, reason],
      );
    }

    const updated = mapPeriod(updatedRes.rows[0]);

    await insertAuditLog(client, {
      entityType: "payroll_period",
      entityId: periodId,
      action: `period_status_${targetStatus}`,
      actor,
      beforeSnapshot: { status: current.status, isLocked: current.isLocked },
      afterSnapshot: { status: updated.status, isLocked: updated.isLocked },
      reason,
    });

    return updated;
  });
}

export async function createPayrollAdjustment(
  payload: CreateAdjustmentPayload,
  actor: PayrollActor,
): Promise<PayrollAdjustment> {
  return withTransaction(async (client) => {
    const periodRes = await client.query<PeriodRow>(
      `select * from public.payroll_periods where id = $1`,
      [payload.periodId],
    );
    if (periodRes.rows.length === 0) {
      throw new PayrollDomainError("Periode penggajian tidak ditemukan.", 404);
    }

    // Manager/Developer adjustments can be immediately approved; HRD proposals wait for manager approval
    const autoApprove = PAYROLL_APPROVE_ROLES.includes(actor.role);
    const status = autoApprove ? "approved" : "proposed";

    const inserted = await client.query<AdjustmentRow>(
      `insert into public.payroll_adjustments (
         period_id, employee_id, adjustment_type, amount, reason, status,
         created_by_role, created_by_label,
         approved_by_role, approved_by_label, approved_at
       ) values (
         $1, $2, $3, $4, $5, $6,
         $7, $8,
         $9, $10, $11
       ) returning *`,
      [
        payload.periodId,
        payload.employeeId,
        payload.adjustmentType,
        payload.amount,
        payload.reason,
        status,
        actor.role,
        actor.label,
        autoApprove ? actor.role : null,
        autoApprove ? actor.label : null,
        autoApprove ? new Date().toISOString() : null,
      ],
    );

    const adj = mapAdjustment(inserted.rows[0]);

    if (autoApprove) {
      const signedDelta =
        payload.adjustmentType === "deduction" ? -payload.amount : payload.amount;
      await client.query(
        `update public.payroll_employee_summaries
         set adjustment_amount = adjustment_amount + $3,
             total_confirmed_pay = total_confirmed_pay + $3,
             updated_at = now()
         where period_id = $1 and employee_id = $2`,
        [payload.periodId, payload.employeeId, signedDelta],
      );
    }

    await insertAuditLog(client, {
      entityType: "payroll_adjustment",
      entityId: adj.id,
      action: autoApprove ? "adjustment_created_approved" : "adjustment_proposed",
      actor,
      beforeSnapshot: null,
      afterSnapshot: {
        periodId: adj.periodId,
        employeeId: adj.employeeId,
        adjustmentType: adj.adjustmentType,
        amount: adj.amount,
        status: adj.status,
      },
      reason: adj.reason,
    });

    return adj;
  });
}

export async function listPayrollAuditLogs(limit = 150): Promise<PayrollAuditLog[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 300);
  const res = await query<AuditLogRow>(
    `select * from public.payroll_audit_logs
     order by created_at desc
     limit $1`,
    [safeLimit],
  );
  return res.rows.map(mapAuditLog);
}

// -----------------------------------------------------------------------------
// Live Payroll Estimation (Today Default / Arbitrary Date Range — Read-Only)
// -----------------------------------------------------------------------------

export function getTodayWorkDateWita(referenceDate: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);
}

function countInclusiveDays(startDate: string, endDate: string): number {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return 1;
  }
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export async function getLivePayrollEstimate(params: {
  startDate: string;
  endDate: string;
}): Promise<PayrollLiveEstimateResponse> {
  const { startDate, endDate } = params;
  const todayDate = getTodayWorkDateWita();

  const [
    employeesRes,
    attendanceRes,
    reportsRes,
    ratesRes,
    rulesRes,
    manualBatchesRes,
  ] = await Promise.all([
    query<EmployeeRow>(
      `select * from public.operations_employees
       where coalesce(is_test_record, false) = false
       order by employee_id asc`,
    ),
    query<AttendanceRow>(
      `select * from public.operations_attendance_records
       where work_date between $1 and $2
       order by work_date asc, coalesce(check_in_at, scanned_at) asc`,
      [startDate, endDate],
    ),
    query<OperationsReportRow>(
      `select * from public.operations_reports
       where report_date between $1 and $2
       order by report_date asc, created_at asc`,
      [startDate, endDate],
    ),
    query<RateConfigRow>(
      `select * from public.payroll_rate_configs order by effective_from desc`,
    ),
    query<ActivityRuleRow>(
      `select * from public.payroll_activity_rules order by priority asc, rule_code asc`,
    ),
    query<PieceworkBatchRow & { participant_ids: string[] | null }>(
      `select
         b.*,
         coalesce(
           array_agg(p.employee_id) filter (where p.employee_id is not null),
           array[]::text[]
         ) as participant_ids
       from public.payroll_piecework_batches b
       left join public.payroll_piecework_participants p on p.batch_id = b.id
       where b.source_type = 'manual_verified'
         and b.work_date between $1 and $2
       group by b.id`,
      [startDate, endDate],
    ),
  ]);

  const employees = employeesRes.rows.map(mapEmployeeRow);
  const attendanceRecords = attendanceRes.rows.map(mapAttendanceRow);
  const operationsReports = reportsRes.rows.map(mapOperationsReportRow);
  const rateConfigs = ratesRes.rows.map(mapRateConfig);
  const activityRules = rulesRes.rows.map(mapActivityRule);

  const manualInputs: ManualPieceworkBatchInput[] = manualBatchesRes.rows.map(
    (row) => ({
      id: row.id,
      workDate: row.work_date,
      payrollScheme: row.payroll_scheme,
      productVariant: row.product_variant,
      productLabel: row.product_label,
      outputQuantity: Number(row.output_quantity),
      outputUnit: row.output_unit,
      participantEmployeeIds: Array.isArray(row.participant_ids)
        ? row.participant_ids
        : [],
      createdBy: row.created_by,
    }),
  );

  const calc = calculatePayrollPeriod({
    startDate,
    endDate,
    employees,
    attendanceRecords,
    operationsReports,
    manualPieceworkBatches: manualInputs,
    rateConfigs,
    activityRules,
    calculatedBy: "Estimasi Live",
    includeOngoingAttendanceEstimate: true,
  });

  const workSummaries = buildPayrollWorkSummariesFromAttendance(attendanceRes.rows);
  const summaryByEmployee = new Map(
    calc.employeeSummaries.map((item) => [item.employeeId, item]),
  );

  const ongoingCountByEmployee = new Map<string, number>();
  const validationReasonsByEmployee = new Map<string, Set<string>>();
  const excludedNotesByEmployee = new Map<string, Set<string>>();

  for (const warning of calc.warnings) {
    if (warning.code === "male_cleaning_excluded" && warning.employeeId) {
      const notes =
        excludedNotesByEmployee.get(warning.employeeId) ?? new Set<string>();
      notes.add("Laki-laki pada posisi Kebersihan — gaji tidak dihitung.");
      excludedNotesByEmployee.set(warning.employeeId, notes);
    }
  }

  for (const entry of calc.dailyEntries) {
    if (entry.isOngoingEstimate) {
      ongoingCountByEmployee.set(
        entry.employeeId,
        (ongoingCountByEmployee.get(entry.employeeId) ?? 0) + 1,
      );
    }
    if (
      entry.validationStatus !== "valid" &&
      entry.validationStatus !== "same_day_secondary_segment" &&
      entry.validationNote
    ) {
      const reasons =
        validationReasonsByEmployee.get(entry.employeeId) ?? new Set<string>();
      reasons.add(entry.validationNote);
      validationReasonsByEmployee.set(entry.employeeId, reasons);
    }
  }

  for (const batch of calc.pieceworkBatches) {
    if (!batch.validationNote) continue;
    for (const participant of batch.participants) {
      if (participant.status !== "allocated") {
        const reasons =
          validationReasonsByEmployee.get(participant.employeeId) ?? new Set<string>();
        reasons.add(batch.validationNote);
        validationReasonsByEmployee.set(participant.employeeId, reasons);
      }
    }
  }

  const employeeEstimates: PayrollLiveEmployeeEstimate[] = employees.map((emp) => {
    const summary = summaryByEmployee.get(emp.id);
    const work = workSummaries[emp.id];
    const dailyRoutes = work?.dailyRoutes ?? [];
    const actualJobs = work?.actualJobs ?? [];
    const totalTransferCount = work?.totalTransferCount ?? 0;
    const ongoingShiftCount = ongoingCountByEmployee.get(emp.id) ?? 0;
    const validationReasons = Array.from(
      validationReasonsByEmployee.get(emp.id) ?? [],
    );
    const excludedNotes = Array.from(excludedNotesByEmployee.get(emp.id) ?? []);

    const hasAttendance = dailyRoutes.length > 0;
    const hasActivity = Boolean(summary) || hasAttendance;

    let status: PayrollLiveEmployeeStatus = "no_activity";
    if (summary && summary.pendingValidationCount > 0) {
      status = "pending_validation";
    } else if (ongoingShiftCount > 0) {
      status = "ongoing_estimate";
    } else if (summary) {
      status = "ready";
    } else if (excludedNotes.length > 0) {
      status = "non_payable";
    } else if (hasAttendance) {
      status = "morning_only";
    }

    const displayReasons =
      validationReasons.length > 0 ? validationReasons : excludedNotes;

    return {
      employeeId: emp.id,
      employeeName: emp.name,
      employeeBarcode: emp.barcode,
      employeeRole: emp.role,
      actualJobs,
      dailyRoutes,
      totalTransferCount,
      dailyStandardDays: summary?.dailyStandardDays ?? 0,
      dailyStandardAmount: summary?.dailyStandardAmount ?? 0,
      dailyMachineDays: summary?.dailyMachineDays ?? 0,
      dailyMachineAmount: summary?.dailyMachineAmount ?? 0,
      pieceworkBatchCount: summary?.pieceworkBatchCount ?? 0,
      pieceworkAllocatedAmount: summary?.pieceworkAllocatedAmount ?? 0,
      estimatedTotalPay: summary?.totalConfirmedPay ?? 0,
      ongoingShiftCount,
      pendingValidationCount: summary?.pendingValidationCount ?? 0,
      validationReasons: displayReasons,
      hasActivity,
      status,
    };
  });

  employeeEstimates.sort((a, b) => {
    if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
    if (b.estimatedTotalPay !== a.estimatedTotalPay) {
      return b.estimatedTotalPay - a.estimatedTotalPay;
    }
    return a.employeeName.localeCompare(b.employeeName, "id-ID");
  });

  const dailyStandardAmount = sumMoney(
    employeeEstimates.map((e) => e.dailyStandardAmount),
  );
  const dailyMachineAmount = sumMoney(
    employeeEstimates.map((e) => e.dailyMachineAmount),
  );
  const totalDailyAmount = addMoney(dailyStandardAmount, dailyMachineAmount);
  const pieceworkGrossValue = sumMoney(
    calc.pieceworkBatches.map((b) => b.totalProductionValue),
  );
  const pieceworkAllocatedAmount = sumHighPrecisionMoney(
    employeeEstimates.map((e) => e.pieceworkAllocatedAmount),
  );
  const estimatedTotalPay = sumMoney(
    employeeEstimates.map((e) => e.estimatedTotalPay),
  );
  const activeEmployeeCount = employeeEstimates.filter((e) => e.hasActivity).length;
  const ongoingShiftCount = employeeEstimates.reduce(
    (sum, e) => sum + e.ongoingShiftCount,
    0,
  );
  const pendingValidationCount = employeeEstimates.reduce(
    (sum, e) => sum + e.pendingValidationCount,
    0,
  );

  return {
    startDate,
    endDate,
    todayDate,
    generatedAt: new Date().toISOString(),
    isTodayOnly: startDate === todayDate && endDate === todayDate,
    dayCount: countInclusiveDays(startDate, endDate),
    employees: employeeEstimates,
    totals: {
      activeEmployeeCount,
      dailyStandardAmount,
      dailyMachineAmount,
      totalDailyAmount,
      pieceworkGrossValue,
      pieceworkAllocatedAmount,
      estimatedTotalPay,
      ongoingShiftCount,
      pendingValidationCount,
    },
    warnings: calc.warnings,
  };
}
