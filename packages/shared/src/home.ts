import type { AiProviderName, HomeAllowedTool, TemplateCode } from './types.js';

export type HomeCompanionMode = 'create' | 'feynman';
export type HomeJobStatus = 'queued' | 'running' | 'completed' | 'interrupted' | 'failed';

export interface HomeGuardrailSettings {
  profileId: string;
  anonCode: string;
  nickname: string;
  hasPin: boolean;
  dailyLimitMinutes: number;
  dailyCostCapCents: number;
  usedMinutesToday: number;
  usedCostCentsToday: number;
  limitReached: boolean;
  limitReason: 'none' | 'duration_exceeded' | 'cost_exceeded';
  allowedTools: readonly HomeAllowedTool[];
  privacyRules: {
    shellDisabled: true;
    rawMediaDiskStorageDisabled: true;
    feynmanAntiCheatLocked: true;
  };
}

export interface HomeSessionSummary {
  id: string;
  growthProfileId: string;
  mode: HomeCompanionMode;
  durationSec: number;
  dailyCostCents: number;
  summaryNotes: string;
  createdAt: string;
  endedAt?: string;
}

export interface FeynmanBoardState {
  topicTitle: string;
  problemText: string;
  step: 1 | 2 | 3;
  stepsLabel: [string, string, string];
  knownFacts: string[];
  visualHint: string;
  blockedCheatCount: number;
  solvedByChild: boolean;
  /** 线段图可视化参数（可选，用于行程/倍数类直观演示） */
  segmentDiagram?: {
    leftLabel: string;
    rightLabel: string;
    totalLabel: string;
    meetingProgress: number; // 0..100
    showMeetingPoint: boolean;
  };
}

export interface HomeJobRecord {
  jobRef: string;
  toolName: HomeAllowedTool;
  status: HomeJobStatus;
  preambleText: string;
  progressPercent: number;
  progressLabel: string;
  prompt: string;
  steeringNote?: string;
  result?: {
    title: string;
    templateCode: TemplateCode;
    outputUrl?: string;
    htmlCode?: string;
    summaryText: string;
    feynmanBoard?: FeynmanBoardState;
    syncedArchiveId?: string;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface HomeChatMessage {
  id: string;
  who: 'kid' | 'ai';
  time: string;
  tag?: string;
  text: string;
  matchedMemories?: string[];
  jobRef?: string;
}

export interface HomeBootstrapState {
  profile: {
    id: string;
    anonCode: string;
    nickname: string;
    interestMemory: string[];
  };
  guardrails: HomeGuardrailSettings;
  activeSession: HomeSessionSummary;
  realtime: {
    provider: AiProviderName;
    model: string;
    llmModel?: string;
    upstreamReady: boolean;
    protocol: 'qwen-omni-realtime-proxy' | 'mock-realtime-loop';
  };
  recentJobs: HomeJobRecord[];
  feynmanBoard: FeynmanBoardState;
  hasSyncedHomeArchive: boolean;
}

/** Product B 居家伴学双向实时 WebSocket 事件协议（/ws/home） */
export type HomeClientWsMessage =
  | { type: 'ping' }
  | { type: 'home:mode'; mode: HomeCompanionMode }
  | { type: 'home:heartbeat'; deltaSec: number }
  | { type: 'home:utterance'; text: string; mode: HomeCompanionMode; sketchFrameDataUrl?: string }
  | { type: 'home:sketch_frame'; frameDataUrl: string; mode: HomeCompanionMode }
  | { type: 'home:audio_chunk'; pcm16Base64: string }
  | { type: 'home:dispatch_tool'; toolName: string; prompt: string; templateCode?: TemplateCode }
  | { type: 'home:interrupt'; jobRef?: string; steeringText: string }
  | { type: 'home:reset_feynman'; topicId?: string };

export type HomeServerWsEvent =
  | { type: 'pong'; timestamp: number }
  | {
      type: 'home:connected';
      sessionId: string;
      profileCode: string;
      protocol: 'qwen-omni-realtime-proxy' | 'mock-realtime-loop';
      upstreamConnected: boolean;
      reconnecting: boolean;
      timestamp: string;
    }
  | {
      type: 'home:realtime_status';
      upstreamConnected: boolean;
      reconnecting: boolean;
      attempt: number;
      detail: string;
    }
  | { type: 'home:message'; message: HomeChatMessage }
  | { type: 'home:audio_delta'; pcm16Base64: string }
  | { type: 'home:sketch_recognized'; summary: string; tags: string[]; privacyNotice: string }
  | { type: 'home:job_update'; job: HomeJobRecord }
  | { type: 'home:feynman_board'; board: FeynmanBoardState; blockedCheat?: boolean }
  | { type: 'home:guardrails_updated'; guardrails: HomeGuardrailSettings }
  | { type: 'home:limit_reached'; guardrails: HomeGuardrailSettings; message: string }
  | { type: 'home:security_blocked'; toolName?: string; reason: string; message: string }
  | { type: 'home:error'; message: string };
