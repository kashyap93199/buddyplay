// Memory Match rules (4x4 grid, 8 pairs). Pure functions with no React or
// Supabase imports, so the same logic runs in the browser, in unit tests, and
// (later) in the trusted server function that re-checks every move.
//
// Turn rules:
// - Flip one card, then a second card. A matching pair is kept and the same
//   player keeps the turn. A mismatch passes the turn. The two mismatched cards
//   stay face up until the next flip, so the other player can see them.
// - The game ends when all 16 cards are matched. Most pairs wins; equal is a draw.

export const GRID_SIZE = 4;
export const CARD_COUNT = GRID_SIZE * GRID_SIZE;
export const PAIR_COUNT = CARD_COUNT / 2;

// Player 1 is the viewer (or the first seat in a room). Player 2 is the buddy.
export type Player = 'P1' | 'P2';
export type GameStatus = 'IN_PROGRESS' | 'WON' | 'DRAW';

export type FlipRejection =
  | 'OUT_OF_BOUNDS'
  | 'CARD_UNAVAILABLE'
  | 'GAME_OVER'
  | 'WRONG_TURN';

export type GameState = {
  // Symbol index (0 to PAIR_COUNT - 1) for each card. Must stay secret from
  // players in multiplayer; only the server reads it.
  deck: readonly number[];
  matched: readonly boolean[];
  // Face-up cards for the current turn: empty, one card (waiting for the
  // second), or two cards (a mismatch still showing).
  revealed: readonly number[];
  currentTurn: Player;
  score: Record<Player, number>;
  status: GameStatus;
  winner: Player | null;
};

export type FlipResult =
  | { ok: true; state: GameState; matchedPair: boolean }
  | { ok: false; reason: FlipRejection };

// Deterministic PRNG so a seed always produces the same deck (used in tests and
// by the server, which stores the seed with the match).
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffledDeck(seed: number): number[] {
  const symbols: number[] = [];
  for (let symbol = 0; symbol < PAIR_COUNT; symbol += 1) {
    symbols.push(symbol, symbol);
  }
  const random = mulberry32(seed);
  for (let i = symbols.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
  }
  return symbols;
}

export function createInitialGame(seed: number): GameState {
  return {
    deck: shuffledDeck(seed),
    matched: Array.from({ length: CARD_COUNT }, () => false),
    revealed: [],
    currentTurn: 'P1',
    score: { P1: 0, P2: 0 },
    status: 'IN_PROGRESS',
    winner: null,
  };
}

export function otherPlayer(player: Player): Player {
  return player === 'P1' ? 'P2' : 'P1';
}

export function flipCard(state: GameState, index: number, player: Player): FlipResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (player !== state.currentTurn) return { ok: false, reason: 'WRONG_TURN' };
  if (!Number.isInteger(index) || index < 0 || index >= CARD_COUNT) {
    return { ok: false, reason: 'OUT_OF_BOUNDS' };
  }

  // A mismatch from the previous turn is hidden as soon as the next flip starts.
  const visible = state.revealed.length === 2 ? [] : [...state.revealed];
  if (state.matched[index] || visible.includes(index)) {
    return { ok: false, reason: 'CARD_UNAVAILABLE' };
  }

  const revealed = [...visible, index];

  if (revealed.length === 1) {
    return {
      ok: true,
      matchedPair: false,
      state: { ...state, revealed },
    };
  }

  const [first, second] = revealed;
  if (state.deck[first] === state.deck[second]) {
    const matched = [...state.matched];
    matched[first] = true;
    matched[second] = true;
    const score = { ...state.score, [player]: state.score[player] + 1 };
    const next: GameState = {
      ...state,
      matched,
      revealed: [],
      score,
      currentTurn: player,
    };
    return { ok: true, matchedPair: true, state: finishIfDone(next) };
  }

  // Mismatch: the turn passes, the two cards stay face up until the next flip.
  return {
    ok: true,
    matchedPair: false,
    state: { ...state, revealed, currentTurn: otherPlayer(player) },
  };
}

function finishIfDone(state: GameState): GameState {
  if (!state.matched.every(Boolean)) return state;
  if (state.score.P1 === state.score.P2) {
    return { ...state, status: 'DRAW', winner: null };
  }
  const winner: Player = state.score.P1 > state.score.P2 ? 'P1' : 'P2';
  return { ...state, status: 'WON', winner };
}

// What a player can currently see: cards already matched and the face-up cards.
export function visibleSymbols(state: GameState): (number | null)[] {
  return state.deck.map((symbol, index) =>
    state.matched[index] || state.revealed.includes(index) ? symbol : null,
  );
}

// ---------- Medium bot ----------
// The bot remembers cards it has seen, but not perfectly: it recalls a known
// pair about 80% of the time and picks a random card otherwise. That is
// beatable but not trivial.

export type BotMemory = ReadonlyMap<number, number>; // card index -> symbol

export function rememberReveals(memory: BotMemory, state: GameState): Map<number, number> {
  const next = new Map(memory);
  for (const index of state.revealed) next.set(index, state.deck[index]);
  for (let index = 0; index < CARD_COUNT; index += 1) {
    if (state.matched[index]) next.delete(index);
  }
  return next;
}

export function chooseBotFlip(
  state: GameState,
  memory: BotMemory,
  random: () => number = Math.random,
): number {
  // Unmatched cards. While one card is face up, the bot may not pick it again.
  const candidates = Array.from({ length: CARD_COUNT }, (_, index) => index).filter(
    (index) =>
      !state.matched[index] && !(state.revealed.length === 1 && state.revealed[0] === index),
  );
  if (candidates.length === 0) throw new Error('No card to flip.');

  // Second card of a turn: complete a known pair if the bot remembers one.
  if (state.revealed.length === 1) {
    const [first] = state.revealed;
    const partner = candidates.find((index) => memory.get(index) === state.deck[first]);
    if (partner !== undefined && random() < 0.8) return partner;
    return pickUnknown(candidates, memory, random);
  }

  // First card: if two known cards match, flip one of them.
  const bySymbol = new Map<number, number[]>();
  for (const index of candidates) {
    const symbol = memory.get(index);
    if (symbol === undefined) continue;
    bySymbol.set(symbol, [...(bySymbol.get(symbol) ?? []), index]);
  }
  for (const indexes of bySymbol.values()) {
    if (indexes.length >= 2 && random() < 0.8) return indexes[0];
  }
  return pickUnknown(candidates, memory, random);
}

function pickUnknown(candidates: number[], memory: BotMemory, random: () => number): number {
  const unknown = candidates.filter((index) => !memory.has(index));
  const pool = unknown.length > 0 ? unknown : candidates;
  return pool[Math.floor(random() * pool.length)];
}
