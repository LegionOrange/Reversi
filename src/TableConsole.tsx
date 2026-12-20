import React, { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { CanvasTexture, DoubleSide, SRGBColorSpace, Vector3 } from "three";
import type { Mesh } from "three";
import {
  CONSOLE_ACTIONS,
  CONSOLE_BODY_HEIGHT,
  CONSOLE_BODY_Y,
  CONSOLE_BUTTON_RECTS,
  CONSOLE_SCREEN_Y,
  CONSOLE_TEXTURE_HEIGHT,
  CONSOLE_TEXTURE_WIDTH,
  DIFFICULTY_OPTIONS,
  getConsoleActionWorldPoint,
  getTableConsoleLayout,
  isConsoleActionEnabled,
} from "./visuals/tableConsole";
import type { TableConsoleState } from "./visuals/tableConsole";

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

function drawButton(
  context: CanvasContext,
  rect: ButtonRect,
  label: string,
  options: { selected?: boolean; disabled?: boolean; undo?: boolean } = {},
) {
  const { selected = false, disabled = false, undo = false } = options;
  context.save();
  context.globalAlpha = disabled ? 0.34 : 1;
  roundedRectPath(context, rect, 18);
  context.fillStyle = selected ? "#72c495" : "#17221c";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = selected ? "#72c495" : "#34463b";
  context.stroke();

  const centerY = rect.y + rect.height / 2;
  context.fillStyle = selected ? "#0b1810" : "#d5dfd8";
  context.font = "600 20px Inter, system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  if (undo) {
    context.save();
    context.translate(rect.x + 30, centerY);
    context.strokeStyle = selected ? "#0b1810" : "#a7b8ae";
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(8, -11);
    context.lineTo(-3, 0);
    context.lineTo(8, 11);
    context.moveTo(-3, 0);
    context.lineTo(10, 0);
    context.quadraticCurveTo(20, 0, 20, 12);
    context.stroke();
    context.restore();
    context.textAlign = "left";
    context.fillText(label, rect.x + 58, centerY + 1);
  } else {
    context.fillText(label, rect.x + rect.width / 2, centerY + 1);
  }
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

  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fillStyle = "#93a69b";
  context.font = "500 20px Inter, system-ui, sans-serif";
  const status = fittedText(context, state.status.toUpperCase(), 760);
  context.fillText(status, 52, 64);
  context.textAlign = "right";
  context.fillStyle = "#72c495";
  context.fillText(`DRAG ${String(state.moveNumber).padStart(2, "0")}`, 972, 64);

  context.beginPath();
  context.moveTo(52, 94);
  context.lineTo(972, 94);
  context.strokeStyle = "#29372f";
  context.lineWidth = 2;
  context.stroke();

  const scores = [
    { x: 282, label: state.lightLabel, value: state.lightScore, active: !state.isGameOver && state.current === "light" },
    { x: 742, label: state.darkLabel, value: state.darkScore, active: !state.isGameOver && state.current === "dark" },
  ];
  for (const score of scores) {
    context.textAlign = "center";
    context.fillStyle = score.active ? "#b8c8bd" : "#75877b";
    context.font = "500 19px Inter, system-ui, sans-serif";
    const label = fittedText(context, score.label.toUpperCase(), 370);
    context.fillText(label, score.x, 154);
    context.fillStyle = score.active ? "#f2f6f3" : "#9aa9a0";
    context.font = "600 78px Inter, system-ui, sans-serif";
    context.fillText(String(score.value).padStart(2, "0"), score.x, 248);
    roundedRectPath(context, { x: score.x - (score.active ? 38 : 20), y: 276, width: score.active ? 76 : 40, height: 4 }, 2);
    context.fillStyle = score.active ? "#72c495" : "#2d3b33";
    context.fill();
  }

  context.beginPath();
  context.moveTo(512, 132);
  context.lineTo(512, 268);
  context.strokeStyle = "#2b3931";
  context.lineWidth = 2;
  context.stroke();

  drawButton(context, CONSOLE_BUTTON_RECTS.undo, "ÅNGRA", {
    disabled: !isConsoleActionEnabled("undo", state),
    undo: true,
  });
  for (const option of DIFFICULTY_OPTIONS) {
    drawButton(context, CONSOLE_BUTTON_RECTS[option.value], option.shortLabel, {
      selected: state.difficulty === option.value,
      disabled: !isConsoleActionEnabled(option.value, state),
    });
  }
}

function projectedPoint(
  vector: Vector3,
  point: [number, number, number],
  camera: Parameters<Vector3["project"]>[0],
) {
  vector.set(...point).project(camera);
  const x = (vector.x + 1) / 2;
  const y = (1 - vector.y) / 2;
  return {
    x: Number(x.toFixed(5)),
    y: Number(y.toFixed(5)),
    visible: vector.z >= -1 && vector.z <= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1,
  };
}

export function TableConsole({
  state,
  pickPlaneRef,
}: {
  state: TableConsoleState;
  pickPlaneRef: React.RefObject<Mesh | null>;
}) {
  const { camera, gl, size } = useThree();
  const layout = useMemo(
    () => getTableConsoleLayout(size.width / Math.max(1, size.height)),
    [size.width, size.height],
  );
  const canvas = useMemo(() => {
    const element = document.createElement("canvas");
    element.width = CONSOLE_TEXTURE_WIDTH;
    element.height = CONSOLE_TEXTURE_HEIGHT;
    return element;
  }, []);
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
    };
  }, [gl]);

  useFrame(() => {
    camera.updateMatrixWorld();
    const payload: Record<string, unknown> = {
      center: projectedPoint(projection, [0, CONSOLE_SCREEN_Y + 0.015, layout.z], camera),
    };
    for (const action of CONSOLE_ACTIONS) {
      payload[action] = projectedPoint(projection, getConsoleActionWorldPoint(action, layout), camera);
    }
    const serialized = JSON.stringify(payload);
    if (gl.domElement.dataset.consoleActions !== serialized) {
      gl.domElement.dataset.consoleActions = serialized;
    }
  });

  const bodyTop = CONSOLE_BODY_Y + CONSOLE_BODY_HEIGHT / 2;
  const screenY = CONSOLE_SCREEN_Y;

  return (
    <group name="table-console" position={[0, 0, layout.z]}>
      <RoundedBox
        args={[layout.width, CONSOLE_BODY_HEIGHT, layout.depth]}
        radius={0.075}
        smoothness={5}
        position={[0, CONSOLE_BODY_Y, 0]}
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
        args={[layout.width - 0.12, 0.035, layout.depth - 0.12]}
        radius={0.055}
        smoothness={4}
        position={[0, bodyTop + 0.012, 0]}
        raycast={() => null}
      >
        <meshPhysicalMaterial color="#070b09" roughness={0.3} metalness={0.12} clearcoat={0.2} />
      </RoundedBox>
      <mesh position={[0, screenY, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[layout.screenWidth, layout.screenDepth]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh
        ref={pickPlaneRef}
        position={[0, screenY + 0.012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        name="table-console-pick-plane"
      >
        <planeGeometry args={[layout.screenWidth, layout.screenDepth]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}
