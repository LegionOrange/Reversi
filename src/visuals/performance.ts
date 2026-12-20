export const PERFORMANCE_SAMPLE_CAPACITY = 240;

export type FrameTimeStatistics = {
  medianMs: number | null;
  p95Ms: number | null;
  sampleCount: number;
  totalFrames: number;
};

export type PerformanceSnapshot = FrameTimeStatistics & {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  pixelRatio: number;
  bufferWidth: number;
  bufferHeight: number;
};

export const EMPTY_PERFORMANCE_SNAPSHOT: PerformanceSnapshot = {
  medianMs: null,
  p95Ms: null,
  sampleCount: 0,
  totalFrames: 0,
  calls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  pixelRatio: 1,
  bufferWidth: 0,
  bufferHeight: 0,
};

/** Fixed-capacity rolling sampler; sorting happens only when publishing. */
export class FrameTimeSampler {
  private values = new Float32Array(PERFORMANCE_SAMPLE_CAPACITY);
  private cursor = 0;
  private count = 0;
  private frames = 0;

  add(frameTimeMs: number): void {
    if (!Number.isFinite(frameTimeMs) || frameTimeMs <= 0) return;
    this.values[this.cursor] = frameTimeMs;
    this.cursor = (this.cursor + 1) % PERFORMANCE_SAMPLE_CAPACITY;
    this.count = Math.min(this.count + 1, PERFORMANCE_SAMPLE_CAPACITY);
    this.frames += 1;
  }

  snapshot(): FrameTimeStatistics {
    if (this.count === 0) {
      return { medianMs: null, p95Ms: null, sampleCount: 0, totalFrames: this.frames };
    }

    const sorted = Array.from(this.values.slice(0, this.count)).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const medianMs = sorted.length % 2 === 1
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
    const p95Index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);

    return {
      medianMs,
      p95Ms: sorted[p95Index],
      sampleCount: sorted.length,
      totalFrames: this.frames,
    };
  }
}
