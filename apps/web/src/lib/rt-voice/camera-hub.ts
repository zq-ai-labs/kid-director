'use client';

export type FaceCheckStatus = 'faceDetected' | 'noFace' | 'detectorUnavailable';

export type CaptureQualityIssue =
  | 'ok'
  | 'too_dark'
  | 'blank_paper'
  | 'dim'
  | 'glare'
  | 'faint_lines'
  | 'shaky';

export interface LivePreviewInspection {
  qualityScore: number;
  avgLuma: number;
  edgeCoverage: number;
  laplacianVar: number;
  frameDiff: number;
  issue: CaptureQualityIssue;
  hint: string | null;
  canFaintOverride: boolean;
}

export interface CameraCaptureInspection {
  ok: boolean;
  imageDataUrl?: string;
  qualityScore: number;
  faceDetected: boolean;
  faceCheckStatus: FaceCheckStatus;
  issue: CaptureQualityIssue;
  canFaintOverride?: boolean;
  reason?: string;
}

interface FaceDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ boundingBox?: DOMRectReadOnly }>>;
}

type CustomFaceDetectorFn = (canvas: HTMLCanvasElement) => Promise<boolean>;

/**
 * V3-4 端侧像素质量实检（亮度 + 有效边缘覆盖率 + 拉普拉斯方差联合门限）
 * - 纯白/纯灰空白纸因 edgeCoverage≈0、laplacianVar≈0 必然被拦（<0.22），彻底封堵旧版 0.45 假高分
 * - 极暗（avgLuma<18）硬拒；偏暗（<45）/ 反光（>235）/ 淡铅笔线给柔和提示或淡线放行阀
 */
export function evaluatePixelQuality(
  data: Uint8ClampedArray,
  w: number,
  h: number
): {
  qualityScore: number;
  avgLuma: number;
  edgeCoverage: number;
  laplacianVar: number;
  issue: CaptureQualityIssue;
  hint: string | null;
  canFaintOverride: boolean;
} {
  if (w < 8 || h < 8) {
    return {
      qualityScore: 0,
      avgLuma: 0,
      edgeCoverage: 0,
      laplacianVar: 0,
      issue: 'too_dark',
      hint: '画面太小，请重新对准纸面草图。',
      canFaintOverride: false,
    };
  }

  const rx = Math.floor(w * 0.15);
  const ry = Math.floor(h * 0.15);
  const rw = Math.max(8, Math.floor(w * 0.7));
  const rh = Math.max(8, Math.floor(h * 0.7));
  const step = Math.max(1, Math.floor(Math.min(rw, rh) / 60));

  let lumaSum = 0;
  let edgeHits = 0;
  let lapSum = 0;
  let lapSqSum = 0;
  let samples = 0;

  const lumaAt = (px: number, py: number) => {
    const idx = (py * w + px) * 4;
    return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  };

  for (let y = ry + 1; y < ry + rh - 1; y += step) {
    for (let x = rx + 1; x < rx + rw - 1; x += step) {
      const c = lumaAt(x, y);
      const l = lumaAt(x - 1, y);
      const r = lumaAt(x + 1, y);
      const u = lumaAt(x, y - 1);
      const d = lumaAt(x, y + 1);
      const grad = Math.abs(c - r) + Math.abs(c - d);
      const lap = Math.abs(4 * c - l - r - u - d);

      lumaSum += c;
      if (grad >= 14) edgeHits += 1;
      lapSum += lap;
      lapSqSum += lap * lap;
      samples += 1;
    }
  }

  if (samples === 0) {
    return {
      qualityScore: 0,
      avgLuma: 0,
      edgeCoverage: 0,
      laplacianVar: 0,
      issue: 'too_dark',
      hint: '未能采样到有效画面，请重试。',
      canFaintOverride: false,
    };
  }

  const avgLuma = lumaSum / samples;
  const edgeCoverage = edgeHits / samples;
  const lapMean = lapSum / samples;
  const laplacianVar = Math.max(0, lapSqSum / samples - lapMean * lapMean);

  // 1. 全黑/遮挡镜头硬拒
  if (avgLuma < 18) {
    return {
      qualityScore: 0.05,
      avgLuma,
      edgeCoverage,
      laplacianVar,
      issue: 'too_dark',
      hint: '画面太暗或镜头被挡住啦，请打开台灯或挪到明亮处再拍。',
      canFaintOverride: false,
    };
  }

  // 2. 纯白/纯灰空白纸 100% 硬拒（无有效线条与纹理）
  if (edgeCoverage < 0.008 && laplacianVar < 12) {
    return {
      qualityScore: Number(Math.min(0.18, edgeCoverage * 18).toFixed(2)),
      avgLuma,
      edgeCoverage,
      laplacianVar,
      issue: 'blank_paper',
      hint: '看起来像一张空白纸哦，请对准已经画好线条的草图区域再拍！',
      canFaintOverride: false,
    };
  }

  // 3. 乘性综合分：细节密度决定上限，杜绝纯亮度拉高分
  const lumaFactor =
    avgLuma < 45 ? 0.65 : avgLuma > 235 ? 0.72 : 1.0;
  const edgeFactor = Math.min(1, edgeCoverage / 0.06);
  const lapFactor = Math.min(1, Math.sqrt(laplacianVar) / 14);
  const detailFactor = 0.55 * edgeFactor + 0.45 * lapFactor;
  const qualityScore = Number(Math.min(1, Math.max(0.05, lumaFactor * detailFactor)).toFixed(2));

  if (avgLuma < 45) {
    return {
      qualityScore,
      avgLuma,
      edgeCoverage,
      laplacianVar,
      issue: 'dim',
      hint: '光线稍微偏暗，靠近台灯或窗边会让 AI 看得更清楚哦。',
      canFaintOverride: qualityScore >= 0.22 && qualityScore < 0.35,
    };
  }

  if (avgLuma > 235) {
    return {
      qualityScore,
      avgLuma,
      edgeCoverage,
      laplacianVar,
      issue: 'glare',
      hint: '纸面有点反光，轻轻歪一点角度避开强光就更清晰啦。',
      canFaintOverride: qualityScore >= 0.22 && qualityScore < 0.35,
    };
  }

  if (qualityScore < 0.35) {
    return {
      qualityScore,
      avgLuma,
      edgeCoverage,
      laplacianVar,
      issue: 'faint_lines',
      hint: '铅笔线条有点淡，可以凑近拍，或点下方「线条较淡，确认使用」。',
      canFaintOverride: qualityScore >= 0.22,
    };
  }

  return {
    qualityScore,
    avgLuma,
    edgeCoverage,
    laplacianVar,
    issue: 'ok',
    hint: null,
    canFaintOverride: false,
  };
}

