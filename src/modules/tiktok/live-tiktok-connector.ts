import type { EventBus } from "../../shared/event-bus";
import type { LiveEvent, TikTokStatus } from "../../shared/contracts";
import type { TikTokConnector } from "./tiktok-connector";

interface ExtractedUser {
  username: string;
  avatarUrl?: string;
}

function extractUser(payload: unknown): ExtractedUser {
  const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const candidates = [data.user, data.sender, data.commenter, data].filter(
    (item): item is Record<string, unknown> => Boolean(item && typeof item === "object")
  );

  let username = "";
  let avatarUrl: string | undefined;

  for (const source of candidates) {
    if (!username) {
      const rawName = source.nickname || source.uniqueId || source.name;
      if (typeof rawName === "string" && rawName.trim()) {
        username = rawName.trim().slice(0, 24);
      }
    }
    if (!avatarUrl) {
      const picObj = source.profilePicture as { url?: unknown } | undefined;
      const thumbObj = source.avatarThumb as { urlList?: unknown } | undefined;
      const rawUrl =
        (typeof source.profilePictureUrl === "string" && source.profilePictureUrl) ||
        (Array.isArray(picObj?.url) && typeof picObj.url[0] === "string" ? picObj.url[0] : "") ||
        (Array.isArray(thumbObj?.urlList) && typeof thumbObj.urlList[0] === "string" ? thumbObj.urlList[0] : "") ||
        (typeof source.avatarUrl === "string" && source.avatarUrl) ||
        "";
      if (rawUrl && /^https?:\/\//i.test(rawUrl)) {
        avatarUrl = rawUrl;
      }
    }
  }

  return { username: username || "Invitado", avatarUrl };
}

/**
 * Real TikTok LIVE connector adapted from the "trivia en vivo" project.
 * Uses tiktok-live-connector behind TikTokConnector without auto-connecting.
 */
export class LiveTikTokConnector implements TikTokConnector {
  private currentStatus: TikTokStatus = "disconnected";
  private statusMessage = "TikTok connector not started";
  private activeConnection: { disconnect?: () => Promise<void> | void; removeAllListeners?: () => void } | null = null;
  private activeUsername = "";
  private pendingLikesCount = 0;
  private lastLikeUser = "Viewers";
  private likeFlushTimer: NodeJS.Timeout | null = null;

  constructor(private readonly events: EventBus<LiveEvent>) {}

