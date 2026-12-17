import "server-only";

import type { PoolClient, QueryResultRow } from "pg";
import { mapEmployeeRow } from "@/lib/operationsMappers";
import { NfcDomainError, type NfcActor } from "@/lib/nfc/apiAccess";
import type {
  NfcCardCategory,
  NfcCardEventRecord,
  NfcCardEventType,
  NfcCardRecord,
  NfcCardStatus,
  NfcReaderDeviceRecord,
  NfcReaderProtocol,
} from "@/lib/nfc/types";
import type {
  RecordNfcEventPayload,
  RegisterNfcCardPayload,
  UpdateNfcCardPayload,
  UpsertNfcReaderPayload,
} from "@/lib/nfc/validation";
import type { EmployeeRow } from "@/lib/postgres/database.types";
import { getDatabasePool, query } from "@/lib/postgres/db";

interface NfcCardRow extends QueryResultRow {
  id: string;
  card_uid: string;
  employee_id: string | null;
  employee_name?: string | null;
  employee_barcode?: string | null;
  employee_role?: string | null;
  display_name: string;
  card_category: NfcCardCategory;
  card_type: string;
  memory_bytes: number | null;
  memory_verified: boolean;
  physical_write_synced: boolean;
  status: NfcCardStatus;
  description: string | null;
  registered_at: string;
  registered_by_role: string;
  registered_by_label: string;
  updated_at: string;
  updated_by_label: string;
}

interface NfcEventRow extends QueryResultRow {
  id: string;
  card_id: string | null;
  card_uid: string | null;
  employee_id: string | null;
  employee_name?: string | null;
  reader_device_id: string | null;
  reader_name?: string | null;
  event_type: NfcCardEventType;
  source_mode: "simulation" | "hardware";
  summary: string;
  metadata: Record<string, unknown>;
  actor_role: string;
  actor_label: string;
  created_at: string;
}

interface NfcReaderRow extends QueryResultRow {
  id: string;
  device_fingerprint: string;
  device_name: string;
  vendor_id: string | null;
  product_id: string | null;
  protocol: NfcReaderProtocol;
  is_verified_compatible: boolean;
  notes: string | null;
  last_seen_at: string;
  created_at: string;
}

function mapCardRow(row: NfcCardRow): NfcCardRecord {
  return {
    id: row.id,
    cardUid: row.card_uid,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? null,
    employeeBarcode: row.employee_barcode ?? null,
    employeeRole: row.employee_role ?? null,
    displayName: row.display_name,
    cardCategory: row.card_category,
    cardType: row.card_type,
    memoryBytes: row.memory_bytes !== null ? Number(row.memory_bytes) : null,
    memoryVerified: Boolean(row.memory_verified),
    physicalWriteSynced: Boolean(row.physical_write_synced),
    status: row.status,
    description: row.description,
    registeredAt: row.registered_at,
    registeredByRole: row.registered_by_role,
    registeredByLabel: row.registered_by_label,
    updatedAt: row.updated_at,
    updatedByLabel: row.updated_by_label,
  };
}

function mapEventRow(row: NfcEventRow): NfcCardEventRecord {
  return {
    id: row.id,
    cardId: row.card_id,
    cardUid: row.card_uid,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? null,
    readerDeviceId: row.reader_device_id,
    readerName: row.reader_name ?? null,
    eventType: row.event_type,
    sourceMode: row.source_mode,
    summary: row.summary,
    metadata: row.metadata ?? {},
    actorRole: row.actor_role,
    actorLabel: row.actor_label,
    createdAt: row.created_at,
  };
}

function mapReaderRow(row: NfcReaderRow): NfcReaderDeviceRecord {
  return {
    id: row.id,
    deviceFingerprint: row.device_fingerprint,
    deviceName: row.device_name,
    vendorId: row.vendor_id,
    productId: row.product_id,
    protocol: row.protocol,
    isVerifiedCompatible: Boolean(row.is_verified_compatible),
    notes: row.notes,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
  };
}

async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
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

export async function listNfcStudioOverview() {
  const [cardsRes, eventsRes, readersRes, employeesRes] = await Promise.all([
    query<NfcCardRow>(
      `select
         c.*,
         e.full_name as employee_name,
         e.barcode as employee_barcode,
         e.role as employee_role
       from public.nfc_cards c
       left join public.operations_employees e
         on e.employee_id = c.employee_id
       order by c.registered_at desc`,
    ),
    query<NfcEventRow>(
      `select
         ev.*,
         e.full_name as employee_name,
         r.device_name as reader_name
       from public.nfc_card_events ev
       left join public.operations_employees e
         on e.employee_id = ev.employee_id
       left join public.nfc_reader_devices r
         on r.id = ev.reader_device_id
       order by ev.created_at desc
       limit 120`,
    ),
    query<NfcReaderRow>(
      `select * from public.nfc_reader_devices
       order by last_seen_at desc
       limit 30`,
    ),
    query<EmployeeRow>(
      `select * from public.operations_employees
       where is_test_record = false
       order by employee_id asc`,
    ),
  ]);

  return {
    cards: cardsRes.rows.map(mapCardRow),
    events: eventsRes.rows.map(mapEventRow),
    readers: readersRes.rows.map(mapReaderRow),
    employees: employeesRes.rows.map(mapEmployeeRow),
  };
}

