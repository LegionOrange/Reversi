import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const logic = app.slice(app.indexOf("type Player"), app.indexOf("function createStoneTexture"));
const network = app.slice(app.indexOf("type SignalPayload"), app.indexOf("async function copyText"));
const directory = mkdtempSync(join(tmpdir(), "reversi-p2p-"));
const modulePath = join(directory, "multiplayer.mts");
writeFileSync(modulePath, `${logic}\n${network}\nexport { createInitialState, gameReducer, getValidMoves, packSignal, unpackSignal, normalizeSignalCode, waitForIceGathering, isSnapshot, snapshotOf, reduceHostPeerMessage };\n`);
const peer = await import(pathToFileURL(modulePath).href);
after(() => rmSync(directory, { recursive: true, force: true }));

const SDP = "v=0\r\no=- 42 2 IN IP4 127.0.0.1\r\ns=Reversi\r\nt=0 0\r\n";

test("compressed offer and answer codes round-trip through the actual source", async () => {
  const offer = await peer.packSignal("offer", SDP);
  assert.match(offer, /^r1\./);
  assert.deepEqual(await peer.unpackSignal(offer), { v: 1, kind: "offer", sdp: SDP });

  const answer = await peer.packSignal("answer", SDP);
  assert.deepEqual(await peer.unpackSignal(answer), { v: 1, kind: "answer", sdp: SDP });
  const link = `https://example.test/reversi#g=${offer}`;
  assert.equal(peer.normalizeSignalCode(link), offer);
  assert.deepEqual(await peer.unpackSignal(link), { v: 1, kind: "offer", sdp: SDP });
});

test("uncompressed fallback round-trips when CompressionStream is unavailable", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "CompressionStream");
  Object.defineProperty(globalThis, "CompressionStream", { value: undefined, configurable: true, writable: true });
  try {
    const code = await peer.packSignal("offer", SDP);
    assert.match(code, /^u1\./);
    assert.deepEqual(await peer.unpackSignal(code), { v: 1, kind: "offer", sdp: SDP });
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "CompressionStream", descriptor);
  }
});

test("malformed and unsupported signal codes are rejected", async () => {
  await assert.rejects(() => peer.unpackSignal("not-a-code"), /Koden/);
  await assert.rejects(() => peer.unpackSignal("r1.%%%"), /Koden/);
  await assert.rejects(() => peer.unpackSignal("u1.e30"), /Koden/);
});

test("ICE gathering resolves on completion and removes its listener", async () => {
  const complete = {
    iceGatheringState: "complete",
    addEventListener() { throw new Error("Listener should not be added"); },
    removeEventListener() { throw new Error("Listener should not be removed"); },
  };
  await peer.waitForIceGathering(complete);

  let listener: (() => void) | null = null;
  let removed = false;
  const gathering = {
    iceGatheringState: "gathering",
    addEventListener(type: string, callback: () => void) {
      assert.equal(type, "icegatheringstatechange");
      listener = callback;
    },
    removeEventListener(type: string) {
      assert.equal(type, "icegatheringstatechange");
      removed = true;
    },
  };
  const waiting = peer.waitForIceGathering(gathering);
  gathering.iceGatheringState = "complete";
  assert.ok(listener);
  listener();
  await waiting;
  assert.equal(removed, true);
});

test("network snapshots are strictly validated", () => {
  const snapshot = peer.snapshotOf(peer.createInitialState());
  assert.equal(peer.isSnapshot(snapshot), true);
  assert.equal(peer.isSnapshot({ ...snapshot, board: snapshot.board.slice(1) }), false);
  assert.equal(peer.isSnapshot({ ...snapshot, current: "green" }), false);
  assert.equal(peer.isSnapshot({ ...snapshot, moveNumber: 61 }), false);
  assert.equal(peer.isSnapshot({ ...snapshot, lastMove: 64 }), false);
});

test("host rejects wrong turn, stale and illegal moves but accepts a valid guest move", () => {
  const initial = peer.createInitialState();
  const early = peer.reduceHostPeerMessage(initial, { t: "move", index: 20, moveNumber: 0 });
  assert.equal(early.accepted, false);
  assert.equal(early.state, initial);

  const afterLight = peer.gameReducer(initial, { type: "play", index: 20 });
  const guestMove = peer.getValidMoves(afterLight.board, "dark")[0];
  const accepted = peer.reduceHostPeerMessage(afterLight, { t: "move", index: guestMove.index, moveNumber: 1 });
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.state.moveNumber, 2);
  assert.equal(accepted.state.board[guestMove.index], "dark");

  const stale = peer.reduceHostPeerMessage(afterLight, { t: "move", index: guestMove.index, moveNumber: 0 });
  assert.equal(stale.accepted, false);
  const illegal = peer.reduceHostPeerMessage(afterLight, { t: "move", index: -1, moveNumber: 1 });
  assert.equal(illegal.accepted, false);

  const reset = peer.reduceHostPeerMessage(accepted.state, { t: "reset" });
  assert.equal(reset.accepted, true);
  assert.equal(reset.state.moveNumber, 0);
  assert.deepEqual(reset.state.board, initial.board);
});

test("a complete simulated P2P game keeps host and guest identical after every move", () => {
  let host = peer.createInitialState();
  let guest = peer.createInitialState();
  let plies = 0;

  while (plies < 60) {
    const moves = peer.getValidMoves(host.board, host.current);
    const opponentMoves = peer.getValidMoves(host.board, host.current === "light" ? "dark" : "light");
    if (!moves.length && !opponentMoves.length) break;
    assert.ok(moves.length > 0, "Pass must preserve the current player");
    const move = moves[0];

    if (host.current === "light") {
      host = peer.gameReducer(host, { type: "play", index: move.index });
    } else {
      const result = peer.reduceHostPeerMessage(host, { t: "move", index: move.index, moveNumber: host.moveNumber });
      assert.equal(result.accepted, true, `Guest move ${plies} must be accepted`);
      host = result.state;
    }

    const snapshot = peer.snapshotOf(host);
    assert.equal(peer.isSnapshot(snapshot), true);
    guest = { ...snapshot, board: [...snapshot.board], history: [] };
    assert.deepEqual(guest.board, host.board, `Board sync at ply ${plies}`);
    assert.equal(guest.current, host.current, `Turn sync at ply ${plies}`);
    assert.equal(guest.moveNumber, host.moveNumber, `Move number sync at ply ${plies}`);
    plies += 1;
  }

  assert.ok(plies > 40, "The simulated game should contain a substantial number of moves");
  assert.equal(peer.getValidMoves(host.board, "light").length, 0);
  assert.equal(peer.getValidMoves(host.board, "dark").length, 0);
});

test("React menu and WebRTC handlers are connected", () => {
  assert.match(app, /type GameMode = "cpu" \| "local" \| "p2p"/);
  assert.match(app, /pc\.createDataChannel\("reversi", \{ ordered: true \}\)/);
  assert.match(app, /pc\.ondatachannel = /);
  assert.match(app, /<PeerSettings/);
  assert.match(app, /reduceHostPeerMessage\(current, message\)/);
  assert.match(app, /setRemoteDescription\(\{ type: "answer", sdp: payload\.sdp \}\)/);
});
