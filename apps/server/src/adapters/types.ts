import type {
  AsrCorrectionResult,
  ComicPanel,
  LiveEasterEggResponse,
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
  provider: 'mock' | 'dashscope';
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
}
