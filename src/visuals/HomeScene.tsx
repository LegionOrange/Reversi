import React, { useEffect, useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import { Environment, Lightformer } from "@react-three/drei";
import {
  CanvasTexture,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";

/**
 * Rumstemat "Hemma" översätter inspirationsreferensen (docs/agent-team/v4-inspiration.md)
 * till en spelbar scen: mjukt fönsterljus från vänster, ljust matt träbord,
 * grovvävd linneduk under brädet och diskreta rekvisita. Alla ytterligare
 * trådar och mönster genereras deterministiskt utan externa bildkällor.
 */

const seededRandom = (seed: number) => {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
};

function createWoodTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d")!;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = bumpCanvas.height = 512;
  const bumpContext = bumpCanvas.getContext("2d")!;
  const random = seededRandom(97);

  context.fillStyle = "#c9a173";
  context.fillRect(0, 0, 512, 512);
  bumpContext.fillStyle = "#808080";
  bumpContext.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 26; i += 1) {
    const x = random() * 512;
    const width = 1.5 + random() * 7;
    const phase = random() * Math.PI * 2;
    const shade = Math.floor(120 + random() * 48);
    context.strokeStyle = `rgb(${shade + 18}, ${shade - 18}, ${shade - 44})`;
    context.globalAlpha = 0.10 + random() * 0.14;
    context.lineWidth = width;
    bumpContext.strokeStyle = `rgb(${Math.floor(96 + random() * 24)}, ${Math.floor(96 + random() * 24)}, ${Math.floor(96 + random() * 24)})`;
    bumpContext.globalAlpha = 0.22;
    bumpContext.lineWidth = width;
    context.beginPath();
    bumpContext.beginPath();
    for (let y = -10; y <= 522; y += 4) {
      const xx = x + Math.sin(y * 0.012 + phase) * (4 + random() * 3);
      if (y === -10) { context.moveTo(xx, y); bumpContext.moveTo(xx, y); }
      else { context.lineTo(xx, y); bumpContext.lineTo(xx, y); }
    }
    context.stroke();
    bumpContext.stroke();
  }

  for (let i = 0; i < 160; i += 1) {
    const x = random() * 512;
    const y = random() * 512;
    const shade = Math.floor(104 + random() * 40);
    context.globalAlpha = 0.05 + random() * 0.08;
    context.fillStyle = `rgb(${shade + 22}, ${shade - 12}, ${shade - 40})`;
    context.fillRect(x, y, 1 + random() * 3, 1 + random() * 3);
  }

  context.globalAlpha = 1;
  bumpContext.globalAlpha = 1;
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.repeat.set(7, 7);
  const bumpMap = new CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
  bumpMap.anisotropy = 8;
  bumpMap.repeat.set(7, 7);
  map.userData.bumpMap = bumpMap;
  return map;
}

function createLinenTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d")!;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = bumpCanvas.height = 512;
  const bumpContext = bumpCanvas.getContext("2d")!;
  const random = seededRandom(149);

  context.fillStyle = "#e9e2d0";
  context.fillRect(0, 0, 512, 512);
  bumpContext.fillStyle = "#787878";
  bumpContext.fillRect(0, 0, 512, 512);

  // Grov väv: variera trådarna i två riktningar.
  const thread = 8;
  for (let i = 0; i < 512; i += thread) {
    const warm = 200 + Math.floor(random() * 26);
    context.globalAlpha = 0.10 + random() * 0.10;
    context.fillStyle = `rgb(${warm + 12}, ${warm}, ${warm - 30})`;
    context.fillRect(i, 0, thread / 2, 512);
    context.globalAlpha = 0.08 + random() * 0.08;
    context.fillStyle = `rgb(${warm - 20}, ${warm - 28}, ${warm - 48})`;
    context.fillRect(0, i, 512, thread / 2);
    bumpContext.globalAlpha = 0.16;
    bumpContext.fillStyle = "#a8a8a8";
    bumpContext.fillRect(i, 0, thread / 2, 512);
    bumpContext.globalAlpha = 0.12;
    bumpContext.fillStyle = "#646464";
    bumpContext.fillRect(0, i, 512, thread / 2);
  }

  // Fibrstrå och skrynklor i duken.
  for (let i = 0; i < 30; i += 1) {
    const x = random() * 512;
    const y = random() * 512;
    const radius = 20 + random() * 70;
    const gradient = bumpContext.createRadialGradient(x, y, radius * 0.2, x, y, radius);
    gradient.addColorStop(0, "rgba(140,140,140,0)");
    gradient.addColorStop(0.7, "rgba(150,150,150,0.10)");
    gradient.addColorStop(1, "rgba(120,120,120,0)");
    bumpContext.fillStyle = gradient;
    bumpContext.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  context.globalAlpha = 1;
  bumpContext.globalAlpha = 1;
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.repeat.set(6, 4);
  const bumpMap = new CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
  bumpMap.anisotropy = 8;
  bumpMap.repeat.set(6, 4);
  map.userData.bumpMap = bumpMap;
  return map;
}

function createCeramicTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const random = seededRandom(211);

  context.fillStyle = "#e4d7c0";
  context.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i += 1) {
    const x = random() * 256;
    const y = random() * 256;
    const radius = 1 + random() * 3.5;
    context.globalAlpha = 0.2 + random() * 0.35;
    context.fillStyle = "#5a4636";
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function HomeLighting({
  shadowMapSize,
  roomBrightness = 1,
}: {
  shadowMapSize: number;
  roomBrightness?: number;
}) {
  return (
    <>
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#2a231a"]} />
        <Lightformer form="rect" intensity={5} color="#fff3dd" position={[-7, 4, 1]} scale={[4.5, 6, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={0.9} color="#f5efe4" position={[0, 8, 0]} scale={[6, 6, 1]} rotation={[Math.PI / 2, 0, 0]} />
        <Lightformer form="rect" intensity={0.5} color="#dfe8ef" position={[6, 3, 2]} scale={[2, 4, 1]} rotation={[0, -Math.PI / 2, 0]} />
      </Environment>

      <ambientLight intensity={0.3 * roomBrightness} color="#f6eee0" />
      <hemisphereLight args={["#f4ead8", "#3a2f22", 0.5 * roomBrightness]} />
      <directionalLight
        position={[-7.5, 6.5, 1.5]}
        intensity={2.6 * roomBrightness}
        color="#ffedd0"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-8.5}
        shadow-camera-right={8.5}
        shadow-camera-top={8.5}
        shadow-camera-bottom={-8.5}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-bias={-0.00005}
        shadow-normalBias={0.006}
        shadow-radius={6}
      />
      <directionalLight position={[6, 4, 4]} intensity={0.5 * roomBrightness} color="#cfe0ff" />
    </>
  );
}

function HomeWindow() {
  return (
    <group position={[-17.5, 4.2, 1]} rotation={[0, Math.PI / 2, 0]}>
      {/* Emissivt fönster som motiverar det mjuka sidoljuset i OrbitControls-vyer. */}
      <mesh position={[0, 0, 0]} raycast={() => null}>
        <planeGeometry args={[5.4, 7]} />
        <meshBasicMaterial color="#fff4de" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.05]} raycast={() => null}>
        <planeGeometry args={[5.6, 7.2]} />
        <meshStandardMaterial color="#8a6f52" roughness={0.7} metalness={0} />
      </mesh>
      {[-1.35, 0, 1.35].map((x) => (
        <mesh key={x} position={[x, 0, 0.06]} raycast={() => null}>
          <boxGeometry args={[0.14, 7.2, 0.1]} />
          <meshStandardMaterial color="#7d6448" roughness={0.7} metalness={0} />
        </mesh>
      ))}
      <mesh position={[0, 0, 0.06]} raycast={() => null}>
        <boxGeometry args={[5.6, 0.14, 0.1]} />
        <meshStandardMaterial color="#7d6448" roughness={0.7} metalness={0} />
      </mesh>
    </group>
  );
}

function BookStack({ position, palette }: { position: [number, number, number]; palette: string[] }) {
  const random = useMemo(() => seededRandom(position[0] * 31 + 7), [position]);
  const specs = useMemo(() => palette.map((color, index) => ({
    color,
    width: 1.55 - index * 0.08 - random() * 0.06,
    depth: 1.1 - index * 0.05 - random() * 0.05,
    height: 0.24 + random() * 0.08,
    yaw: (random() - 0.5) * 0.3,
  })), [palette, random]);
  const yOffset = useMemo(() => specs.reduce<number[]>((stack, spec) => [...stack, (stack[stack.length - 1] ?? 0) + spec.height], []), [specs]);
  return (
    <group position={position}>
      {specs.map((spec, index) => (
        <RoundedBox
          key={index}
          args={[spec.width, spec.height, spec.depth]}
          radius={0.02}
          smoothness={2}
          position={[0, yOffset[index] - spec.height / 2, 0]}
          rotation={[0, spec.yaw, 0]}
          castShadow
          receiveShadow
          raycast={() => null}
        >
          <meshStandardMaterial color={spec.color} roughness={0.82} metalness={0} />
        </RoundedBox>
      ))}
    </group>
  );
}

