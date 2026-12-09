export type Mark = "X" | "O";
export type Board = (Mark | null)[];
export type GameState = { board: Board; closed: boolean };
const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export function newGame(): GameState { return { board: Array<Mark | null>(9).fill(null), closed: false }; }
export function winningLine(board: Board): number[] {
  return lines.find(([a,b,c]) => board[a] !== null && board[a] === board[b] && board[a] === board[c]) ?? [];
}
export function outcome(board: Board): Mark | "draw" | null {
  const line = winningLine(board);
  return line.length ? board[line[0]] : board.every(Boolean) ? "draw" : null;
}
function findWin(board: Board, mark: Mark): number | undefined {
  const index = board.findIndex((cell, i) => {
    if (cell !== null) return false;
    const next = [...board]; next[i] = mark;
    return outcome(next) === mark;
  });
  return index < 0 ? undefined : index;
}
export function playMove(game: GameState, index: number): GameState {
  if (game.closed || outcome(game.board) || !Number.isInteger(index) || index < 0 || index > 8 || game.board[index] !== null) return game;
  const board = [...game.board];
  board[index] = "X";
  if (!outcome(board)) {
    const choice = findWin(board, "O") ?? findWin(board, "X") ?? [4,0,8,2,6,1,3,5,7].find(i => board[i] === null);
    if (choice !== undefined) board[choice] = "O";
  }
  return { ...game, board };
}
