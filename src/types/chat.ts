import type { AuthRole } from "@/lib/authRoles";

export const CHAT_CHANNEL_IDS = ["general", "production", "review"] as const;

export type ChatChannelId = (typeof CHAT_CHANNEL_IDS)[number];

export const CHAT_MESSAGE_MAX_LENGTH = 1000;

export interface ChatChannelMeta {
  id: ChatChannelId;
  label: string;
  description: string;
}

export const chatChannels: readonly ChatChannelMeta[] = [
  {
    id: "general",
    label: "Umum",
    description: "Koordinasi lintas divisi internal PT Pancaran Gemilang Abadi.",
  },
  {
    id: "production",
    label: "Produksi",
    description: "Koordinasi lini Sagu, Tapioka, Maizena, mesin, dan absensi.",
  },
  {
    id: "review",
    label: "Review & Admin",
    description: "Diskusi approval, permintaan revisi, master data, dan arsip.",
  },
] as const;

export interface InternalChatMessage {
  id: string;
  channel: ChatChannelId;
  senderRole: AuthRole;
  senderLabel: string;
  message: string;
  createdAt: string;
}

export function isChatChannelId(value: unknown): value is ChatChannelId {
  return (
    typeof value === "string" &&
    (CHAT_CHANNEL_IDS as readonly string[]).includes(value)
  );
}
