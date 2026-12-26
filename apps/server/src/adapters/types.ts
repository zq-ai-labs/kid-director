import type { TemplateCode } from '@kid-director/shared';

export interface AsrCorrectionResult {
  rawText: string;
  correctedText: string;
  corrections: Array<{ from: string; to: string }>;
}

export interface ArtworkGenerateInput {
  prompt: string;
  templateCode: TemplateCode;
  previousImageUrl?: string;
  critiqueReason?: string;
}

export interface ArtworkGenerateResult {
  imageUrl: string;
  safePromptUsed: string;
  provider: 'mock' | 'dashscope';
}

export interface ModelAdapter {
  readonly providerName: 'mock' | 'dashscope';
  correctChildSpeech(rawText: string, templateCode: TemplateCode): Promise<AsrCorrectionResult>;
  generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult>;
}
