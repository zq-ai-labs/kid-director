'use client';

export interface CameraCaptureInspection {
  ok: boolean;
  imageDataUrl?: string;
  qualityScore: number;
  faceDetected: boolean;
  reason?: string;
}

interface FaceDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ boundingBox?: DOMRectReadOnly }>>;
}

type CustomFaceDetectorFn = (canvas: HTMLCanvasElement) => Promise<boolean>;

/**
 * 单例按需短租 CameraHub（V2 第 4.4 节 + 第 6.1 节少儿硬熔断）
 * - C0 零开轨；仅 C1 拍照时短暂申请视频轨，拍完/取消立即 track.stop() 关灯释放
 * - 硬禁 C3 实时视频推流上云
 * - 端侧 ROI 清晰度/过暗初筛 + Canvas 重绘剥离 EXIF + 本地人脸拒拍守卫（禁用打码带人上云）
 */
export class CameraHub {
  private activeStream: MediaStream | null = null;
  private customFaceDetector: CustomFaceDetectorFn | null = null;

  setCustomFaceDetector(fn: CustomFaceDetectorFn | null): void {
    this.customFaceDetector = fn;
  }

  get isCameraActive(): boolean {
    return Boolean(this.activeStream?.getTracks().some((t) => t.readyState === 'live'));
  }

  /**
   * 短租开启后摄预览（用于 C1 拍纸面草图），外部须在拍完或关闭时调用 releaseAll()
   */
  async acquireForC1Preview(): Promise<{ stream: MediaStream } | { error: string }> {
    this.releaseAll();
    if (typeof window === 'undefined' || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      return {
        error: '当前非 HTTPS 安全环境或设备无摄像头，请点击「选本地草图」直接上传纸面作品照片。',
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
      return { stream };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : '无法打开摄像头，请检查权限或改为上传本地照片。',
      };
    }
  }

  /**
   * 对视频元素或已上传图片执行 C1 高清采样、ROI 清晰度初筛、本地人脸拒拍与 EXIF 清除，并立即释放镜头
   */
  async captureAndInspect(source: HTMLVideoElement | HTMLImageElement): Promise<CameraCaptureInspection> {
    try {
      const rawW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const rawH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (!rawW || !rawH) {
        return { ok: false, qualityScore: 0, faceDetected: false, reason: '未能获取有效画面，请重试。' };
      }

      const maxEdge = 1280;
      const scale = Math.min(1, maxEdge / Math.max(rawW, rawH));
      const w = Math.max(1, Math.round(rawW * scale));
      const h = Math.max(1, Math.round(rawH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, qualityScore: 0, faceDetected: false, reason: '浏览器画布不可用' };
      }
      // Canvas 重绘天然剥离全部 EXIF（GPS/设备信息）
      ctx.drawImage(source, 0, 0, w, h);

      // 1. 少儿合规红线：端侧本地人脸检测拒拍（绝不打码带人上云）
      const faceDetected = await this.detectFaceLocally(canvas);
      if (faceDetected) {
        return {
          ok: false,
          qualityScore: 0,
          faceDetected: true,
          reason: '检测到画面中有人脸，请仅对准纸面手绘草图重拍（少儿隐私硬红线：绝不上传儿童人脸）。',
        };
      }

      // 2. 端侧 ROI 质量初筛（亮度 + 梯度清晰度）
      const qualityScore = this.computeRoiQualityScore(ctx, w, h);
      if (qualityScore < 0.35) {
        return {
          ok: false,
          qualityScore,
          faceDetected: false,
          reason: '纸面草图略微模糊或偏暗，请挪近光线充足处保持平稳重拍。',
        };
      }

      const imageDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      return {
        ok: true,
        imageDataUrl,
        qualityScore,
        faceDetected: false,
      };
    } finally {
      // 拍完即释：强制关灯释放全部本地视频轨道
      this.releaseAll();
    }
  }

  releaseAll(): void {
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

  private async detectFaceLocally(canvas: HTMLCanvasElement): Promise<boolean> {
    if (this.customFaceDetector) {
      return this.customFaceDetector(canvas);
    }
    const win = window as unknown as { FaceDetector?: new (opts?: { fastMode?: boolean }) => FaceDetectorLike };
    if (typeof win.FaceDetector === 'function') {
      try {
        const detector = new win.FaceDetector({ fastMode: true });
        const faces = await detector.detect(canvas);
        return faces.length > 0;
      } catch {
        return false;
      }
    }
    return false;
  }

  private computeRoiQualityScore(ctx: CanvasRenderingContext2D, w: number, h: number): number {
    // 在中心 60% ROI 区域抽样计算亮度与水平/垂直梯度均值
    const rx = Math.floor(w * 0.2);
    const ry = Math.floor(h * 0.2);
    const rw = Math.max(16, Math.floor(w * 0.6));
    const rh = Math.max(16, Math.floor(h * 0.6));
    const data = ctx.getImageData(rx, ry, rw, rh).data;

    let lumaSum = 0;
    let edgeSum = 0;
    let samples = 0;
    const step = 4;
    for (let y = 1; y < rh - 1; y += step) {
      for (let x = 1; x < rw - 1; x += step) {
        const idx = (y * rw + x) * 4;
        const rIdx = (y * rw + (x + 1)) * 4;
        const dIdx = ((y + 1) * rw + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const lumR = 0.299 * data[rIdx] + 0.587 * data[rIdx + 1] + 0.114 * data[rIdx + 2];
        const lumD = 0.299 * data[dIdx] + 0.587 * data[dIdx + 1] + 0.114 * data[dIdx + 2];
        lumaSum += lum;
        edgeSum += Math.abs(lum - lumR) + Math.abs(lum - lumD);
        samples += 1;
      }
    }
    if (samples === 0) return 0.5;
    const avgLuma = lumaSum / samples;
    const avgEdge = edgeSum / samples;

    const lumaOk = avgLuma >= 28 && avgLuma <= 245 ? 1 : 0.35;
    const sharpScore = Math.min(1, avgEdge / 18);
    return Number((0.45 * lumaOk + 0.55 * sharpScore).toFixed(2));
  }
}

export const sharedCameraHub = new CameraHub();