export async function getNfcCardById(cardId: string): Promise<NfcCardRecord> {
  const res = await query<NfcCardRow>(
    `select
       c.*,
       e.full_name as employee_name,
       e.barcode as employee_barcode,
       e.role as employee_role
     from public.nfc_cards c
     left join public.operations_employees e
       on e.employee_id = c.employee_id
     where c.id = $1`,
    [cardId],
  );
  if (res.rows.length === 0) {
    throw new NfcDomainError("Kartu NFC tidak ditemukan.", 404);
  }
  return mapCardRow(res.rows[0]);
}

export async function registerNfcCard(
  payload: RegisterNfcCardPayload,
  actor: NfcActor,
): Promise<NfcCardRecord> {
  return withTransaction(async (client) => {
    if (payload.employeeId) {
      const empRes = await client.query<{
        employee_id: string;
        is_test_record: boolean;
      }>(
        `select employee_id, is_test_record from public.operations_employees where employee_id = $1`,
        [payload.employeeId],
      );
      if (empRes.rows.length === 0) {
        throw new NfcDomainError(
          `Pegawai ${payload.employeeId} tidak ditemukan di master pegawai.`,
          404,
        );
      }
      if (empRes.rows[0].is_test_record && payload.cardCategory !== "test_card") {
        throw new NfcDomainError(
          "Pegawai uji coba hanya dapat diasosiasikan dengan kategori 'Kartu Uji Coba'.",
          400,
        );
      }
    }

    const insertedRes = await client.query<NfcCardRow>(
      `insert into public.nfc_cards (
         card_uid, employee_id, display_name, card_category, card_type,
         memory_bytes, memory_verified, physical_write_synced, status,
         description, registered_by_role, registered_by_label, updated_by_label
       ) values (
         $1, $2, $3, $4, $5,
         $6, $7, false, $8,
         $9, $10, $11, $11
       ) returning *`,
      [
        payload.cardUid,
        payload.employeeId,
        payload.displayName,
        payload.cardCategory,
        payload.cardType,
        payload.memoryBytes,
        payload.memoryVerified,
        payload.status,
        payload.description,
        actor.role,
        actor.label,
      ],
    );

    const card = mapCardRow(insertedRes.rows[0]);

    await client.query(
      `insert into public.nfc_card_events (
         card_id, card_uid, employee_id, event_type, source_mode,
         summary, metadata, actor_role, actor_label
       ) values ($1, $2, $3, 'register', $4, $5, $6::jsonb, $7, $8)`,
      [
        card.id,
        card.cardUid,
        card.employeeId,
        payload.sourceMode,
        `Registrasi kartu ${card.displayName} (UID ${card.cardUid})${card.employeeId ? ` untuk ${card.employeeId}` : ""}. Konfigurasi tersimpan di database (belum ditulis ke memori fisik kartu).`,
        JSON.stringify({
          cardCategory: card.cardCategory,
          cardType: card.cardType,
          status: card.status,
          physicalWriteSynced: false,
        }),
        actor.role,
        actor.label,
      ],
    );

    return card;
  });
}

