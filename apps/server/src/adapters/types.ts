import type {
  AsrCorrectionResult,
  LiveEasterEggResponse,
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
  provider: 'mock' | 'dashscope';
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
  provider: 'mock' | 'dashscope';
  estimatedCostCents: number;
}

export interface SketchLiveInput {
  questionText: string;
  sketchDataUrl?: string;
  studentNickname?: string;
  templateCode: TemplateCode;
}

export interface ModelAdapter {
  readonly providerName: 'mock' | 'dashscope';
  readonly realtimeModel: string;
  readonly realtimeReady: boolean;

  correctChildSpeech(rawText: string, templateCode: TemplateCode): Promise<AsrCorrectionResult>;
  generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult>;
  generateSandboxWebapp(input: WebappGenerateInput): Promise<WebappGenerateResult>;
  analyzeSketchLive(input: SketchLiveInput): Promise<LiveEasterEggResponse>;
}
