import React, { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ACESFilmicToneMapping,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
} from "three";
import { createFeltMaterial, createFeltTextures } from "./visuals/felt";
import type { FeltTextureSet } from "./visuals/felt";
import { StudioLighting } from "./visuals/SceneSetup";

type ProbeKind = "basic" | "minimal" | "standard" | "physical" | "studio-noshadow" | "studio";
type ProbeMaterial = MeshBasicMaterial | MeshStandardMaterial | MeshPhysicalMaterial;

function DirectLights() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <directionalLight position={[-3, 2, 3]} intensity={0.35} color="#cfe8d4" />
      <spotLight
        position={[2, 5, -2]}
        intensity={18}
        angle={Math.PI / 4}
        color="#fff8e7"
        penumbra={0.4}
        castShadow={false}
      />
    </>
  );
}

function ProbeScene({ kind }: { kind: ProbeKind }) {
  const { gl, invalidate } = useThree();
  const readyFrames = useRef(0);
  const textures = useMemo<FeltTextureSet | null>(() => {
    if (kind === "minimal") return null;
    const startedAt = performance.now();
    const result = createFeltTextures(512, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    console.warn(`[felt-probe] ${kind} textures ${(performance.now() - startedAt).toFixed(1)} ms`);
    return result;
  }, [gl, kind]);

  const material = useMemo<ProbeMaterial>(() => {
    const startedAt = performance.now();
    let result: ProbeMaterial;
    if (kind === "minimal") {
      result = new MeshPhysicalMaterial({ color: "#1c5c38", roughness: 1, metalness: 0 });
    } else if (kind === "basic") {
      result = new MeshBasicMaterial({ map: textures!.albedo });
    } else if (kind === "standard") {
      result = new MeshStandardMaterial({
        map: textures!.albedo,
        bumpMap: textures!.bump,
        bumpScale: 0.015,
        roughnessMap: textures!.roughness,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0,
      });
    } else {
      result = createFeltMaterial(textures!, "high");
    }
    console.warn(`[felt-probe] ${kind} material ${(performance.now() - startedAt).toFixed(1)} ms`);
    return result;
  }, [kind, textures]);

  useEffect(() => {
    readyFrames.current = 0;
    delete gl.domElement.dataset.sceneReady;
    gl.domElement.dataset.probeKind = kind;
    invalidate();
  }, [gl, invalidate, kind, material]);

  useEffect(() => () => {
    material.dispose();
    if (textures) Object.values(textures).forEach((texture) => texture.dispose());
  }, [material, textures]);

  useFrame(() => {
    if (readyFrames.current >= 3) return;
    readyFrames.current += 1;
    console.warn(`[felt-probe] ${kind} frame ${readyFrames.current}`);
    if (readyFrames.current === 3) gl.domElement.dataset.sceneReady = "true";
    else invalidate();
  });

  const studio = kind === "studio" || kind === "studio-noshadow";
  return (
    <>
      <color attach="background" args={["#0b120e"]} />
      {studio ? <StudioLighting shadowMapSize={1024} /> : kind !== "basic" ? <DirectLights /> : null}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow={kind === "studio"}>
        <planeGeometry args={[8, 8]} />
        <primitive object={material} attach="material" />
      </mesh>
    </>
  );
}

export default function FeltProbe({ kind }: { kind: ProbeKind }) {
  return (
    <div style={{ width: "100vw", height: "100vh", background: "#0b120e" }}>
      <Canvas
        frameloop="demand"
        shadows={kind === "studio"}
        dpr={[1, 2]}
        camera={{ position: [0, 4, 5], fov: 45, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
          gl.shadowMap.type = PCFShadowMap;
        }}
      >
        <Suspense fallback={null}>
          <ProbeScene kind={kind} />
        </Suspense>
      </Canvas>
    </div>
  );
}