export async function updateNfcCard(
  cardId: string,
  payload: UpdateNfcCardPayload,
  actor: NfcActor,
): Promise<NfcCardRecord> {
  return withTransaction(async (client) => {
    const existingRes = await client.query<NfcCardRow>(
      `select * from public.nfc_cards where id = $1 for update`,
      [cardId],
    );
    if (existingRes.rows.length === 0) {
      throw new NfcDomainError("Kartu NFC tidak ditemukan.", 404);
    }
    const before = mapCardRow(existingRes.rows[0]);

    const nextDisplayName = payload.displayName ?? before.displayName;
    const nextEmployeeId =
      payload.employeeId !== undefined ? payload.employeeId : before.employeeId;
    const nextCategory = payload.cardCategory ?? before.cardCategory;
    const nextStatus = payload.status ?? before.status;
    const nextDescription =
      payload.description !== undefined ? payload.description : before.description;

    if (nextEmployeeId) {
      const empRes = await client.query<{ employee_id: string }>(
        `select employee_id from public.operations_employees where employee_id = $1`,
        [nextEmployeeId],
      );
      if (empRes.rows.length === 0) {
        throw new NfcDomainError(
          `Pegawai ${nextEmployeeId} tidak ditemukan di master pegawai.`,
          404,
        );
      }
    }

    const updatedRes = await client.query<NfcCardRow>(
      `update public.nfc_cards
       set display_name = $2,
           employee_id = $3,
           card_category = $4,
           status = $5,
           description = $6,
           physical_write_synced = false,
           updated_at = now(),
           updated_by_label = $7
       where id = $1
       returning *`,
      [
        cardId,
        nextDisplayName,
        nextEmployeeId,
        nextCategory,
        nextStatus,
        nextDescription,
        actor.label,
      ],
    );
    const after = mapCardRow(updatedRes.rows[0]);

    const eventType: NfcCardEventType =
      nextStatus !== before.status
        ? "status_change"
        : nextEmployeeId !== before.employeeId
          ? "associate_employee"
          : "design_update";

    await client.query(
      `insert into public.nfc_card_events (
         card_id, card_uid, employee_id, event_type, source_mode,
         summary, metadata, actor_role, actor_label
       ) values ($1, $2, $3, $4, 'simulation', $5, $6::jsonb, $7, $8)`,
      [
        after.id,
        after.cardUid,
        after.employeeId,
        eventType,
        `${payload.reason} (${before.status} → ${after.status})`,
        JSON.stringify({
          before: {
            displayName: before.displayName,
            employeeId: before.employeeId,
            cardCategory: before.cardCategory,
            status: before.status,
          },
          after: {
            displayName: after.displayName,
            employeeId: after.employeeId,
            cardCategory: after.cardCategory,
            status: after.status,
          },
        }),
        actor.role,
        actor.label,
      ],
    );

    return after;
  });
}

export async function listNfcEvents(limit = 120): Promise<NfcCardEventRecord[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 300);
  const res = await query<NfcEventRow>(
    `select
       ev.*,
       e.full_name as employee_name,
       r.device_name as reader_name
     from public.nfc_card_events ev
     left join public.operations_employees e
       on e.employee_id = ev.employee_id
     left join public.nfc_reader_devices r
       on r.id = ev.reader_device_id
     order by ev.created_at desc
     limit $1`,
    [safeLimit],
  );
  return res.rows.map(mapEventRow);
}

export async function recordNfcEvent(
  payload: RecordNfcEventPayload,
  actor: NfcActor,
): Promise<NfcCardEventRecord> {
  const res = await query<NfcEventRow>(
    `insert into public.nfc_card_events (
       card_id, card_uid, employee_id, reader_device_id,
       event_type, source_mode, summary, metadata,
       actor_role, actor_label
     ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
     returning *`,
    [
      payload.cardId,
      payload.cardUid,
      payload.employeeId,
      payload.readerDeviceId,
      payload.eventType,
      payload.sourceMode,
      payload.summary,
      JSON.stringify(payload.metadata),
      actor.role,
      actor.label,
    ],
  );
  return mapEventRow(res.rows[0]);
}

export async function listNfcReaders(): Promise<NfcReaderDeviceRecord[]> {
  const res = await query<NfcReaderRow>(
    `select * from public.nfc_reader_devices order by last_seen_at desc limit 50`,
  );
  return res.rows.map(mapReaderRow);
}

export async function upsertNfcReaderDevice(
  payload: UpsertNfcReaderPayload,
  actor: NfcActor,
): Promise<NfcReaderDeviceRecord> {
  return withTransaction(async (client) => {
    const res = await client.query<NfcReaderRow>(
      `insert into public.nfc_reader_devices (
         device_fingerprint, device_name, vendor_id, product_id,
         protocol, is_verified_compatible, notes, last_seen_at
       ) values ($1, $2, $3, $4, $5, false, $6, now())
       on conflict (device_fingerprint)
       do update set
         device_name = excluded.device_name,
         vendor_id = coalesce(excluded.vendor_id, public.nfc_reader_devices.vendor_id),
         product_id = coalesce(excluded.product_id, public.nfc_reader_devices.product_id),
         protocol = excluded.protocol,
         notes = coalesce(excluded.notes, public.nfc_reader_devices.notes),
         last_seen_at = now()
       returning *`,
      [
        payload.deviceFingerprint,
        payload.deviceName,
        payload.vendorId,
        payload.productId,
        payload.protocol,
        payload.notes,
      ],
    );
    const reader = mapReaderRow(res.rows[0]);

    await client.query(
      `insert into public.nfc_card_events (
         reader_device_id, event_type, source_mode,
         summary, metadata, actor_role, actor_label
       ) values ($1, 'reader_connect', $2, $3, $4::jsonb, $5, $6)`,
      [
        reader.id,
        payload.protocol === "simulator" ? "simulation" : "hardware",
        `Reader terhubung: ${reader.deviceName} (${reader.protocol})`,
        JSON.stringify({
          vendorId: reader.vendorId,
          productId: reader.productId,
          protocol: reader.protocol,
        }),
        actor.role,
        actor.label,
      ],
    );

    return reader;
  });
}
