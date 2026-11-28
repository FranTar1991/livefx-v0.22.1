import type { EventBus } from "../../shared/event-bus";
import type { LiveEvent, TikTokStatus } from "../../shared/contracts";
import type { TikTokConnector } from "./tiktok-connector";

/**
 * Development-only connector. It deliberately does NOT connect to TikTok.
 * Replace with an adapter around the proven connector from the trivia project.
 */
export class MockTikTokConnector implements TikTokConnector {
  private currentStatus: TikTokStatus = "disconnected";
  constructor(private readonly events: EventBus<LiveEvent>) {}

  async connect(): Promise<void> {
    this.currentStatus = "connected";
    this.events.emit({ type: "system.message", message: "SIMULATION: mock LIVE event source connected.", at: Date.now() });
  }

  async disconnect(): Promise<void> {
    this.currentStatus = "disconnected";
    this.events.emit({ type: "system.message", message: "Mock LIVE event source disconnected.", at: Date.now() });
  }

  status() { return { status: this.currentStatus, message: "Mock connector; no TikTok network connection is made." }; }
}