/**
 * 单例按需短租 CameraHub（V2 第 4.4 节 + V3-4 拍前实检与零泄轨加固）
 * - C0 零开轨；仅 C1 拍照时短暂申请视频轨，拍完/取消/关窗/失焦立即 track.stop() 关灯释放
 * - 预览期复用单张 160×120 离屏 Canvas 实检（<5ms/帧，绝不落库任何低光统计）
 * - 明确区分 faceDetected / noFace / detectorUnavailable（iPad Safari 无 API 时诚实走人工确认）
 */
export class CameraHub {
  private activeStream: MediaStream | null = null;
  private customFaceDetector: CustomFaceDetectorFn | null = null;
  private previewCanvas: HTMLCanvasElement | null = null;
  private previewCtx: CanvasRenderingContext2D | null = null;
  private prevPreviewLuma: Uint8Array | null = null;

  setCustomFaceDetector(fn: CustomFaceDetectorFn | null): void {
    this.customFaceDetector = fn;
  }

  get isCameraActive(): boolean {
    return Boolean(this.activeStream?.getTracks().some((t) => t.readyState === 'live'));
  }

  /** 检查当前浏览器是否具备本地人脸检测 API */
  isLocalFaceDetectorAvailable(): boolean {
    if (this.customFaceDetector) return true;
    if (typeof window === 'undefined') return false;
    const win = window as unknown as { FaceDetector?: unknown };
    return typeof win.FaceDetector === 'function';
  }

  async acquireForC1Preview(): Promise<{ stream: MediaStream; faceDetectorAvailable: boolean } | { error: string }> {
    this.releaseAll();
    if (typeof window === 'undefined' || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      return {
        error: '当前非 HTTPS 安全环境或设备无摄像头，请点击「选本地照片」直接上传纸面作品照片。',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      this.activeStream = stream;
      return { stream, faceDetectorAvailable: this.isLocalFaceDetectorAvailable() };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : '无法打开摄像头，请检查权限或改为上传本地照片。',
      };
    }
  }

