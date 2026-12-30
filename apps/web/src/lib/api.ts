import type {
  AdminSystemSummary,
  AgeBand,
  AiProviderName,
  AsrCorrectionResult,
  ClassSession,
  ClassroomInsightsResponse,
  ClassroomMode,
  CoachTurnEnvelope,
  ConstraintCheckState,
  CourseTemplate,
  CreationVersion,
  CritiqueHelperResponse,
  GrowthArchiveView,
  GrowthProfile,
  HomeBootstrapState,
  HomeCompanionMode,
  HomeGuardrailSettings,
  HomeJobRecord,
  InspirationResponse,
  LiveEasterEggResponse,
  ParentGrowthSummaryResponse,
  ParentTrustSummary,
  PeerFeedbackItem,
  PeerQuestionCode,
  PeerReactionCode,
  ReviewVerdict,
  SafeReviewMode,
  ScreenMode,
  SeatDetail,
  ServiceCapabilities,
  SessionExportReport,
  SessionOverview,
  SessionStatus,
  SpeechTranscribeResult,
  SpeechTtsResult,
  TemplateCode,
  TurnSlot,
} from '@kid-director/shared';

export function getApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    // 生产网关模式（80/443 或 3100-3105 独立模块端口）或显式同源代理模式：一律走同源相对路径，零 CORS、零 3001 端口依赖
    const forceSameOrigin = process.env.NEXT_PUBLIC_SAME_ORIGIN === '1';
    const port = window.location.port;
    if (forceSameOrigin || port !== '3000') {
      return '';
    }
    const host = window.location.hostname || 'localhost';
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${host}:3001`;
  }
  return 'http://localhost:3001';
}

function getWsOrigin(): string {
  const base = getApiBase();
  if (base) {
    return base.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
  }
  if (typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}`;
  }
  return 'ws://localhost:3001';
}

export function getWsUrl(sessionId: string, viewer: 'teacher' | 'student' | 'screen' = 'student'): string {
  return `${getWsOrigin()}/ws?sessionId=${encodeURIComponent(sessionId)}&viewer=${encodeURIComponent(viewer)}`;
}

export function getHomeWsUrl(profileCode: string): string {
  return `${getWsOrigin()}/ws/home?profile=${encodeURIComponent(profileCode)}`;
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '/demo/v2.jpg';
  if (url.startsWith('/uploads/')) {
    return `${getApiBase()}${url}`;
  }
  return url;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly coachPrompt?: string,
    public readonly checklist?: string[],
    public readonly coach?: CoachTurnEnvelope
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      String(data.error || `请求失败 (HTTP ${res.status})`),
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      typeof data.coachPrompt === 'string' ? data.coachPrompt : undefined,
      Array.isArray(data.checklist) ? (data.checklist as string[]) : undefined,
      data.coach && typeof data.coach === 'object' ? (data.coach as CoachTurnEnvelope) : undefined
    );
  }
  return data as T;
}

export interface HealthInfo {
  ok: boolean;
  service: string;
  provider: AiProviderName;
  llmModel?: string;
  realtimeModel: string;
  realtimeReady: boolean;
  capabilities?: ServiceCapabilities;
  retentionDays: number;
  homeAllowedTools: string[];
  timestamp: string;
}

