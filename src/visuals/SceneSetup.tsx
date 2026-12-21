import React, { useCallback, useEffect, useMemo } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import {
  CanvasTexture,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";

export function FeltEdgeOcclusion({ boardTopY }: { boardTopY: number }) {
  const texture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D är inte tillgängligt för kant-AO.");
    const image = context.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = x / (size - 1);
        const v = y / (size - 1);
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const t = Math.max(0, Math.min(1, 1 - edge / 0.12));
        const alpha = t * t * (3 - 2 * t) * 0.12;
        const offset = (y * size + x) * 4;
        image.data[offset + 3] = Math.round(alpha * 255);
      }
    }
    context.putImageData(image, 0, 0);
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    return result;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, boardTopY + 0.0022, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} raycast={() => null}>
      <planeGeometry args={[8, 8]} />
      <meshBasicMaterial map={texture} transparent opacity={0.62} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export function StudioLighting({
  shadowMapSize,
  fillLight = 1,
  roomBrightness = 1,
}: {
  shadowMapSize: number;
  fillLight?: number;
  roomBrightness?: number;
}) {
  return (
    <>
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#1b1e1c"]} />
        <Lightformer form="rect" intensity={3.4} color="#fff0d8" position={[0, 8, 0]} scale={[3.5, 3.5, 1]} rotation={[Math.PI / 2, 0, 0]} />
        <Lightformer form="rect" intensity={4} color="#fff7ec" position={[-5, 4, 3]} scale={[1.5, 5, 1]} rotation={[0, -Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={2.4} color="#dce8ff" position={[5, 3, -1]} scale={[1.2, 4, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[0, 4, 7]} scale={[5, 1.5, 1]} rotation={[0, Math.PI, 0]} />
      </Environment>

      <ambientLight intensity={0.35 * fillLight * roomBrightness} />
      <directionalLight
        position={[-3, 2, 3]}
        intensity={0.35 * fillLight * roomBrightness}
        color="#cfe8d4"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-8.5}
        shadow-camera-right={8.5}
        shadow-camera-top={8.5}
        shadow-camera-bottom={-8.5}
        shadow-camera-near={0.5}
        shadow-camera-far={30}
        shadow-bias={-0.00005}
        shadow-normalBias={0.006}
        shadow-radius={4}
      />
      <spotLight
        position={[2, 5, -2]}
        intensity={18 * roomBrightness}
        angle={Math.PI / 4}
        color="#fff8e7"
        penumbra={0.4}
        castShadow={false}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-near={0.5}
        shadow-camera-far={30}
        shadow-bias={-0.00005}
        shadow-normalBias={0.006}
        shadow-radius={4}
      />
    </>
  );
}

/**
 * One instanced draw call for soft contact occlusion beneath every occupied
 * cell. Unlike a single table-sized ContactShadows pass, these shadows sit on
 * the felt itself and remain correct when the camera moves.
 */
export function DiscContactShadows({
  board,
  boardTopY,
  squareX,
  squareZ,
}: {
  board: ("light" | "dark" | null)[];
  boardTopY: number;
  squareX: (index: number) => number;
  squareZ: (index: number) => number;
}) {
  const resources = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D är inte tillgängligt för kontaktskuggor.");
    const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 63);
    gradient.addColorStop(0, "rgba(0,0,0,0.9)");
    gradient.addColorStop(0.42, "rgba(0,0,0,0.62)");
    gradient.addColorStop(0.78, "rgba(0,0,0,0.18)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const geometry = new PlaneGeometry(0.94, 0.94);
    const material = new MeshBasicMaterial({
      map: texture,
      color: "#000000",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new InstancedMesh(geometry, material, 64);
    mesh.name = "disc-contact-occlusion";
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    return { mesh, geometry, material, texture };
  }, []);

  const update = useCallback(() => {
    const { mesh } = resources;
    const matrix = new Matrix4();
    const scale = new Vector3();
    let count = 0;
    board.forEach((cell, index) => {
      if (!cell) return;
      const variation = 0.97 + ((index * 37) % 11) * 0.006;
      matrix.makeRotationX(-Math.PI / 2);
      scale.set(variation, variation, 1);
      matrix.scale(scale);
      matrix.setPosition(squareX(index), boardTopY + 0.003, squareZ(index));
      mesh.setMatrixAt(count, matrix);
      count += 1;
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [board, boardTopY, resources, squareX, squareZ]);

  useEffect(() => update(), [update]);
  useEffect(() => () => {
    resources.geometry.dispose();
    resources.material.dispose();
    resources.texture.dispose();
  }, [resources]);

  return <primitive object={resources.mesh} />;
}