  /**
   * V3-4 预览期 500ms 复用 160×120 离屏 Canvas 软体检（亮度 + 防抖帧差 + 边缘覆盖率，单帧 <5ms）
   */
  inspectPreviewFrame(video: HTMLVideoElement): LivePreviewInspection | null {
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    if (!this.previewCanvas) {
      this.previewCanvas = document.createElement('canvas');
      this.previewCanvas.width = 160;
      this.previewCanvas.height = 120;
      this.previewCtx = this.previewCanvas.getContext('2d', { willReadFrequently: true });
    }
    const ctx = this.previewCtx;
    if (!ctx) return null;

    const w = 160;
    const h = 120;
    ctx.drawImage(video, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const qual = evaluatePixelQuality(img.data, w, h);

    // 帧间差分防抖（每 4 像素采样一次）
    const sampleCount = (w * h) >> 2;
    const curLuma = new Uint8Array(sampleCount);
    let diffSum = 0;
    let j = 0;
    for (let i = 0; i < img.data.length && j < sampleCount; i += 16) {
      const lum = (img.data[i] * 77 + img.data[i + 1] * 150 + img.data[i + 2] * 29) >> 8;
      curLuma[j] = lum;
      if (this.prevPreviewLuma && this.prevPreviewLuma.length === sampleCount) {
        diffSum += Math.abs(lum - this.prevPreviewLuma[j]);
      }
      j += 1;
    }
    const frameDiff = this.prevPreviewLuma ? diffSum / Math.max(1, j) : 0;
    this.prevPreviewLuma = curLuma;

    if (frameDiff > 22 && qual.issue === 'ok') {
      return {
        ...qual,
        frameDiff,
        issue: 'shaky',
        hint: '镜头有点晃动哦，双手稳住 1 秒再咔嚓拍下！',
      };
    }

    return {
      ...qual,
      frameDiff,
    };
  }

  /**
   * 对视频元素或已上传图片执行 C1 高清采样、联合清晰度实检、本地人脸拒拍与 EXIF 清除，并立即释放镜头
   */
  async captureAndInspect(
    source: HTMLVideoElement | HTMLImageElement,
    opts?: { allowFaintOverride?: boolean }
  ): Promise<CameraCaptureInspection> {
    try {
      const rawW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const rawH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (!rawW || !rawH) {
        return {
          ok: false,
          qualityScore: 0,
          faceDetected: false,
          faceCheckStatus: 'detectorUnavailable',
          issue: 'too_dark',
          reason: '未能获取有效画面，请重试。',
        };
      }

      const maxEdge = 1280;
      const scale = Math.min(1, maxEdge / Math.max(rawW, rawH));
      const w = Math.max(1, Math.round(rawW * scale));
      const h = Math.max(1, Math.round(rawH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        return {
          ok: false,
          qualityScore: 0,
          faceDetected: false,
          faceCheckStatus: 'detectorUnavailable',
          issue: 'too_dark',
          reason: '浏览器画布不可用',
        };
      }
      // Canvas 重绘天然剥离全部 EXIF（GPS/设备信息）
      ctx.drawImage(source, 0, 0, w, h);

      // 1. 少儿合规红线：端侧本地人脸检测拒拍（明确区分 faceDetected / noFace / detectorUnavailable）
      const faceCheckStatus = await this.detectFaceLocally(canvas);
      if (faceCheckStatus === 'faceDetected') {
        return {
          ok: false,
          qualityScore: 0,
          faceDetected: true,
          faceCheckStatus,
          issue: 'ok',
          reason: '检测到画面中有人脸，请仅对准纸面手绘草图重拍（少儿隐私硬红线：绝不上传儿童人脸）。',
        };
      }

      // 2. 端侧联合清晰度实检（亮度 + 有效边缘覆盖率 + 拉普拉斯方差）
      const imgData = ctx.getImageData(0, 0, w, h);
      const qual = evaluatePixelQuality(imgData.data, w, h);

      // 全黑或纯空白纸一律硬拒，不允许淡线放行绕过
      if (qual.issue === 'too_dark' || qual.issue === 'blank_paper') {
        return {
          ok: false,
          qualityScore: qual.qualityScore,
          faceDetected: false,
          faceCheckStatus,
          issue: qual.issue,
          canFaintOverride: false,
          reason: qual.hint || '画面未检测到有效手绘线条，请对准纸面草图重拍。',
        };
      }

      const threshold = opts?.allowFaintOverride ? 0.22 : 0.35;
      if (qual.qualityScore < threshold) {
        return {
          ok: false,
          qualityScore: qual.qualityScore,
          faceDetected: false,
          faceCheckStatus,
          issue: qual.issue,
          canFaintOverride: qual.canFaintOverride,
          reason: qual.hint || '纸面草图线条略淡，请凑近重拍或点击「线条较淡，确认使用」。',
        };
      }

      const imageDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      return {
        ok: true,
        imageDataUrl,
        qualityScore: qual.qualityScore,
        faceDetected: false,
        faceCheckStatus,
        issue: qual.issue,
      };
    } finally {
      // 拍完即释：强制关灯释放全部本地视频轨道
      this.releaseAll();
    }
  }

  releaseAll(): void {
    this.prevPreviewLuma = null;
    if (!this.activeStream) return;
    for (const track of this.activeStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    this.activeStream = null;
  }

  private async detectFaceLocally(canvas: HTMLCanvasElement): Promise<FaceCheckStatus> {
    if (this.customFaceDetector) {
      const hit = await this.customFaceDetector(canvas);
      return hit ? 'faceDetected' : 'noFace';
    }
    const win = window as unknown as { FaceDetector?: new (opts?: { fastMode?: boolean }) => FaceDetectorLike };
    if (typeof win.FaceDetector === 'function') {
      try {
        const detector = new win.FaceDetector({ fastMode: true });
        const faces = await detector.detect(canvas);
        return faces.length > 0 ? 'faceDetected' : 'noFace';
      } catch {
        return 'detectorUnavailable';
      }
    }
    return 'detectorUnavailable';
  }
}

export const sharedCameraHub = new CameraHub();
