import type {
  AiProviderName,
  AsrCorrectionResult,
  ClassroomInsightsResponse,
  ComicPanel,
  CritiqueHelperResponse,
  InspirationResponse,
  LiveEasterEggResponse,
  ParentGrowthSummaryResponse,
  SpeechTranscribeResult,
  SpeechTtsResult,
  TemplateCode,
} from '@kid-director/shared';

export interface ArtworkGenerateInput {
  prompt: string;
  templateCode: TemplateCode;
  previousImageUrl?: string;
  critiqueReason?: string;
  isRevision: boolean;
}

export interface ArtworkGenerateResult {
  imageUrl: string;
  safePromptUsed: string;
  provider: AiProviderName;
  estimatedCostCents: number;
}

export interface ComicGenerateInput {
  prompt: string;
  panelDrafts?: [string, string, string];
  critiqueReason?: string;
  targetPanelNo?: 1 | 2 | 3;
  isRevision: boolean;
  previousPanels?: ComicPanel[];
}

export interface ComicGenerateResult {
  panels: ComicPanel[];
  coverUrl: string;
  provider: AiProviderName;
  estimatedCostCents: number;
}

export interface WebappGenerateInput {
  prompt: string;
  critiqueReason?: string;
  isRevision: boolean;
  previousHtml?: string;
}

export interface WebappGenerateResult {
  htmlCode: string;
  summaryNote: string;
  provider: AiProviderName;
  estimatedCostCents: number;
}

export interface SketchLiveInput {
  questionText: string;
  sketchDataUrl?: string;
  studentNickname?: string;
  templateCode: TemplateCode;
}

export interface CompanionReplyInput {
  mode: 'create' | 'feynman';
  userMessage: string;
  childNickname?: string;
  matchedMemories?: string[];
  feynmanTopic?: string;
  feynmanProblem?: string;
  feynmanStep?: 1 | 2 | 3;
}

export interface CompanionReplyResult {
  replyText: string;
  tag: string;
  provider: AiProviderName;
}

export interface ModelAdapter {
  readonly providerName: AiProviderName;
  readonly llmModel: string;
  readonly realtimeModel: string;
  readonly realtimeReady: boolean;

  correctChildSpeech(rawText: string, templateCode: TemplateCode): Promise<AsrCorrectionResult>;
  transcribeChildAudio(input: {
    audioDataUrl?: string;
    hintText?: string;
    templateCode: TemplateCode;
  }): Promise<SpeechTranscribeResult>;
  synthesizeChildSpeech(text: string): Promise<SpeechTtsResult>;
  generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult>;
  generateOrReviseComic3Panel(input: ComicGenerateInput): Promise<ComicGenerateResult>;
  generateSandboxWebapp(input: WebappGenerateInput): Promise<WebappGenerateResult>;
  analyzeSketchLive(input: SketchLiveInput): Promise<LiveEasterEggResponse>;
  generateCompanionReply?(input: CompanionReplyInput): Promise<CompanionReplyResult>;
  generateInspirationHints?(input: {
    templateCode: TemplateCode;
    currentText?: string;
  }): Promise<InspirationResponse>;
  generateCritiqueSuggestions?(input: {
    templateCode: TemplateCode;
    currentPrompt: string;
    vagueCritique?: string;
  }): Promise<CritiqueHelperResponse>;
  generateClassroomInsights?(input: {
    sessionTitle: string;
    templateCode: TemplateCode;
    revisedRatePercent: number;
    pendingAlertsCount: number;
    seatsSummary: Array<{
      groupNo: number;
      nickname: string;
      partnerNickname: string;
      step: number;
      status: string;
      versionsCount: number;
      workTitle: string;
      statusNote: string;
    }>;
  }): Promise<ClassroomInsightsResponse>;
  generateParentGrowthSummary?(input: {
    nickname: string;
    anonCode: string;
    interestMemory: string[];
    worksSummary: Array<{
      title: string;
      sourceProduct: string;
      versionsCount: number;
      myChangeText: string;
      teacherBadge: string;
    }>;
  }): Promise<ParentGrowthSummaryResponse>;
}
