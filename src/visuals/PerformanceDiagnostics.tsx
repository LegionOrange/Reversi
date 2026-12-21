import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { FrameTimeSampler, EMPTY_PERFORMANCE_SNAPSHOT } from "./performance";
import type { PerformanceSnapshot } from "./performance";

export type PerformanceSampleTarget = { current: PerformanceSnapshot };

/** Runs only when explicitly mounted by the ?perf=1 query path. */
export function PerformanceRecorder({ target }: { target: PerformanceSampleTarget }) {
  const gl = useThree((state) => state.gl);
  const sampler = useMemo(() => new FrameTimeSampler(), []);
  const lastPublishedAt = useRef(0);
  const renderedFrames = useRef(0);

  useEffect(() => {
    const element = gl.domElement;
    renderedFrames.current = 0;
    element.dataset.perfFrames = "0";
    return () => { delete element.dataset.perfFrames; };
  }, [gl]);

  useEffect(() => {
    const previousAutoReset = gl.info.autoReset;
    // Accumulate every render pass instead of reporting only the last pass.
    gl.info.autoReset = false;
    return () => { gl.info.autoReset = previousAutoReset; };
  }, [gl]);

  useFrame((state, delta) => {
    renderedFrames.current += 1;
    gl.domElement.dataset.perfFrames = String(renderedFrames.current);
    sampler.add(delta * 1000);
    const info = gl.info;
    const calls = info.render.calls;
    const triangles = info.render.triangles;
    const geometries = info.memory.geometries;
    const textures = info.memory.textures;
    // Read the completed interval, then start a clean interval for the next frame.
    info.reset();

    const now = state.clock.elapsedTime * 1000;
    // Publish the initial demand frames even when reduced motion stops at once.
    if (renderedFrames.current > 3 && now - lastPublishedAt.current < 500) return;
    lastPublishedAt.current = now;

    target.current = {
      ...sampler.snapshot(),
      calls,
      triangles,
      geometries,
      textures,
      pixelRatio: gl.getPixelRatio(),
      bufferWidth: gl.domElement.width,
      bufferHeight: gl.domElement.height,
    };
  });

  return null;
}

const integer = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 0 });
const decimal = (value: number | null) => value === null ? "–" : value.toFixed(1);

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#72c495]/10 py-1 last:border-0">
      <dt className="text-[10px] text-[#899a90]">{label}</dt>
      <dd className="font-mono text-[11px] text-[#e2ebe5]">{value}</dd>
    </div>
  );
}

/** Isolated React updates: the game and Canvas do not re-render for the panel. */
export function PerformancePanel({ target }: { target: PerformanceSampleTarget }) {
  const [snapshot, setSnapshot] = useState<PerformanceSnapshot>(target.current ?? EMPTY_PERFORMANCE_SNAPSHOT);

  useEffect(() => {
    const timer = window.setInterval(() => setSnapshot(target.current), 500);
    return () => window.clearInterval(timer);
  }, [target]);

  return (
    <aside
      className="absolute left-3 top-3 z-30 w-64 rounded-2xl border border-[#72c495]/30 bg-[#101713]/95 p-4 shadow-2xl backdrop-blur-md"
      aria-label="Prestandadiagnostik"
      data-testid="performance-panel"
      data-sample-count={snapshot.sampleCount}
      data-performance={JSON.stringify(snapshot)}
    >
      <div className="mb-2 text-[9px] uppercase tracking-[0.2em] text-[#899a90]">?perf=1</div>
      <h2 className="mb-3 font-serif text-lg text-[#f2f6f3]">Prestandadiagnostik</h2>
      <dl>
        <Metric label="Frame ms · median" value={decimal(snapshot.medianMs)} />
        <Metric label="Frame ms · p95" value={decimal(snapshot.p95Ms)} />
        <Metric label="Rullande / totalt" value={`${snapshot.sampleCount} / ${snapshot.totalFrames}`} />
        <Metric label="Draw calls" value={integer.format(snapshot.calls)} />
        <Metric label="Trianglar" value={integer.format(snapshot.triangles)} />
        <Metric label="Geometrier / texturer" value={`${integer.format(snapshot.geometries)} / ${integer.format(snapshot.textures)}`} />
        <Metric label="Pixelratio" value={snapshot.pixelRatio.toFixed(2)} />
        <Metric label="Buffer" value={`${snapshot.bufferWidth}×${snapshot.bufferHeight}`} />
      </dl>
      <p className="mt-3 border-t border-[#72c495]/10 pt-2 text-[9px] leading-relaxed text-[#899a90]">
        Högst 240 R3F-delta. renderer.info avser senast renderade bildruta. Värdena är mätdata, inte automatiska kvalitetsgränser eller isolerad GPU-tid.
      </p>
    </aside>
  );
}
