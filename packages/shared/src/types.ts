/**
 * KidDirector 双产品线共享核心领域类型
 * 统一服务 Product A (KidDirector Class) 与 Product B (KidDirector Home)
 */

export type ProductSource = 'class' | 'home';
export type AiProviderName = 'mock' | 'dashscope' | 'sub2api';
export type TemplateCode = 'S' | 'A' | 'B' | 'C' | 'D' | 'E';
export type CreationMode = 'image' | 'comic_3panel' | 'mini_web_app';
export type SessionStatus = 'waiting' | 'active' | 'paused' | 'showcase' | 'ended';
export type SafeReviewMode = 'standard' | 'strict_pre_approve';
export type StudentRole = 'director' | 'inspector';
export type SeatStatus = 'active' | 'review' | 'help' | 'done';
export type ScreenMode = 'triptych' | 'spot_bug' | 'live_easter_egg' | 'club_mosaic';
export type AuditStatus = 'pending' | 'approved' | 'rejected';
export type ClassroomMode = 'guided' | 'challenge' | 'rehearsal';
export type TurnSlot = 'A' | 'B';
export type ConstraintCheckState = 'unchecked' | 'passed' | 'missing';
export type ReviewVerdict = 'met' | 'keep_v1';
export type CreationVersionOrigin = 'student' | 'teacher_safe_regen' | 'demo';
/** V3-5 两档轻分龄（无损默认 senior 保护既有 8–10 岁体验，绝不采集生日/真实年龄） */
export type AgeBand = 'senior' | 'junior';
export type MakerBadgeId =
  | 'first_draft_inspector'
  | 'feynman_lecturer'
  | 'active_creator_7d'
  | 'independent_thinker';

export interface MakerBadgeRecord {
  id: MakerBadgeId;
  title: string;
  subtitle: string;
  earnedAt: string;
  evidenceNote: string;
}
export type PeerReactionCode = 'creative_wow' | 'sharp_inspector' | 'warm_story' | 'want_try';
export type PeerQuestionCode =
  | 'q_how_idea'
  | 'q_hardest_bug'
  | 'q_for_whom'
  | 'q_safety_rule'
  | 'q_next_upgrade'
  | 'q_co_world';

export interface ChallengeConstraint {
  id: string;
  title: string;
  verifyPrompt: string;
  fixStarter: string;
  level: 'core' | 'stretch';
}

export interface PeerFeedbackItem {
  id: string;
  sessionId: string;
  targetCreationId: string;
  targetSeatId: string;
  fromSeatId: string;
  fromNickname: string;
  reactionCode: PeerReactionCode;
  reactionLabel: string;
  questionCode?: PeerQuestionCode;
  questionText?: string;
  createdAt: string;
}

export interface BugPin {
  id: number;
  label: string;
  topPercent: number;
  leftPercent?: number;
  rightPercent?: number;
  bottomPercent?: number;
  /** V3-3 归一化原图坐标 (0..1)，按 object-cover 等比投影防裁切偏移 */
  u?: number;
  v?: number;
}

export interface TaskCardStep {
  num: string;
  title: string;
  desc: string;
}

export interface CourseTemplate {
  code: TemplateCode;
  tag: string;
  title: string;
  subtitle: string;
  mode: CreationMode;
  targetAge: string;
  guideChips: string[];
  minRevisions: number;
  promptGuardrail: string;
  taskCardSteps: TaskCardStep[];
  defaultPrompt: string;
  sampleCritique: string;
  demoDraftUrl: string;
  demoFinalUrl: string;
  demoSketchUrl: string;
  bugPins: BugPin[];
  clubWorldTitle: string;
  challengeConstraints: ChallengeConstraint[];
}

export interface GrowthProfile {
  id: string;
  anonCode: string;
  nickname: string;
  interestMemory: string[];
  ageBand?: AgeBand;
  badges?: MakerBadgeRecord[];
  createdAt: string;
}

export interface ClassSession {
  id: string;
  title: string;
  joinCode: string;
  templateCode: TemplateCode;
  status: SessionStatus;
  safeMode: SafeReviewMode;
  maxQuotaPerSeat: number;
  classroomMode: ClassroomMode;
  activeTurn: TurnSlot;
  peerGalleryOpen: boolean;
  screenMode: ScreenMode;
  activeShowcaseSeatId: string | null;
  showBugPins: boolean;
  apiCostCents: number;
  safetyBlockCount: number;
  asrCorrectionCount: number;
  createdAt: string;
  expireAt: string;
}

export interface StudentSeat {
  id: string;
  sessionId: string;
  groupNo: number;
  stationNo: number;
  turnSlot: TurnSlot;
  growthProfileId: string;
  anonCode: string;
  nickname: string;
  partnerNickname: string;
  currentRole: StudentRole;
  step: 1 | 2 | 3 | 4;
  quotaUsed: number;
  extraQuota: number;
  status: SeatStatus;
  workTitle: string;
  statusNote: string;
  helperRequestText: string | null;
  helperPushedText: string | null;
  updatedAt: string;
}

export interface ComicPanel {
  panelNo: 1 | 2 | 3;
  stageLabel: string;
  caption: string;
  imageUrl: string;
  consistencyNote: string;
}

export interface CreationVersion {
  id: string;
  creationId: string;
  versionNo: number;
  rawAsrText?: string;
  confirmedText: string;
  critiqueReason?: string;
  outputUrl?: string;
  htmlCode?: string;
  comicPanels?: ComicPanel[];
  auditStatus: AuditStatus;
  auditNote?: string;
  origin?: CreationVersionOrigin;
  provider: AiProviderName;
  createdAt: string;
}