function CoffeeCup({ position, map }: { position: [number, number, number]; map: CanvasTexture }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow raycast={() => null}>
        <cylinderGeometry args={[0.4, 0.34, 0.72, 40, 1, true]} />
        <meshPhysicalMaterial map={map} roughness={0.32} metalness={0} clearcoat={0.35} clearcoatRoughness={0.3} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.03, 0]} receiveShadow raycast={() => null}>
        <cylinderGeometry args={[0.34, 0.34, 0.06, 40]} />
        <meshPhysicalMaterial map={map} roughness={0.32} metalness={0} clearcoat={0.35} clearcoatRoughness={0.3} />
      </mesh>
      <mesh position={[0, 0.68, 0]} raycast={() => null}>
        <torusGeometry args={[0.16, 0.05, 20, 36, Math.PI]} />
        <meshStandardMaterial color="#5b2f1d" roughness={0.25} metalness={0} />
      </mesh>
      <mesh position={[0.44, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={() => null}>
        <torusGeometry args={[0.14, 0.045, 18, 32]} />
        <meshPhysicalMaterial map={map} roughness={0.34} metalness={0} clearcoat={0.4} clearcoatRoughness={0.28} />
      </mesh>
    </group>
  );
}

function PottedPlant({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  const random = useMemo(() => seededRandom(position[0] * 53 + position[2] * 11 + 3), [position]);
  const leaves = useMemo(() => Array.from({ length: 7 }, (_, index) => ({
    offset: [(random() - 0.5) * 0.5, 0.5 + index * 0.16 + random() * 0.1, (random() - 0.5) * 0.5] as [number, number, number],
    scale: 0.22 + random() * 0.14,
    tone: 0.7 + random() * 0.5,
    yaw: random() * Math.PI,
  })), [random]);
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow raycast={() => null}>
        <cylinderGeometry args={[0.34, 0.26, 0.6, 28]} />
        <meshStandardMaterial color="#a9613f" roughness={0.85} metalness={0} />
      </mesh>
      {leaves.map((leaf, index) => (
        <mesh key={index} position={leaf.offset} rotation={[0, leaf.yaw, 0]} scale={[1, 0.72, 1]} castShadow raycast={() => null}>
          <sphereGeometry args={[leaf.scale, 16, 12]} />
          <meshStandardMaterial color={`rgb(${Math.round(58 * leaf.tone)}, ${Math.round(96 * leaf.tone)}, ${Math.round(48 * leaf.tone)})`} roughness={0.8} metalness={0} />
        </mesh>
      ))}
    </group>
  );
}

export function HomeTable({ roomBrightness = 1 }: { roomBrightness?: number }) {
  const textures = useMemo(() => ({
    wood: createWoodTexture(),
    linen: createLinenTexture(),
    ceramic: createCeramicTexture(),
  }), []);

  useEffect(() => () => {
    textures.wood.userData.bumpMap.dispose();
    textures.wood.dispose();
    textures.linen.userData.bumpMap.dispose();
    textures.linen.dispose();
    textures.ceramic.dispose();
  }, [textures]);

  return (
    <>
      <HomeWindow />

      {/* Ljust matt träbord */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.43, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[80, 80]} />
        <meshPhysicalMaterial
          map={textures.wood}
          bumpMap={textures.wood.userData.bumpMap}
          bumpScale={0.012}
          roughness={0.62}
          metalness={0}
          clearcoat={0.1}
          clearcoatRoughness={0.6}
          envMapIntensity={0.55 * Math.max(0.4, roomBrightness)}
        />
      </mesh>

      {/* Grovvävd linneduk under och runt brädet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.418, 0.3]} receiveShadow raycast={() => null}>
        <planeGeometry args={[26, 19]} />
        <meshPhysicalMaterial
          map={textures.linen}
          bumpMap={textures.linen.userData.bumpMap}
          bumpScale={0.02}
          roughness={0.94}
          metalness={0}
          sheen={0.5}
          sheenRoughness={0.7}
          sheenColor="#fff6e0"
          envMapIntensity={0.4 * Math.max(0.4, roomBrightness)}
        />
      </mesh>

      {/* Rekvisita enligt inspirationsreferensen: böcker till vänster, kaffe till höger, växter bakom. */}
      <BookStack position={[-6.4, -0.418, 1.4]} palette={["#4d3a2c", "#7c5c40", "#2e4b36"]} />
      <CoffeeCup position={[6.2, -0.418, -0.7]} map={textures.ceramic} />
      <PottedPlant position={[-5.9, -0.418, -4.6]} scale={1.15} />
      <PottedPlant position={[5.6, -0.418, 4.8]} scale={0.9} />
    </>
  );
}
