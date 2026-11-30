import { chooseMove } from './ai.js';

self.onmessage = (e) => {
  const { id, board, color, difficulty, timeMs } = e.data;
  const move = chooseMove(board, color, difficulty, { timeMs });
  self.postMessage({ id, move });
};
