export interface MockUpstreamOptions {
  port?: number;
  staticDistDir?: string | null;
  enableGate?: boolean;
  enableReplay?: boolean;
  tamperReplayModelId?: string | null;
  preConnectSession?: boolean;
  endSseAfterCatchup?: boolean;
}

export interface MockUpstreamHandle {
  origin: string;
  portalUrl: string;
  replayPins: Record<string, unknown>;
  stats: {
    sessionMints: number;
    sandboxCreates: number;
    getRequests: number;
    postRequests: number;
  };
  close: () => Promise<void>;
}

export function startMockUpstreams(
  options?: MockUpstreamOptions,
): Promise<MockUpstreamHandle>;
