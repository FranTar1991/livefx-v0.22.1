import type { TikTokStatus } from "../../shared/contracts";

/**
 * Adapter boundary for the existing TikTok connection implementation.
 * Keep vendor/library-specific code behind this interface.
 */
export interface TikTokConnector {
  connect(username?: string): Promise<void>;
  disconnect(): Promise<void>;
  status(): { status: TikTokStatus; message?: string };
}