import React, { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { Texture } from "three";
import { createFeltMaterial, createFeltTextures } from "./visuals/felt";
import type { FeltTextureSet } from "./visuals/felt";
import { StudioLighting } from "./visuals/SceneSetup";

export type ProbeKind =
  | "basic"
  | "minimal"
  | "tiny"
  | "canvas-default"
  | "canvas-srgb"
  | "canvas-repeat"
  | "canvas-aniso"
  | "no-aniso"
  | "no-mipmap"
  | "image"
  | "standard"
  | "physical"
  | "studio-noshadow"
  | "studio";
type SceneKind = Exclude<ProbeKind, "image">;
type ProbeMaterial = MeshBasicMaterial | MeshStandardMaterial | MeshPhysicalMaterial;

function useProbeReady(kind: ProbeKind) {
  const { gl, invalidate } = useThree();
  const readyFrames = useRef(0);
  useEffect(() => {
    readyFrames.current = 0;
    delete gl.domElement.dataset.sceneReady;
    gl.domElement.dataset.probeKind = kind;
    invalidate();
  }, [gl, invalidate, kind]);
  useFrame(() => {
    if (readyFrames.current >= 3) return;
    readyFrames.current += 1;
    console.warn(`[felt-probe] ${kind} frame ${readyFrames.current}`);
    if (readyFrames.current === 3) gl.domElement.dataset.sceneReady = "true";
    else invalidate();
  });
}

function DirectLights() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <directionalLight position={[-3, 2, 3]} intensity={0.35} color="#cfe8d4" />
      <spotLight position={[2, 5, -2]} intensity={18} angle={Math.PI / 4} color="#fff8e7" penumbra={0.4} castShadow={false} />
    </>
  );
}

function ProbeScene({ kind }: { kind: SceneKind }) {
  const { gl } = useThree();
  const textures = useMemo<FeltTextureSet | null>(() => {
    if (kind === "minimal" || kind === "tiny") return null;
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
    } else if (kind === "physical" || kind === "studio" || kind === "studio-noshadow") {
      result = createFeltMaterial(textures!, "high");
    } else {
      let map: Texture;
      if (kind === "tiny") {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 2;
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#1c5c38";
        context.fillRect(0, 0, 2, 2);
        map = new CanvasTexture(canvas);
        map.colorSpace = SRGBColorSpace;
        map.wrapS = map.wrapT = RepeatWrapping;
        map.repeat.set(8, 8);
        map.anisotropy = 8;
      } else if (kind === "basic" || kind === "no-aniso" || kind === "no-mipmap") {
        map = textures!.albedo;
        if (kind === "no-aniso") map.anisotropy = 1;
        if (kind === "no-mipmap") {
          map.generateMipmaps = false;
          map.minFilter = LinearFilter;
        }
        map.needsUpdate = true;
      } else {
        map = new CanvasTexture(textures!.albedo.image);
        if (kind !== "canvas-default") map.colorSpace = SRGBColorSpace;
        if (kind === "canvas-repeat") {
          map.wrapS = map.wrapT = RepeatWrapping;
          map.repeat.set(8, 8);
        }
        if (kind === "canvas-aniso") map.anisotropy = 8;
        map.needsUpdate = true;
      }
      result = new MeshBasicMaterial({ map });
    }
    console.warn(`[felt-probe] ${kind} material ${(performance.now() - startedAt).toFixed(1)} ms`);
    return result;
  }, [kind, textures]);

  useProbeReady(kind);
  useEffect(() => () => {
    if (material instanceof MeshBasicMaterial && material.map && (!textures || !Object.values(textures).includes(material.map))) {
      material.map.dispose();
    }
    material.dispose();
    if (textures) Object.values(textures).forEach((texture) => texture.dispose());
  }, [material, textures]);

  const studio = kind === "studio" || kind === "studio-noshadow";
  const direct = kind === "minimal" || kind === "standard" || kind === "physical";
  return (
    <>
      <color attach="background" args={["#0b120e"]} />
      {studio ? <StudioLighting shadowMapSize={1024} /> : direct ? <DirectLights /> : null}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow={kind === "studio"}>
        <planeGeometry args={[8, 8]} />
        <primitive object={material} attach="material" />
      </mesh>
    </>
  );
}

function ImageProbeScene() {
  const { gl } = useThree();
  const source = useMemo(() => createFeltTextures(512, Math.min(8, gl.capabilities.getMaxAnisotropy())), [gl]);
  const url = useMemo(() => (source.albedo.image as HTMLCanvasElement).toDataURL("image/png"), [source]);
  const loaded = useTexture(url);
  const material = useMemo(() => {
    loaded.wrapS = loaded.wrapT = RepeatWrapping;
    loaded.repeat.set(8, 8);
    loaded.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    loaded.colorSpace = SRGBColorSpace;
    loaded.generateMipmaps = true;
    loaded.minFilter = LinearMipmapLinearFilter;
    loaded.needsUpdate = true;
    return new MeshBasicMaterial({ map: loaded });
  }, [gl, loaded]);
  useProbeReady("image");
  useEffect(() => () => {
    material.dispose();
    loaded.dispose();
    Object.values(source).forEach((texture) => texture.dispose());
  }, [loaded, material, source]);
  return (
    <>
      <color attach="background" args={["#0b120e"]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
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
          {kind === "image" ? <ImageProbeScene /> : <ProbeScene kind={kind} />}
        </Suspense>
      </Canvas>
    </div>
  );
}