  async connect(requestedUsername?: string): Promise<void> {
    const cleanUsername = (requestedUsername ?? "").trim().replace(/^@/, "");
    if (!cleanUsername) {
      this.currentStatus = "error";
      this.statusMessage = "Enter a TikTok @username before connecting.";
      throw new Error(this.statusMessage);
    }

    await this.disconnect();

    this.activeUsername = cleanUsername;
    this.currentStatus = "connecting";
    this.statusMessage = `Connecting to @${cleanUsername}…`;

    try {
      const mod = await import("tiktok-live-connector");
      const { TikTokLiveConnection, WebcastEvent, ControlEvent } = mod;
      // enableExtendedGiftInfo stays false (same as trivia en vivo; true requires a paid plan).
      const connection = new TikTokLiveConnection(cleanUsername, { enableExtendedGiftInfo: false });
      this.activeConnection = connection as unknown as { disconnect?: () => Promise<void> | void; removeAllListeners?: () => void };

      connection.on(ControlEvent.CONNECTED, () => {
        if (this.activeConnection !== connection) return;
        this.currentStatus = "connected";
        this.statusMessage = `Connected to @${cleanUsername}`;
        this.events.emit({ type: "system.message", message: `Connected to TikTok LIVE @${cleanUsername}.`, at: Date.now() });
      });

      connection.on(ControlEvent.DISCONNECTED, () => {
        if (this.activeConnection !== connection) return;
        this.flushLikes();
        this.currentStatus = "disconnected";
        this.statusMessage = `Disconnected from @${cleanUsername}`;
        this.events.emit({ type: "system.message", message: `Disconnected from @${cleanUsername}.`, at: Date.now() });
      });

      connection.on(ControlEvent.ERROR, (err: unknown) => {
        if (this.activeConnection !== connection) return;
        const msg = err && typeof err === "object"
          ? String((err as { info?: unknown; message?: unknown }).info || (err as { message?: unknown }).message || err)
          : String(err);
        this.currentStatus = "error";
        this.statusMessage = `TikTok error: ${msg.slice(0, 120)}`;
        this.events.emit({ type: "system.message", message: this.statusMessage, at: Date.now() });
      });

      connection.on(WebcastEvent.MEMBER, (payload: unknown) => {
        if (this.activeConnection !== connection) return;
        const user = extractUser(payload);
        this.events.emit({
          type: "viewer.joined",
          username: user.username,
          avatarUrl: user.avatarUrl,
          at: Date.now()
        });
      });

      connection.on(WebcastEvent.CHAT, (payload: unknown) => {
        if (this.activeConnection !== connection) return;
        const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
        const comment = String(data.content || data.comment || data.text || "").trim();
        if (!comment) return;
        const user = extractUser(payload);
        this.events.emit({
          type: "comment.received",
          username: user.username,
          comment,
          avatarUrl: user.avatarUrl,
          at: Date.now()
        });
      });

      connection.on(WebcastEvent.LIKE, (payload: unknown) => {
        if (this.activeConnection !== connection) return;
        const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
        const count = typeof data.likeCount === "number" && Number.isFinite(data.likeCount) ? Math.max(1, Math.round(data.likeCount)) : 1;
        const user = extractUser(payload);
        this.pendingLikesCount += count;
        this.lastLikeUser = user.username;
        if (!this.likeFlushTimer) {
          this.likeFlushTimer = setTimeout(() => this.flushLikes(), 1500);
        }
      });

      connection.on(WebcastEvent.GIFT, (payload: unknown) => {
        if (this.activeConnection !== connection) return;
        const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
        const user = extractUser(payload);
        const giftName = typeof data.giftName === "string" && data.giftName.trim() ? data.giftName.trim() : "Gift";
        const count = typeof data.repeatCount === "number" && Number.isFinite(data.repeatCount) ? Math.max(1, Math.round(data.repeatCount)) : 1;
        this.events.emit({
          type: "gift.received",
          username: user.username,
          giftName,
          count,
          at: Date.now()
        });
      });

      await connection.connect();
      if (this.activeConnection === connection && this.currentStatus === "connecting") {
        this.currentStatus = "connected";
        this.statusMessage = `Connected to @${cleanUsername}`;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.currentStatus = "error";
      this.statusMessage = msg.includes("Cannot find module") || msg.includes("ERR_MODULE_NOT_FOUND")
        ? "tiktok-live-connector is not installed yet. Run bash start to install dependencies."
        : `Could not connect to @${cleanUsername}: ${msg.slice(0, 140)}`;
      this.activeConnection = null;
      this.events.emit({ type: "system.message", message: this.statusMessage, at: Date.now() });
      throw new Error(this.statusMessage);
    }
  }

  async disconnect(): Promise<void> {
    this.flushLikes();
    const conn = this.activeConnection;
    this.activeConnection = null;
    if (conn) {
      try {
        conn.removeAllListeners?.();
        await conn.disconnect?.();
      } catch {
        // Ignore disconnect errors on teardown.
      }
    }
    const wasConnected = this.currentStatus === "connected" || this.currentStatus === "connecting";
    this.currentStatus = "disconnected";
    this.statusMessage = this.activeUsername
      ? `Disconnected from @${this.activeUsername}`
      : "TikTok connector disconnected";
    if (wasConnected) {
      this.events.emit({ type: "system.message", message: this.statusMessage, at: Date.now() });
    }
  }

  status(): { status: TikTokStatus; message?: string } {
    return { status: this.currentStatus, message: this.statusMessage };
  }

  private flushLikes(): void {
    if (this.likeFlushTimer) {
      clearTimeout(this.likeFlushTimer);
      this.likeFlushTimer = null;
    }
    if (this.pendingLikesCount > 0) {
      const count = this.pendingLikesCount;
      const username = this.lastLikeUser;
      this.pendingLikesCount = 0;
      this.events.emit({ type: "likes.received", username, count, at: Date.now() });
    }
  }
}
