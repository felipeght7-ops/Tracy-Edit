import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export type SegmenterState = 'idle' | 'loading' | 'ready' | 'fallback';

class BackgroundSegmenterService {
  private segmenter: ImageSegmenter | null = null;
  private initPromise: Promise<SegmenterState> | null = null;
  private state: SegmenterState = 'idle';
  private maskCanvas: HTMLCanvasElement;
  private maskCtx: CanvasRenderingContext2D | null;
  private lastRunKey = '';
  private lastRunMs = 0;

  constructor() {
    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = 256;
    this.maskCanvas.height = 144;
    this.maskCtx = this.maskCanvas.getContext('2d', { willReadFrequently: true });
  }

  getState(): SegmenterState {
    return this.state;
  }

  async ensureLoaded(): Promise<SegmenterState> {
    if (this.state === 'ready' || this.state === 'fallback') return this.state;
    if (this.initPromise) return this.initPromise;

    this.state = 'loading';
    this.initPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
        this.segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
        this.state = 'ready';
        return 'ready';
      } catch (err) {
        console.warn('Smart background segmenter fallback active:', err);
        this.state = 'fallback';
        return 'fallback';
      }
    })();

    return this.initPromise;
  }

  // Returns an offscreen alpha-mask canvas (white = foreground subject, black = background)
  getMaskCanvas(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    cacheKey: string,
    minIntervalMs = 45
  ): HTMLCanvasElement | null {
    if (!this.segmenter || this.state !== 'ready' || !this.maskCtx) return null;

    const now = performance.now();
    if (cacheKey === this.lastRunKey && now - this.lastRunMs < minIntervalMs) {
      return this.maskCanvas;
    }

    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    if (!srcW || !srcH) return null;

    try {
      const targetW = 256;
      const targetH = Math.max(96, Math.round((srcH / srcW) * targetW));
      if (this.maskCanvas.width !== targetW || this.maskCanvas.height !== targetH) {
        this.maskCanvas.width = targetW;
        this.maskCanvas.height = targetH;
      }

      const result = this.segmenter.segment(source);
      const confidenceMasks = result.confidenceMasks;
      if (confidenceMasks && confidenceMasks.length > 0) {
        const mask = confidenceMasks[0];
        const mW = mask.width;
        const mH = mask.height;
        const floats = mask.getAsFloat32Array();
        const imgData = this.maskCtx.createImageData(mW, mH);
        const pixels = imgData.data;
        for (let i = 0; i < floats.length; i++) {
          const v = Math.max(0, Math.min(255, Math.round(floats[i] * 255)));
          const p = i * 4;
          pixels[p] = v;
          pixels[p + 1] = v;
          pixels[p + 2] = v;
          pixels[p + 3] = 255;
        }
        const temp = document.createElement('canvas');
        temp.width = mW;
        temp.height = mH;
        const tCtx = temp.getContext('2d');
        if (tCtx) {
          tCtx.putImageData(imgData, 0, 0);
          this.maskCtx.clearRect(0, 0, targetW, targetH);
          this.maskCtx.filter = 'blur(1.5px)';
          this.maskCtx.drawImage(temp, 0, 0, targetW, targetH);
          this.maskCtx.filter = 'none';
        }
        mask.close();
        this.lastRunKey = cacheKey;
        this.lastRunMs = now;
        return this.maskCanvas;
      }
      result.close();
    } catch {
      return null;
    }
    return null;
  }
}

export const bgSegmenter = new BackgroundSegmenterService();
