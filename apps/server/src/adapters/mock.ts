import type { TemplateCode } from '@kid-director/shared';
import type {
  ArtworkGenerateInput,
  ArtworkGenerateResult,
  AsrCorrectionResult,
  ModelAdapter,
} from './types.js';

const MOCK_FIXES: Array<[string, string]> = [
  ['星师', '醒狮'],
  ['马莲', '马年'],
  ['白鹿', '白鹭'],
];

/** 零费用离线演示适配器：无 API Key 即可跑通完整课堂与测试闭环 */
export class MockModelAdapter implements ModelAdapter {
  readonly providerName = 'mock' as const;

  async correctChildSpeech(rawText: string, _templateCode: TemplateCode): Promise<AsrCorrectionResult> {
    let correctedText = rawText.trim();
    const corrections: Array<{ from: string; to: string }> = [];

    for (const [from, to] of MOCK_FIXES) {
      if (correctedText.includes(from)) {
        correctedText = correctedText.replaceAll(from, to);
        corrections.push({ from, to });
      }
    }

    return { rawText, correctedText, corrections };
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    return {
      imageUrl: input.previousImageUrl ? '/mock/v2-final.jpg' : '/mock/v1-draft.jpg',
      safePromptUsed: `[KidSafe:${input.templateCode}] ${input.prompt}`,
      provider: 'mock',
    };
  }
}
