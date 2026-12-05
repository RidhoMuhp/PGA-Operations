"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Hash,
  Maximize2,
  MessageSquare,
  Minimize2,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import {
  authRoleMeta,
  FULL_ACCESS_ROLES,
  getReporterNameForRole,
  type AuthRole,
} from "@/lib/authRoles";
import {
  CHAT_CHANNEL_IDS,
  CHAT_MESSAGE_MAX_LENGTH,
  chatChannels,
  type ChatChannelId,
  type InternalChatMessage,
} from "@/types/chat";

const OPEN_POLL_MS = 4000;
const CLOSED_POLL_MS = 8000;
const LAST_SEEN_PREFIX = "pga_internal_chat_seen_";

type LatestByChannel = Record<ChatChannelId, string | null>;
type LatestMessageByChannel = Record<ChatChannelId, InternalChatMessage | null>;

const emptyLatest: LatestByChannel = {
  general: null,
  production: null,
  review: null,
};

const emptyLatestMessages: LatestMessageByChannel = {
  general: null,
  production: null,
  review: null,
};

function emptySubscribe() {
  return () => {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSeenMap(): LatestByChannel {
  if (typeof window === "undefined") return { ...emptyLatest };
  const result: LatestByChannel = { ...emptyLatest };
  for (const ch of CHAT_CHANNEL_IDS) {
    try {
      result[ch] = window.localStorage.getItem(`${LAST_SEEN_PREFIX}${ch}`);
    } catch {
      result[ch] = null;
    }
  }
  return result;
}

function writeSeenTimestamp(channel: ChatChannelId, iso: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${LAST_SEEN_PREFIX}${channel}`, iso);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function isNewerIso(candidate: string | null, seen: string | null): boolean {
  if (!candidate) return false;
  if (!seen) return true;
  const candidateMs = Date.parse(candidate);
  const seenMs = Date.parse(seen);
  if (!Number.isFinite(candidateMs) || !Number.isFinite(seenMs)) return false;
  return candidateMs > seenMs;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  const now = new Date();
  const toKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate(),
    ).padStart(2, "0")}`;
  const targetKey = toKey(date);
  if (targetKey === toKey(now)) return "Hari ini";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (targetKey === toKey(yesterday)) return "Kemarin";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function parseLatestByChannel(raw: unknown): LatestByChannel {
  const next: LatestByChannel = { ...emptyLatest };
  if (!isRecord(raw)) return next;
  for (const ch of CHAT_CHANNEL_IDS) {
    const val = raw[ch];
    next[ch] = typeof val === "string" ? val : null;
  }
  return next;
}

function parseLatestMessageByChannel(raw: unknown): LatestMessageByChannel {
  const next: LatestMessageByChannel = { ...emptyLatestMessages };
  if (!isRecord(raw)) return next;
  for (const ch of CHAT_CHANNEL_IDS) {
    const val = raw[ch];
    if (
      isRecord(val) &&
      typeof val.id === "string" &&
      typeof val.message === "string" &&
      typeof val.senderRole === "string" &&
      typeof val.senderLabel === "string" &&
      typeof val.createdAt === "string"
    ) {
      next[ch] = val as unknown as InternalChatMessage;
    }
  }
  return next;
}

export default function InternalChatWidget({
  triggerVariant = "default",
}: {
  triggerVariant?: "default" | "pill";
}) {
  const { authenticated, role } = useAuthSession();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const activeRole: AuthRole | null = authenticated ? role : null;
  const activeRoleMeta = activeRole ? authRoleMeta[activeRole] : null;

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [channel, setChannel] = useState<ChatChannelId>("general");
  const [messages, setMessages] = useState<InternalChatMessage[]>([]);
  const [latestByChannel, setLatestByChannel] =
    useState<LatestByChannel>(emptyLatest);
  const [latestMessageByChannel, setLatestMessageByChannel] =
    useState<LatestMessageByChannel>(emptyLatestMessages);
  const [dismissedPreviewId, setDismissedPreviewId] = useState<string | null>(
    null,
  );
  const [seenByChannel, setSeenByChannel] = useState<LatestByChannel>(() =>
    readSeenMap(),
  );
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const listEndRef = useRef<HTMLDivElement>(null);
  const lastMessageIdRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const markChannelSeen = useCallback(
    (targetChannel: ChatChannelId, timestampIso?: string | null) => {
      const seenIso = timestampIso ?? new Date().toISOString();
      writeSeenTimestamp(targetChannel, seenIso);
      setSeenByChannel((prev) => ({ ...prev, [targetChannel]: seenIso }));
    },
    [],
  );

  const fetchChannelMessages = useCallback(
    async (targetChannel: ChatChannelId, options?: { silent?: boolean }) => {
      if (!activeRole) return;
      if (!options?.silent) setLoading(true);
      try {
        const response = await fetch(
          `/api/operations/chat?channel=${encodeURIComponent(targetChannel)}&limit=80`,
          { cache: "no-store" },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const errMsg =
            isRecord(payload) && typeof payload.error === "string"
              ? payload.error
              : `Chat gagal dimuat (HTTP ${response.status}).`;
          setError(errMsg);
          return;
        }
        if (isRecord(payload)) {
          const nextMessages = Array.isArray(payload.messages)
            ? (payload.messages as InternalChatMessage[])
            : [];
          const nextLatest = parseLatestByChannel(payload.latestByChannel);
          setMessages(nextMessages);
          setLatestByChannel(nextLatest);
          if ("latestMessageByChannel" in payload) {
            setLatestMessageByChannel(
              parseLatestMessageByChannel(payload.latestMessageByChannel),
            );
          }
          setError("");
          const newestInChannel =
            nextMessages[nextMessages.length - 1]?.createdAt ??
            nextLatest[targetChannel];
          if (newestInChannel) {
            markChannelSeen(targetChannel, newestInChannel);
          }
        }
      } catch {
        setError("Tidak dapat terhubung ke server chat internal.");
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    [activeRole, markChannelSeen],
  );

  const fetchUnreadSummary = useCallback(async () => {
    if (!activeRole) return;
    if (
      typeof document !== "undefined" &&
      document.visibilityState !== "visible"
    ) {
      return;
    }
    try {
      const response = await fetch(
        "/api/operations/chat?channel=general&summaryOnly=1",
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const payload: unknown = await response.json().catch(() => null);
      if (isRecord(payload)) {
        setLatestByChannel(parseLatestByChannel(payload.latestByChannel));
        if ("latestMessageByChannel" in payload) {
          setLatestMessageByChannel(
            parseLatestMessageByChannel(payload.latestMessageByChannel),
          );
        }
      }
    } catch {
      // Silent background poll
    }
  }, [activeRole]);

  // Poll messages when open, or unread summary when closed
  useEffect(() => {
    if (!activeRole) return;

    if (open) {
      const immediateTimer = window.setTimeout(() => {
        void fetchChannelMessages(channel);
      }, 0);
      const interval = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          void fetchChannelMessages(channel, { silent: true });
        }
      }, OPEN_POLL_MS);
      return () => {
        window.clearTimeout(immediateTimer);
        window.clearInterval(interval);
      };
    }

    const summaryTimer = window.setTimeout(() => {
      void fetchUnreadSummary();
    }, 1500);
    const interval = window.setInterval(() => {
      void fetchUnreadSummary();
    }, CLOSED_POLL_MS);
    return () => {
      window.clearTimeout(summaryTimer);
      window.clearInterval(interval);
    };
  }, [activeRole, channel, fetchChannelMessages, fetchUnreadSummary, open]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Auto-scroll to bottom when new messages arrive or drawer opens
  useEffect(() => {
    if (!open) return;
    const newestId = messages[messages.length - 1]?.id ?? null;
    if (newestId && newestId !== lastMessageIdRef.current) {
      lastMessageIdRef.current = newestId;
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  const unreadChannels = useMemo(() => {
    const unread = new Set<ChatChannelId>();
    for (const ch of CHAT_CHANNEL_IDS) {
      if (open && ch === channel) continue;
      if (isNewerIso(latestByChannel[ch], seenByChannel[ch])) {
        unread.add(ch);
      }
    }
    return unread;
  }, [channel, latestByChannel, open, seenByChannel]);

  const totalUnreadChannels = unreadChannels.size;

  // Newest unread message across all channels (preferring messages from other roles)
  // to display as a WhatsApp-style floating preview bubble when the drawer is closed.
  const latestUnreadPreview = useMemo<InternalChatMessage | null>(() => {
    if (open) return null;
    const candidates: InternalChatMessage[] = [];
    for (const ch of CHAT_CHANNEL_IDS) {
      const msg = latestMessageByChannel[ch];
      if (!msg) continue;
      if (!isNewerIso(msg.createdAt, seenByChannel[ch])) continue;
      if (msg.id === dismissedPreviewId) continue;
      candidates.push(msg);
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const fromOthers = candidates.find((msg) => msg.senderRole !== activeRole);
    return fromOthers ?? candidates[0];
  }, [
    activeRole,
    dismissedPreviewId,
    latestMessageByChannel,
    open,
    seenByChannel,
  ]);

  const activeChannelMeta =
    chatChannels.find((item) => item.id === channel) ?? chatChannels[0];

  const groupedMessages = useMemo(() => {
    const groups: { dateLabel: string; items: InternalChatMessage[] }[] = [];
    for (const msg of messages) {
      const label = formatDateDivider(msg.createdAt);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.dateLabel === label) {
        lastGroup.items.push(msg);
      } else {
        groups.push({ dateLabel: label, items: [msg] });
      }
    }
    return groups;
  }, [messages]);

  if (!activeRole || !activeRoleMeta) return null;

  const sendMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    if (trimmed.length > CHAT_MESSAGE_MAX_LENGTH) {
      setError(`Pesan maksimal ${CHAT_MESSAGE_MAX_LENGTH} karakter.`);
      return;
    }

    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/operations/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, message: trimmed }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const errMsg =
          isRecord(payload) && typeof payload.error === "string"
            ? payload.error
            : `Pesan gagal dikirim (HTTP ${response.status}).`;
        setError(errMsg);
        return;
      }

      if (isRecord(payload) && isRecord(payload.message)) {
        const created = payload.message as unknown as InternalChatMessage;
        setMessages((prev) =>
          prev.some((item) => item.id === created.id)
            ? prev
            : [...prev, created],
        );
        setLatestByChannel((prev) => ({
          ...prev,
          [channel]: created.createdAt,
        }));
        markChannelSeen(channel, created.createdAt);
      }
      setDraft("");
      textareaRef.current?.focus();
    } catch {
      setError("Koneksi terputus saat mengirim pesan.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const handleDelete = async (msg: InternalChatMessage) => {
    if (deletingId) return;
    if (!window.confirm("Hapus pesan ini dari chat internal?")) return;

    setDeletingId(msg.id);
    setError("");
    try {
      const response = await fetch(
        `/api/operations/chat/${encodeURIComponent(msg.id)}`,
        { method: "DELETE" },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const errMsg =
          isRecord(payload) && typeof payload.error === "string"
            ? payload.error
            : "Pesan gagal dihapus.";
        setError(errMsg);
        return;
      }
      setMessages((prev) => prev.filter((item) => item.id !== msg.id));
    } catch {
      setError("Koneksi terputus saat menghapus pesan.");
    } finally {
      setDeletingId(null);
    }
  };

  const canDeleteMessage = (msg: InternalChatMessage) =>
    msg.senderRole === activeRole || FULL_ACCESS_ROLES.includes(activeRole);

  const triggerClassName =
    triggerVariant === "pill"
      ? "relative inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50/60 hover:text-brand-700"
      : "relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50/60 hover:text-brand-700";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          lastMessageIdRef.current = null;
          setOpen(true);
        }}
        aria-label={`Chat Internal${totalUnreadChannels > 0 ? `, ada pesan baru` : ""}`}
        aria-expanded={open}
        title="Buka Chat Internal PGA"
        className={triggerClassName}
      >
        <MessageSquare size={15} className="text-brand-600" aria-hidden="true" />
        <span className="hidden sm:inline">Chat</span>
        {totalUnreadChannels > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white"
          />
        )}
      </button>

      {/* WhatsApp-style Floating Chat Bubble & Incoming Preview when drawer is closed */}
      {!open &&
        isClient &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-2.5">
            {latestUnreadPreview && (
              <div className="w-[min(320px,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/15">
                <div className="flex items-start gap-2.5 p-3">
                  <button
                    type="button"
                    onClick={() => {
                      lastMessageIdRef.current = null;
                      setChannel(latestUnreadPreview.channel);
                      setDismissedPreviewId(latestUnreadPreview.id);
                      setOpen(true);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        tone={authRoleMeta[latestUnreadPreview.senderRole].badgeTone}
                      >
                        {authRoleMeta[latestUnreadPreview.senderRole].shortLabel}
                      </Badge>
                      <span className="text-[11px] font-medium text-slate-500">
                        #
                        {chatChannels.find(
                          (item) => item.id === latestUnreadPreview.channel,
                        )?.label ?? latestUnreadPreview.channel}
                      </span>
                      <span className="tabular text-[10px] text-slate-400">
                        {formatClock(latestUnreadPreview.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-700">
                      {latestUnreadPreview.message}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedPreviewId(latestUnreadPreview.id)
                    }
                    aria-label="Tutup pratinjau pesan"
                    title="Tutup pratinjau"
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                lastMessageIdRef.current = null;
                if (latestUnreadPreview) {
                  setChannel(latestUnreadPreview.channel);
                  setDismissedPreviewId(latestUnreadPreview.id);
                }
                setOpen(true);
              }}
              aria-label={`Buka Chat Internal${totalUnreadChannels > 0 ? ` (${totalUnreadChannels} channel ada pesan baru)` : ""}`}
              title="Chat Internal PGA"
              className="group relative grid h-14 w-14 place-items-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-900/25 ring-4 ring-white transition-all duration-200 hover:scale-105 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-emerald-400"
            >
              {totalUnreadChannels > 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-emerald-500/35"
                />
              )}
              <MessageSquare
                size={24}
                className="relative transition-transform group-hover:scale-105"
                aria-hidden="true"
              />
              {totalUnreadChannels > 0 && (
                <span className="tabular absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold leading-none text-white ring-2 ring-white">
                  {totalUnreadChannels > 9 ? "9+" : totalUnreadChannels}
                </span>
              )}
            </button>
          </div>,
          document.body,
        )}

      {open &&
        isClient &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Chat Internal PGA Operations"
          >
            {/* Backdrop */}
            <button
              type="button"
              aria-label="Tutup panel chat internal"
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            />

            {/* Right-Side Drawer Panel (full viewport height via portal) */}
            <aside
              className={`relative z-10 flex h-dvh w-full flex-col border-l border-slate-200 bg-white shadow-2xl transition-[max-width] duration-200 ${
                expanded ? "sm:max-w-[760px]" : "sm:max-w-[520px]"
              }`}
            >
              {/* Drawer Header */}
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy-900 text-white">
                      <MessageSquare size={14} aria-hidden="true" />
                    </span>
                    <h2 className="truncate text-sm font-semibold text-slate-900">
                      Chat Internal PGA
                    </h2>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>Identitas aktif:</span>
                    <Badge tone={activeRoleMeta.badgeTone}>
                      <ShieldCheck size={11} aria-hidden="true" />
                      {getReporterNameForRole(activeRole)}
                    </Badge>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    title={expanded ? "Perkecil panel chat" : "Perluas panel chat"}
                    aria-label={
                      expanded ? "Perkecil panel chat" : "Perluas panel chat"
                    }
                    className="hidden h-8 w-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 sm:grid"
                  >
                    {expanded ? (
                      <Minimize2 size={15} aria-hidden="true" />
                    ) : (
                      <Maximize2 size={15} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void fetchChannelMessages(channel)}
                    disabled={loading}
                    title="Muat ulang pesan"
                    aria-label="Muat ulang pesan"
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50"
                  >
                    <RefreshCw
                      size={15}
                      className={loading ? "animate-spin" : ""}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    title="Tutup chat"
                    aria-label="Tutup panel chat"
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* 3 Channel Switcher Tabs */}
              <div
                className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-4 py-2"
                role="tablist"
                aria-label="Pilih channel chat internal"
              >
                {chatChannels.map((item) => {
                  const isActive = item.id === channel;
                  const hasUnread = unreadChannels.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        lastMessageIdRef.current = null;
                        setChannel(item.id);
                        setError("");
                      }}
                      className={`relative flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-navy-900 text-white shadow-2xs"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <Hash size={12} aria-hidden="true" className="shrink-0 opacity-75" />
                      <span className="truncate">{item.label}</span>
                      {hasUnread && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Channel Info Banner */}
              <div className="shrink-0 border-b border-slate-100 bg-slate-50/50 px-5 py-2 text-xs text-slate-500">
                {activeChannelMeta.description}
              </div>

              {/* Error Alert */}
              {error && (
                <div className="shrink-0 border-b border-slate-100 px-5 py-2.5">
                  <Alert tone="danger">{error}</Alert>
                </div>
              )}

              {/* Message Feed */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/30 px-5 py-4">
                {loading && messages.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Memuat percakapan...
                  </div>
                ) : groupedMessages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center">
                    <MessageSquare
                      size={24}
                      className="mx-auto text-slate-400"
                      aria-hidden="true"
                    />
                    <p className="mt-2.5 text-sm font-medium text-slate-700">
                      Belum ada pesan di #{activeChannelMeta.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Mulai koordinasi tim internal. Pengirim otomatis tercatat sebagai{" "}
                      <strong>{getReporterNameForRole(activeRole)}</strong>.
                    </p>
                  </div>
                ) : (
                  groupedMessages.map((group) => (
                    <div key={group.dateLabel} className="space-y-3.5">
                      <div className="flex items-center gap-2">
                        <span className="h-px flex-1 bg-slate-200/80" />
                        <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                          {group.dateLabel}
                        </span>
                        <span className="h-px flex-1 bg-slate-200/80" />
                      </div>

                      {group.items.map((msg) => {
                        const isOwn = msg.senderRole === activeRole;
                        const senderMeta = authRoleMeta[msg.senderRole];
                        const deletable = canDeleteMessage(msg);

                        return (
                          <div
                            key={msg.id}
                            className={`group flex flex-col ${
                              isOwn ? "items-end" : "items-start"
                            }`}
                          >
                            <div
                              className={`mb-1 flex items-center gap-1.5 text-[11px] ${
                                isOwn ? "flex-row-reverse" : "flex-row"
                              }`}
                            >
                              <Badge tone={senderMeta.badgeTone}>
                                {senderMeta.shortLabel}
                              </Badge>
                              <span className="tabular text-[11px] text-slate-400">
                                {formatClock(msg.createdAt)}
                              </span>
                              {deletable && (
                                <button
                                  type="button"
                                  disabled={deletingId === msg.id}
                                  onClick={() => void handleDelete(msg)}
                                  title="Hapus pesan"
                                  aria-label="Hapus pesan"
                                  className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 focus:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </button>
                              )}
                            </div>

                            <div
                              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed shadow-2xs ${
                                isOwn
                                  ? "rounded-tr-sm bg-brand-600 text-white"
                                  : "rounded-tl-sm border border-slate-200 bg-white text-slate-800"
                              }`}
                            >
                              {msg.message}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
                <div ref={listEndRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSubmit}
                className="shrink-0 border-t border-slate-200 bg-white p-4"
              >
                <div className="flex items-end gap-2.5">
                  <textarea
                    ref={textareaRef}
                    rows={2}
                    maxLength={CHAT_MESSAGE_MAX_LENGTH}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={sending}
                    placeholder={`Tulis pesan di #${activeChannelMeta.label}... (Enter untuk kirim)`}
                    aria-label={`Tulis pesan di channel ${activeChannelMeta.label}`}
                    className="max-h-32 min-h-[48px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    title="Kirim pesan"
                    aria-label="Kirim pesan"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    <Send size={17} aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Shift+Enter untuk baris baru · Otomatis sinkron</span>
                  <span className="tabular">
                    {draft.length}/{CHAT_MESSAGE_MAX_LENGTH}
                  </span>
                </div>
              </form>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
