import React, { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { CanvasTexture, DoubleSide, SRGBColorSpace, Vector3 } from "three";
import type { Camera, Mesh } from "three";
import {
  CONSOLE_ACTIONS,
  CONSOLE_BEZEL_HEIGHT,
  CONSOLE_BEZEL_LOCAL_Y,
  CONSOLE_BEZEL_RADIUS,
  CONSOLE_BODY_HEIGHT,
  CONSOLE_BUTTON_RECTS,
  CONSOLE_CENTER_Y,
  CONSOLE_POPUP_LOCAL_Y,
  CONSOLE_POPUP_LOCAL_Z,
  CONSOLE_SCREEN_LOCAL_Y,
  CONSOLE_SUPPORT_HEIGHT,
  CONSOLE_TEXTURE_HEIGHT,
  CONSOLE_TEXTURE_WIDTH,
  CONSOLE_TILT_RADIANS,
  DIFFICULTY_ACTIONS,
  DIFFICULTY_BUTTON_RECTS,
  DIFFICULTY_OPTIONS,
  TABLE_SURFACE_Y,
  getConsoleActionWorldPoint,
  getConsoleCenterWorldPoint,
  getDifficultyActionWorldPoint,
  getDifficultyPopupCenterWorldPoint,
  getTableConsoleLayout,
  isConsoleActionEnabled,
} from "./visuals/tableConsole";
import type { MainConsoleAction, TableConsoleLayout, TableConsoleState } from "./visuals/tableConsole";

type CanvasContext = CanvasRenderingContext2D;
type ButtonRect = { x: number; y: number; width: number; height: number };

function roundedRectPath(context: CanvasContext, rect: ButtonRect, radius: number) {
  const { x, y, width, height } = rect;
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function fittedText(context: CanvasContext, text: string, maxWidth: number) {
  if (context.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && context.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result.trimEnd()}…`;
}

function drawUndoIcon(context: CanvasContext, x: number, y: number, color: string) {
  context.save();
  context.translate(x, y);
  context.strokeStyle = color;
  context.lineWidth = 7;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(18, -20);
  context.lineTo(-8, 0);
  context.lineTo(18, 20);
  context.moveTo(-8, 0);
  context.lineTo(20, 0);
  context.quadraticCurveTo(38, 0, 38, 24);
  context.stroke();
  context.restore();
}

function drawResetIcon(context: CanvasContext, x: number, y: number, color: string) {
  context.save();
  context.translate(x, y);
  context.strokeStyle = color;
  context.lineWidth = 7;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.arc(0, 2, 25, -Math.PI * 0.2, Math.PI * 1.35);
  context.stroke();
  context.beginPath();
  context.moveTo(18, -25);
  context.lineTo(30, -12);
  context.lineTo(13, -7);
  context.stroke();
  context.restore();
}

function drawDifficultyIcon(context: CanvasContext, x: number, y: number, state: TableConsoleState) {
  const enabled = isConsoleActionEnabled("difficulty", state);
  const selected = DIFFICULTY_ACTIONS.indexOf(state.difficulty);
  context.save();
  context.globalAlpha = enabled ? 1 : 0.34;
  context.strokeStyle = "#d5dfd8";
  context.fillStyle = "#72c495";
  context.lineWidth = 5;
  context.lineCap = "round";
  for (let index = 0; index < 3; index += 1) {
    const offset = (index - 1) * 22;
    context.beginPath();
    context.moveTo(x + offset, y - 24);
    context.lineTo(x + offset, y + 20);
    context.stroke();
    context.beginPath();
    context.arc(x + offset, y + (index - 1) * 10, 6, 0, Math.PI * 2);
    context.fill();
  }
  for (let index = 0; index < 4; index += 1) {
    context.globalAlpha = enabled && index <= selected ? 1 : 0.25;
    roundedRectPath(context, { x: x - 30 + index * 17, y: y + 34, width: 11, height: 6 }, 3);
    context.fill();
  }
  context.restore();
}

function drawMainAction(
  context: CanvasContext,
  action: Exclude<MainConsoleAction, "difficulty">,
  state: TableConsoleState,
) {
  const rect = CONSOLE_BUTTON_RECTS[action];
  const enabled = isConsoleActionEnabled(action, state);
  const x = rect.x + rect.width / 2;
  context.save();
  context.globalAlpha = enabled ? 1 : 0.3;
  roundedRectPath(context, rect, 26);
  context.fillStyle = "#17221c";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#34463b";
  context.stroke();
  const color = "#d5dfd8";
  if (action === "undo") drawUndoIcon(context, x - 4, rect.y + 40, color);
  else drawResetIcon(context, x, rect.y + 40, color);
  context.fillStyle = "#a7b8ae";
  context.font = "600 20px Inter, system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(action === "undo" ? "ÅNGRA" : "NYTT SPEL", x, rect.y + 88);
  context.restore();
}

export function drawTableConsole(context: CanvasContext, state: TableConsoleState) {
  const width = CONSOLE_TEXTURE_WIDTH;
  const height = CONSOLE_TEXTURE_HEIGHT;
  context.clearRect(0, 0, width, height);

  const background = context.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, "#151d19");
  background.addColorStop(1, "#0d1210");
  roundedRectPath(context, { x: 2, y: 2, width: width - 4, height: height - 4 }, 30);
  context.fillStyle = background;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#2b3931";
  context.stroke();

  context.textBaseline = "middle";
  context.textAlign = "left";
  context.fillStyle = "#93a69b";
  context.font = "500 23px Inter, system-ui, sans-serif";
  context.fillText(fittedText(context, state.status.toUpperCase(), 370), 42, 70);
  context.textAlign = "right";
  context.fillStyle = "#72c495";
  context.fillText(`DRAG ${String(state.moveNumber).padStart(2, "0")}`, 982, 70);
  drawDifficultyIcon(context, 512, 66, state);

  const scores = [
    { x: 312, label: state.lightLabel, value: state.lightScore, active: !state.isGameOver && state.current === "light" },
    { x: 712, label: state.darkLabel, value: state.darkScore, active: !state.isGameOver && state.current === "dark" },
  ];
  for (const score of scores) {
    context.textAlign = "center";
    context.fillStyle = score.active ? "#b8c8bd" : "#75877b";
    context.font = "500 23px Inter, system-ui, sans-serif";
    context.fillText(fittedText(context, score.label.toUpperCase(), 330), score.x, 166);
    context.fillStyle = score.active ? "#f2f6f3" : "#9aa9a0";
    context.font = "600 112px Inter, system-ui, sans-serif";
    context.fillText(String(score.value).padStart(2, "0"), score.x, 264);
    roundedRectPath(context, { x: score.x - (score.active ? 44 : 22), y: 322, width: score.active ? 88 : 44, height: 5 }, 2.5);
    context.fillStyle = score.active ? "#72c495" : "#2d3b33";
    context.fill();
  }

  context.beginPath();
  context.moveTo(512, 154);
  context.lineTo(512, 318);
  context.strokeStyle = "#2b3931";
  context.lineWidth = 2;
  context.stroke();

  drawMainAction(context, "undo", state);
  drawMainAction(context, "reset", state);
  context.textAlign = "center";
  context.fillStyle = "#a7b8ae";
  context.font = "500 23px Inter, system-ui, sans-serif";
  context.fillText(fittedText(context, state.status, 570), 512, 424);
}

export function drawDifficultyPopup(context: CanvasContext, state: TableConsoleState) {
  const width = CONSOLE_TEXTURE_WIDTH;
  const height = CONSOLE_TEXTURE_HEIGHT;
  context.clearRect(0, 0, width, height);
  roundedRectPath(context, { x: 4, y: 4, width: width - 8, height: height - 8 }, 34);
  context.fillStyle = "rgba(13, 18, 16, 0.82)";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "rgba(114, 196, 149, 0.72)";
  context.stroke();

  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = "#b8c8bd";
  context.font = "600 25px Inter, system-ui, sans-serif";
  context.fillText("SVÅRIGHETSGRAD", 42, 52);
  context.textAlign = "right";
  context.fillStyle = "#72c495";
  context.font = "500 21px Inter, system-ui, sans-serif";
  context.fillText("TRYCK UTANFÖR FÖR ATT STÄNGA", 982, 52);

  for (const option of DIFFICULTY_OPTIONS) {
    const rect = DIFFICULTY_BUTTON_RECTS[option.value];
    const selected = state.difficulty === option.value;
    context.save();
    roundedRectPath(context, rect, 24);
    context.fillStyle = selected ? "rgba(114, 196, 149, 0.28)" : "rgba(23, 34, 28, 0.72)";
    context.fill();
    context.lineWidth = selected ? 4 : 2;
    context.strokeStyle = selected ? "#72c495" : "rgba(107, 137, 119, 0.55)";
    context.stroke();
    context.textAlign = "left";
    context.fillStyle = selected ? "#f2f6f3" : "#d5dfd8";
    context.font = "600 42px Inter, system-ui, sans-serif";
    context.fillText(option.label, rect.x + 28, rect.y + 62);
    context.fillStyle = selected ? "#a9e2bd" : "#93a69b";
    context.font = "500 24px Inter, system-ui, sans-serif";
    context.fillText(option.detail, rect.x + 28, rect.y + 120);
    context.restore();
  }
}

function projectedPoint(vector: Vector3, point: [number, number, number], camera: Camera) {
  vector.set(...point).project(camera);
  const x = (vector.x + 1) / 2;
  const y = (1 - vector.y) / 2;
  return {
    x: Number(x.toFixed(5)),
    y: Number(y.toFixed(5)),
    visible: vector.z >= -1 && vector.z <= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1,
  };
}

function createTextureCanvas(kind: string) {
  const element = document.createElement("canvas");
  element.width = CONSOLE_TEXTURE_WIDTH;
  element.height = CONSOLE_TEXTURE_HEIGHT;
  element.dataset.reversiTexture = kind;
  return element;
}

function DifficultyPopup({
  state,
  layout,
  pickPlaneRef,
}: {
  state: TableConsoleState;
  layout: TableConsoleLayout;
  pickPlaneRef: React.RefObject<Mesh | null>;
}) {
  const { gl } = useThree();
  const canvas = useMemo(() => createTextureCanvas("difficulty-popup"), []);
  const texture = useMemo(() => {
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    return result;
  }, [canvas, gl]);

  useEffect(() => {
    const context = canvas.getContext("2d");
    if (!context) return;
    drawDifficultyPopup(context, state);
    texture.needsUpdate = true;
  }, [canvas, state, texture]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh
      ref={pickPlaneRef}
      position={[0, CONSOLE_POPUP_LOCAL_Y, CONSOLE_POPUP_LOCAL_Z]}
      rotation={[-Math.PI / 2, 0, 0]}
      name="table-console-difficulty"
      renderOrder={20}
    >
      <planeGeometry args={[layout.popupWidth, layout.popupDepth]} />
      <meshBasicMaterial
        map={texture}
        toneMapped={false}
        side={DoubleSide}
        transparent
        opacity={0.96}
        depthWrite={false}
      />
    </mesh>
  );
}

export function TableConsole({
  state,
  pickPlaneRef,
  popupPickPlaneRef,
}: {
  state: TableConsoleState;
  pickPlaneRef: React.RefObject<Mesh | null>;
  popupPickPlaneRef: React.RefObject<Mesh | null>;
}) {
  const { camera, gl, size } = useThree();
  const layout = useMemo(
    () => getTableConsoleLayout(size.width / Math.max(1, size.height)),
    [size.width, size.height],
  );
  const canvas = useMemo(() => createTextureCanvas("table-console"), []);
  const texture = useMemo(() => {
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    return result;
  }, [canvas, gl]);
  const projection = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const context = canvas.getContext("2d");
    if (!context) return;
    drawTableConsole(context, state);
    texture.needsUpdate = true;
  }, [canvas, state, texture]);
  useEffect(() => () => texture.dispose(), [texture]);

  useEffect(() => {
    const element = gl.domElement;
    element.dataset.console3d = "true";
    return () => {
      delete element.dataset.console3d;
      delete element.dataset.consoleActions;
      delete element.dataset.consolePopupActions;
    };
  }, [gl]);

  useFrame(() => {
    camera.updateMatrixWorld();
    const payload: Record<string, unknown> = {
      center: projectedPoint(projection, getConsoleCenterWorldPoint(layout), camera),
    };
    for (const action of CONSOLE_ACTIONS) {
      payload[action] = projectedPoint(projection, getConsoleActionWorldPoint(action, layout), camera);
    }
    const serialized = JSON.stringify(payload);
    if (gl.domElement.dataset.consoleActions !== serialized) {
      gl.domElement.dataset.consoleActions = serialized;
    }

    if (state.difficultyOpen) {
      const popupPayload: Record<string, unknown> = {
        center: projectedPoint(projection, getDifficultyPopupCenterWorldPoint(layout), camera),
      };
      for (const action of DIFFICULTY_ACTIONS) {
        popupPayload[action] = projectedPoint(projection, getDifficultyActionWorldPoint(action, layout), camera);
      }
      gl.domElement.dataset.consolePopupActions = JSON.stringify(popupPayload);
    } else {
      delete gl.domElement.dataset.consolePopupActions;
    }
  });

  const stemHeight = Math.max(0.02, CONSOLE_SUPPORT_HEIGHT - 0.024);
  return (
    <group name="table-console" position={[0, 0, layout.z]}>
      <RoundedBox
        args={[0.42, 0.024, 0.34]}
        radius={0.012}
        smoothness={3}
        position={[0, TABLE_SURFACE_Y + 0.012, 0]}
        castShadow
        receiveShadow
        raycast={() => null}
      >
        <meshPhysicalMaterial color="#202924" roughness={0.46} metalness={0.2} />
      </RoundedBox>
      <RoundedBox
        args={[0.1, stemHeight, 0.12]}
        radius={0.018}
        smoothness={3}
        position={[0, TABLE_SURFACE_Y + 0.024 + stemHeight / 2, 0]}
        castShadow
        receiveShadow
        raycast={() => null}
      >
        <meshPhysicalMaterial color="#2b3530" roughness={0.42} metalness={0.22} />
      </RoundedBox>

      <group position={[0, CONSOLE_CENTER_Y, 0]} rotation={[CONSOLE_TILT_RADIANS, 0, 0]}>
        <RoundedBox
          args={[layout.width, CONSOLE_BODY_HEIGHT, layout.depth]}
          radius={0.03}
          smoothness={4}
          castShadow
          receiveShadow
          raycast={() => null}
        >
          <meshPhysicalMaterial
            color="#2b3530"
            roughness={0.42}
            metalness={0.22}
            clearcoat={0.28}
            clearcoatRoughness={0.36}
            envMapIntensity={0.75}
          />
        </RoundedBox>
        <RoundedBox
          args={[layout.width - 0.048, CONSOLE_BEZEL_HEIGHT, layout.depth - 0.048]}
          radius={CONSOLE_BEZEL_RADIUS}
          smoothness={4}
          position={[0, CONSOLE_BEZEL_LOCAL_Y, 0]}
          raycast={() => null}
        >
          <meshPhysicalMaterial color="#070b09" roughness={0.3} metalness={0.12} clearcoat={0.2} />
        </RoundedBox>
        <mesh
          ref={pickPlaneRef}
          position={[0, CONSOLE_SCREEN_LOCAL_Y, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          name="table-console-screen"
        >
          <planeGeometry args={[layout.screenWidth, layout.screenDepth]} />
          <meshBasicMaterial map={texture} toneMapped={false} side={DoubleSide} />
        </mesh>
        {state.difficultyOpen && (
          <DifficultyPopup state={state} layout={layout} pickPlaneRef={popupPickPlaneRef} />
        )}
      </group>
    </group>
  );
}
