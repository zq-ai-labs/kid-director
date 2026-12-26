/**
 * KidDirector 双产品线共享核心领域类型
 * 统一服务 Product A (KidDirector Class) 与 Product B (KidDirector Home)
 */

export type ProductSource = 'class' | 'home';
export type TemplateCode = 'S' | 'A' | 'B' | 'C' | 'D' | 'E';
export type CreationMode = 'image' | 'comic_3panel' | 'mini_web_app';
export type SessionStatus = 'waiting' | 'active' | 'paused' | 'showcase' | 'ended';
export type SafeReviewMode = 'standard' | 'strict_pre_approve';
export type StudentRole = 'director' | 'inspector';

export interface CourseTemplate {
  code: TemplateCode;
  title: string;
  subtitle: string;
  mode: CreationMode;
  targetAge: string;
  guideChips: string[];
  minRevisions: number;
  promptGuardrail: string;
}

export interface GrowthProfile {
  id: string;
  anonCode: string;
  nickname: string;
  interestMemory: string[];
  createdAt: string;
}

export interface ClassSession {
  id: string;
  joinCode: string;
  templateCode: TemplateCode;
  status: SessionStatus;
  safeMode: SafeReviewMode;
  maxQuotaPerSeat: number;
  createdAt: string;
  expireAt: string;
}

export interface StudentSeat {
  id: string;
  sessionId: string;
  groupNo: number;
  growthProfileId: string;
  nickname: string;
  partnerNickname?: string;
  currentRole: StudentRole;
  quotaUsed: number;
}

export interface CreationVersion {
  versionNo: number;
  rawAsrText?: string;
  confirmedText: string;
  critiqueReason?: string;
  outputUrl?: string;
  htmlCode?: string;
  auditStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface Creation {
  id: string;
  growthProfileId: string;
  sourceProduct: ProductSource;
  templateCode: TemplateCode;
  sketchUrl?: string;
  versions: CreationVersion[];
  isFinal: boolean;
}

export interface Reflection {
  creationId: string;
  ideaText: string;
  aiHelpText: string;
  myChangeText: string;
  voiceAudioUrl?: string;
  stickersCount: number;
  teacherBadge?: string;
  teacherComment?: string;
}

/** Product B (qwen-live-harness 裁剪居家端) 白名单安全工具集合 */
export type HomeAllowedTool =
  | 'create_or_revise_artwork'
  | 'generate_sandbox_webapp'
  | 'feynman_quiz_board'
  | 'publish_to_growth_archive';
