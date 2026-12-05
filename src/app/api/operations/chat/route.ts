import type { QueryResultRow } from "pg";
import {
  ALL_STAFF_ROLES,
  getReporterNameForRole,
  isAuthRole,
  type AuthRole,
} from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { getOperationsEffectiveRoleFromRequest } from "@/lib/operationsAuth";
import { isRecord } from "@/lib/operationsValidation";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import {
  CHAT_CHANNEL_IDS,
  CHAT_MESSAGE_MAX_LENGTH,
  isChatChannelId,
  type ChatChannelId,
  type InternalChatMessage,
} from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ChatMessageRow extends QueryResultRow {
  id: string;
  channel: string;
  sender_role: string;
  sender_label: string;
  message: string;
  created_at: string;
}

interface ChannelLatestRow extends QueryResultRow {
  id?: string;
  channel: string;
  sender_role?: string;
  sender_label?: string;
  message?: string;
  created_at?: string | null;
  latest_at?: string | null;
}

function mapChatRow(row: ChatMessageRow): InternalChatMessage {
  const channel: ChatChannelId = isChatChannelId(row.channel)
    ? row.channel
    : "general";
  const senderRole: AuthRole = isAuthRole(row.sender_role)
    ? row.sender_role
    : "developer";

  return {
    id: row.id,
    channel,
    senderRole,
    senderLabel: row.sender_label,
    message: row.message,
    createdAt: row.created_at,
  };
}

function emptyLatestMap(): Record<ChatChannelId, string | null> {
  return {
    general: null,
    production: null,
    review: null,
  };
}

function emptyLatestMessageMap(): Record<
  ChatChannelId,
  InternalChatMessage | null
> {
  return {
    general: null,
    production: null,
    review: null,
  };
}

export async function GET(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: ALL_STAFF_ROLES,
  });
  if (unavailable) return unavailable;

  const url = new URL(request.url);
  const rawChannel = url.searchParams.get("channel") ?? "general";
  if (!isChatChannelId(rawChannel)) {
    return Response.json(
      { error: "Channel chat tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const summaryOnly = url.searchParams.get("summaryOnly") === "1";
  const rawLimit = Number(url.searchParams.get("limit") ?? "80");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), 150)
    : 80;

  try {
    const latestResult = await query<ChannelLatestRow>(
      `select distinct on (channel)
         id, channel, sender_role, sender_label, message, created_at
       from public.operations_internal_messages
       order by channel, created_at desc`,
    );

    const latestByChannel = emptyLatestMap();
    const latestMessageByChannel = emptyLatestMessageMap();
    for (const row of latestResult.rows) {
      if (isChatChannelId(row.channel)) {
        const timestamp = row.created_at ?? row.latest_at ?? null;
        latestByChannel[row.channel] = timestamp;
        if (
          row.id &&
          row.sender_role &&
          row.sender_label &&
          row.message &&
          timestamp
        ) {
          latestMessageByChannel[row.channel] = mapChatRow({
            id: row.id,
            channel: row.channel,
            sender_role: row.sender_role,
            sender_label: row.sender_label,
            message: row.message,
            created_at: timestamp,
          });
        }
      }
    }

    if (summaryOnly) {
      return Response.json(
        { latestByChannel, latestMessageByChannel },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const { rows } = await query<ChatMessageRow>(
      `select id, channel, sender_role, sender_label, message, created_at
       from (
         select id, channel, sender_role, sender_label, message, created_at
         from public.operations_internal_messages
         where channel = $1
         order by created_at desc
         limit $2
       ) as recent
       order by created_at asc`,
      [rawChannel, limit],
    );

    return Response.json(
      {
        channel: rawChannel,
        messages: rows.map(mapChatRow),
        latestByChannel,
        latestMessageByChannel,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isPostgresErrorCode(error, "42P01")) {
      return Response.json(
        {
          error:
            "Tabel chat internal belum tersedia di database. Jalankan migrasi supabase/migrations/20261204_internal_chat.sql terlebih dahulu.",
          migrationRequired: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PostgreSQL internal chat read failed", error);
    return Response.json(
      { error: "Pesan chat internal gagal dimuat." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: ALL_STAFF_ROLES,
  });
  if (unavailable) return unavailable;

  const senderRole = getOperationsEffectiveRoleFromRequest(request);
  if (!senderRole) {
    return Response.json(
      { error: "Sesi tidak valid. Silakan login kembali." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Data pesan bukan JSON yang valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isRecord(body)) {
    return Response.json(
      { error: "Data pesan tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const channel: ChatChannelId =
    body.channel === undefined
      ? "general"
      : isChatChannelId(body.channel)
        ? body.channel
        : ("__invalid__" as ChatChannelId);

  if (!(CHAT_CHANNEL_IDS as readonly string[]).includes(channel)) {
    return Response.json(
      { error: "Channel chat tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const trimmedMessage =
    typeof body.message === "string" ? body.message.trim() : "";
  if (
    !trimmedMessage ||
    trimmedMessage.length > CHAT_MESSAGE_MAX_LENGTH
  ) {
    return Response.json(
      {
        error: `Pesan wajib diisi (maksimal ${CHAT_MESSAGE_MAX_LENGTH} karakter).`,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const senderLabel = getReporterNameForRole(senderRole);

  try {
    const { rows } = await query<ChatMessageRow>(
      `insert into public.operations_internal_messages (
        channel, sender_role, sender_label, message
      ) values ($1, $2, $3, $4)
      returning id, channel, sender_role, sender_label, message, created_at`,
      [channel, senderRole, senderLabel, trimmedMessage],
    );
    const created = rows[0];
    if (!created) {
      return Response.json(
        { error: "Pesan gagal disimpan." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      { success: true, message: mapChatRow(created) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isPostgresErrorCode(error, "42P01")) {
      return Response.json(
        {
          error:
            "Tabel chat internal belum tersedia di database. Jalankan migrasi supabase/migrations/20261204_internal_chat.sql terlebih dahulu.",
          migrationRequired: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PostgreSQL internal chat insert failed", error);
    return Response.json(
      { error: "Pesan gagal dikirim ke server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