export const api = {
  getHealth: () => request<HealthInfo>('/api/health'),

  getAdminSummary: () => request<AdminSystemSummary>('/api/admin/summary'),

  deleteSession: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),

  getTemplates: () =>
    request<{ templates: CourseTemplate[]; badges: string[] }>('/api/templates'),

  listSessions: () => request<{ sessions: ClassSession[] }>('/api/sessions'),

  createSession: (payload: {
    title?: string;
    templateCode: TemplateCode;
    safeMode: SafeReviewMode;
    maxQuotaPerSeat: number;
    classroomMode?: ClassroomMode;
    clubStations?: number;
    peerGalleryOpen?: boolean;
  }) =>
    request<{ session: ClassSession; overview: SessionOverview }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSessionOverview: (idOrCode: string, viewer?: 'teacher' | 'student' | 'screen') =>
    request<SessionOverview>(
      `/api/sessions/${encodeURIComponent(idOrCode)}${viewer ? `?viewer=${viewer}` : ''}`
    ),

  updateSession: (
    sessionId: string,
    patch: Partial<{
      status: SessionStatus;
      safeMode: SafeReviewMode;
      templateCode: TemplateCode;
      classroomMode: ClassroomMode;
      activeTurn: TurnSlot;
      peerGalleryOpen: boolean;
      screenMode: ScreenMode;
      activeShowcaseSeatId: string | null;
      showBugPins: boolean;
      maxQuotaPerSeat: number;
    }>
  ) =>
    request<{ session: ClassSession; overview: SessionOverview }>(
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  switchSessionTurn: (sessionId: string, turn: TurnSlot) =>
    request<{ ok: boolean; session: ClassSession; seats: SeatDetail[] }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/switch-turn`,
      {
        method: 'POST',
        body: JSON.stringify({ turn }),
      }
    ),

  relayStationSeat: (seatId: string, viewer: 'student' | 'teacher' = 'student') =>
    request<{ created: boolean; partnerSeat: SeatDetail }>(
      `/api/seats/${encodeURIComponent(seatId)}/relay?viewer=${viewer}`,
      { method: 'POST' }
    ),

  updateSeatConstraints: (
    seatId: string,
    payload: {
      constraintsState?: Record<string, ConstraintCheckState>;
      reviewVerdict?: ReviewVerdict | null;
    },
    viewer: 'student' | 'teacher' = 'student'
  ) =>
    request<{ seatDetail: SeatDetail }>(
      `/api/seats/${encodeURIComponent(seatId)}/constraints?viewer=${viewer}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  submitPeerFeedback: (
    sessionIdOrCode: string,
    payload: {
      targetSeatId: string;
      fromSeatId: string;
      reactionCode: PeerReactionCode;
      questionCode?: PeerQuestionCode;
    }
  ) =>
    request<{ ok: boolean; inserted: boolean; feedback: PeerFeedbackItem }>(
      `/api/sessions/${encodeURIComponent(sessionIdOrCode)}/peer-feedback`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  swapAllRoles: (sessionId: string) =>
    request<{ ok: boolean; seats: SeatDetail[] }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/swap-roles`,
      { method: 'POST' }
    ),

  joinSeat: (sessionIdOrCode: string, payload: { nickname?: string; partnerNickname?: string }) =>
    request<{ seatDetail: SeatDetail }>(
      `/api/sessions/${encodeURIComponent(sessionIdOrCode)}/seats`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateSeat: (
    seatId: string,
    patch: Partial<{
      step: 1 | 2 | 3 | 4;
      swapRoles: boolean;
      addQuota: number;
      workTitle: string;
      requestHelperDraft: string;
      pushHelperText: string;
    }>
  ) =>
    request<{ seatDetail: SeatDetail }>(`/api/seats/${encodeURIComponent(seatId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  uploadSketch: (seatId: string, payload: { imageDataUrl?: string; demoUrl?: string }) =>
    request<{ seatDetail: SeatDetail }>(`/api/seats/${encodeURIComponent(seatId)}/sketch`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  correctSpeech: (payload: { rawText: string; templateCode: TemplateCode; sessionId?: string }) =>
    request<AsrCorrectionResult>('/api/speech/correct', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAiInspiration: (payload: { templateCode: TemplateCode; currentText?: string }) =>
    request<InspirationResponse>('/api/ai/inspiration', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAiCritiqueHelper: (payload: {
    templateCode: TemplateCode;
    currentPrompt?: string;
    vagueCritique?: string;
  }) =>
    request<CritiqueHelperResponse>('/api/ai/critique-helper', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  transcribeAudio: (payload: {
    audioDataUrl?: string;
    hintText?: string;
    templateCode: TemplateCode;
    sessionId?: string;
  }) =>
    request<SpeechTranscribeResult>('/api/speech/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  synthesizeTts: (text: string) =>
    request<SpeechTtsResult>('/api/speech/tts', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  getNetworkInfo: () =>
    request<{
      primaryLanIp: string;
      lanIps: string[];
      serverPort: number;
      suggestedWebOrigin: string;
    }>('/api/network-info'),

  resetDemoSession: () =>
    request<{ ok: boolean; overview: SessionOverview }>('/api/sessions/demo/reset', {
      method: 'POST',
    }),

  getSessionReport: (idOrCode: string) =>
    request<SessionExportReport>(`/api/sessions/${encodeURIComponent(idOrCode)}/report`),

  getSessionAiInsights: (idOrCode: string) =>
    request<ClassroomInsightsResponse>(`/api/sessions/${encodeURIComponent(idOrCode)}/ai-insights`, {
      method: 'POST',
    }),

  generateArtworkOrWebapp: (
    seatId: string,
    payload: {
      rawAsrText?: string;
      confirmedText?: string;
      critiqueReason?: string;
      templateCode?: TemplateCode;
      forceRevision?: boolean;
      panelDrafts?: [string, string, string];
      targetPanelNo?: 1 | 2 | 3;
    },
    viewer: 'student' | 'teacher' = 'student'
  ) =>
    request<{ seatDetail: SeatDetail; version: CreationVersion; summaryNote?: string }>(
      `/api/seats/${encodeURIComponent(seatId)}/generate?viewer=${viewer}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  reviewVersion: (seatId: string, versionNo: number, payload: { approved: boolean; note?: string }) =>
    request<{ seatDetail: SeatDetail }>(
      `/api/seats/${encodeURIComponent(seatId)}/versions/${versionNo}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  saveReflection: (
    seatId: string,
    payload: {
      ideaText: string;
      aiHelpText: string;
      myChangeText: string;
      voiceDataUrl?: string;
      voiceDurationSec?: number;
      submittedToShowcase?: boolean;
    }
  ) =>
    request<{ seatDetail: SeatDetail }>(`/api/seats/${encodeURIComponent(seatId)}/reflection`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  addSticker: (seatId: string) =>
    request<{ seatDetail: SeatDetail; stickersCount: number }>(
      `/api/seats/${encodeURIComponent(seatId)}/stickers`,
      { method: 'POST' }
    ),

  updateAward: (seatId: string, payload: { teacherBadge?: string; teacherComment?: string }) =>
    request<{ seatDetail: SeatDetail }>(`/api/seats/${encodeURIComponent(seatId)}/award`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  liveEasterEgg: (
    sessionIdOrCode: string,
    payload: { questionText?: string; sketchDataUrl?: string; studentNickname?: string }
  ) =>
    request<LiveEasterEggResponse>(
      `/api/sessions/${encodeURIComponent(sessionIdOrCode)}/live-easter-egg`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getGrowthArchive: (codeOrId: string) =>
    request<GrowthArchiveView>(`/api/profiles/${encodeURIComponent(codeOrId)}`),

  syncHomeCreation: (
    codeOrId: string,
    payload: {
      title: string;
      templateCode: TemplateCode;
      confirmedText: string;
      critiqueReason?: string;
      outputUrl?: string;
      ideaText?: string;
      myChangeText?: string;
    }
  ) =>
    request<GrowthArchiveView>(`/api/profiles/${encodeURIComponent(codeOrId)}/home-sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProfileMemory: (codeOrId: string, memories: string[]) =>
    request<{ profile: GrowthProfile }>(`/api/profiles/${encodeURIComponent(codeOrId)}/memory`, {
      method: 'PUT',
      body: JSON.stringify({ memories }),
    }),

  getParentGrowthSummary: (codeOrId: string) =>
    request<ParentGrowthSummaryResponse>(
      `/api/profiles/${encodeURIComponent(codeOrId)}/ai-growth-summary`,
      { method: 'POST' }
    ),

  checkFeynman: (message: string, profileCode = 'SZ-028') =>
    request<{ isShortcutAsk: boolean; mentorReply: string; allowedTools: string[] }>(
      '/api/home/feynman',
      {
        method: 'POST',
        body: JSON.stringify({ message, profileCode }),
      }
    ),

  getHomeBootstrap: (profileCode: string) =>
    request<HomeBootstrapState>(`/api/home/bootstrap/${encodeURIComponent(profileCode)}`),

  updateProfileAgeBand: (codeOrId: string, ageBand: AgeBand) =>
    request<{ profile: GrowthArchiveView['profile'] }>(
      `/api/profiles/${encodeURIComponent(codeOrId)}/age-band`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ageBand }),
      }
    ),

  getParentTrustSummary: (profileCode: string, parentToken: string) =>
    request<{ trust: ParentTrustSummary }>(
      `/api/home/trust/${encodeURIComponent(profileCode)}`,
      {
        headers: { Authorization: `Bearer ${parentToken}` },
      }
    ),

  verifyParentPin: (profileCode: string, pin: string) =>
    request<{ ok: boolean; parentToken: string; expiresAt: string; guardrails: HomeGuardrailSettings }>(
      '/api/home/pin/verify',
      {
        method: 'POST',
        body: JSON.stringify({ profileCode, pin }),
      }
    ),

  updateHomeGuardrails: (
    profileCode: string,
    parentToken: string,
    patch: { dailyLimitMinutes?: number; dailyCostCapCents?: number; newPin?: string }
  ) =>
    request<{ guardrails: HomeGuardrailSettings }>(
      `/api/home/guardrails/${encodeURIComponent(profileCode)}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${parentToken}` },
        body: JSON.stringify(patch),
      }
    ),

  clearHomeCache: (profileCode: string, parentToken: string, clearMemory = true) =>
    request<{ ok: boolean; guardrails: HomeGuardrailSettings }>(
      `/api/home/cache/clear/${encodeURIComponent(profileCode)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${parentToken}` },
        body: JSON.stringify({ clearMemory }),
      }
    ),

  sendHomeHeartbeat: (
    sessionId: string,
    payload: { durationSec: number; costCents?: number; mode?: HomeCompanionMode }
  ) =>
    request<{ guardrails: HomeGuardrailSettings }>(
      `/api/home/sessions/${encodeURIComponent(sessionId)}/heartbeat`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  dispatchHomeTool: (payload: {
    profileCode: string;
    toolName: string;
    prompt: string;
    templateCode?: TemplateCode;
  }) =>
    request<{ job: HomeJobRecord }>('/api/home/tools/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  interruptHomeTool: (payload: { profileCode: string; steeringText: string }) =>
    request<{ job: HomeJobRecord }>('/api/home/tools/interrupt', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