export interface Creation {
  id: string;
  seatId?: string;
  growthProfileId: string;
  sourceProduct: ProductSource;
  templateCode: TemplateCode;
  title: string;
  sketchUrl?: string;
  constraintsState?: Record<string, ConstraintCheckState>;
  reviewVerdict?: ReviewVerdict | null;
  versions: CreationVersion[];
  isFinal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Reflection {
  creationId: string;
  ideaText: string;
  aiHelpText: string;
  myChangeText: string;
  voiceAudioUrl?: string;
  voiceDurationSec: number;
  stickersCount: number;
  teacherBadge: string;
  teacherComment: string;
  submittedToShowcase: boolean;
  updatedAt: string;
}

export interface SeatDetail {
  seat: StudentSeat;
  creation: Creation | null;
  reflection: Reflection | null;
  peerFeedbacks?: PeerFeedbackItem[];
}

export interface TeacherMetrics {
  totalSeats: number;
  stationsCount?: number;
  revisedSeatsCount: number;
  revisedRatePercent: number;
  asrCorrectionCount: number;
  safetyBlockCount: number;
  apiCostCents: number;
  pendingAlertsCount: number;
  peerFeedbacksCount?: number;
}

export interface SessionOverview {
  session: ClassSession;
  template: CourseTemplate;
  seats: SeatDetail[];
  metrics: TeacherMetrics;
}

export interface GrowthArchiveItem {
  creation: Creation;
  reflection: Reflection | null;
  sessionTitle?: string;
  peerFeedbacks?: PeerFeedbackItem[];
}

export interface GrowthArchiveView {
  profile: GrowthProfile;
  items: GrowthArchiveItem[];
}

export interface AsrCorrectionResult {
  rawText: string;
  correctedText: string;
  corrections: Array<{ from: string; to: string }>;
}

export interface SpeechTranscribeResult extends AsrCorrectionResult {
  provider: AiProviderName;
  note?: string;
}

export interface SpeechTtsResult {
  audioDataUrl?: string;
  fallbackToBrowserSpeech: boolean;
  provider: AiProviderName;
  voice: string;
}

export interface SessionExportReport {
  exportedAt: string;
  privacyStatement: string;
  session: ClassSession;
  templateTitle: string;
  metrics: TeacherMetrics;
  auditSummary: {
    totalLogs: number;
    recentEvents: Array<{ layer: string; action: string; detail: string; createdAt: string }>;
  };
  groups: Array<{
    groupNo: number;
    anonCode: string;
    members: string;
    workTitle: string;
    versionsCount: number;
    revisionsCount: number;
    stickersCount: number;
    teacherBadge: string;
    ideaText: string;
    myChangeText: string;
  }>;
}

export interface LiveEasterEggResponse {
  replyText: string;
  detectedHighlights: string[];
  followUpQuestion: string;
  provider: AiProviderName;
  realtimeReady: boolean;
  privacyNotice: string;
}

export interface CapabilityChannelStatus {
  status: 'active' | 'reserved' | 'mock';
  label: string;
  detail: string;
}

export interface ServiceCapabilities {
  llm: CapabilityChannelStatus;
  speechAsr: CapabilityChannelStatus;
  speechTts: CapabilityChannelStatus;
  realtimeVoice: CapabilityChannelStatus;
  rtVoiceV2?: {
    protocol: 'v1';
    wsPath: string;
    activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
    realtimeModel: string;
    realtimeVoice: string;
    dashScopeConfigured: boolean;
    activeSessions: number;
    operationsRecorded: number;
  };
}

export interface InspirationSuggestion {
  angle: string;
  question: string;
  appendSnippet: string;
}

export interface InspirationResponse {
  suggestions: InspirationSuggestion[];
  coachTip: string;
  provider: AiProviderName;
  llmModel: string;
}

export interface CritiqueSuggestion {
  focus: string;
  rewriteSentence: string;
  whyItHelps: string;
}

export interface CritiqueHelperResponse {
  suggestions: CritiqueSuggestion[];
  encouragement: string;
  provider: AiProviderName;
  llmModel: string;
}

export interface ClassroomInsightPriority {
  groupLabel: string;
  issue: string;
  actionTip: string;
}

export interface ClassroomInsightsResponse {
  headline: string;
  priorityGroups: ClassroomInsightPriority[];
  nextTalkTrack: string;
  showcaseHighlight: string;
  provider: AiProviderName;
  llmModel: string;
  generatedAt: string;
}

export interface AdminSystemSummary {
  totalSessions: number;
  activeSessions: number;
  totalSeats: number;
  totalProfiles: number;
  totalVersions: number;
  totalSafetyBlocks: number;
  totalAsrCorrections: number;
  totalApiCostCents: number;
  recentAuditEvents: Array<{
    layer: string;
    action: string;
    detail: string;
    createdAt: string;
  }>;
  generatedAt: string;
}

export interface ParentGrowthSummaryResponse {
  summaryText: string;
  strengthTags: string[];
  homePlayTip: string;
  provider: AiProviderName;
  llmModel: string;
  generatedAt: string;
}

/** Product B (qwen-live-harness 裁剪居家端) 白名单安全工具集合 */
export type HomeAllowedTool =
  | 'create_or_revise_artwork'
  | 'generate_sandbox_webapp'
  | 'feynman_quiz_board'
  | 'publish_to_growth_archive';
