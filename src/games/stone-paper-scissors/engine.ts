// Stone Paper Scissors rules. First to three round wins takes the match.
// Pure functions with no React or Supabase imports. The server re-runs the same
// rules in public.sps_choose.
//
// Both players pick at the same time. A pick stays hidden until both are in.
// A tied round is played again and does not count toward either score.

export const WINS_NEEDED = 3;

export type Player = 'P1' | 'P2';
export type Choice = 'stone' | 'paper' | 'scissors';
export type GameStatus = 'IN_PROGRESS' | 'WON';

export type Round = {
  P1: Choice;
  P2: Choice;
  // null for a tied round.
  winner: Player | null;
};

export type GameState = {
  score: Record<Player, number>;
  history: readonly Round[];
  // Pick waiting for the other player. Hidden from the other seat in multiplayer.
  pending: Record<Player, Choice | null>;
  status: GameStatus;
  winner: Player | null;
};

export type PickRejection = 'INVALID_CHOICE' | 'ALREADY_CHOSEN' | 'GAME_OVER';

export type PickResult =
  | { ok: true; state: GameState; round: Round | null }
  | { ok: false; reason: PickRejection };

export const CHOICES: readonly Choice[] = ['stone', 'paper', 'scissors'];

export function isChoice(value: unknown): value is Choice {
  return value === 'stone' || value === 'paper' || value === 'scissors';
}

// Stone beats scissors, scissors beats paper, paper beats stone.
export function roundWinner(p1: Choice, p2: Choice): Player | null {
  if (p1 === p2) return null;
  const p1Wins =
    (p1 === 'stone' && p2 === 'scissors') ||
    (p1 === 'scissors' && p2 === 'paper') ||
    (p1 === 'paper' && p2 === 'stone');
  return p1Wins ? 'P1' : 'P2';
}

export function createInitialGame(): GameState {
  return {
    score: { P1: 0, P2: 0 },
    history: [],
    pending: { P1: null, P2: null },
    status: 'IN_PROGRESS',
    winner: null,
  };
}

export function choose(state: GameState, player: Player, choice: unknown): PickResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (!isChoice(choice)) return { ok: false, reason: 'INVALID_CHOICE' };
  if (state.pending[player] !== null) return { ok: false, reason: 'ALREADY_CHOSEN' };

  const pending = { ...state.pending, [player]: choice };
  if (pending.P1 === null || pending.P2 === null) {
    return { ok: true, round: null, state: { ...state, pending } };
  }

  const p1: Choice = pending.P1;
  const p2: Choice = pending.P2;
  const winner = roundWinner(p1, p2);
  const round: Round = { P1: p1, P2: p2, winner };
  const score = { ...state.score };
  if (winner !== null) score[winner] += 1;

  const history = [...state.history, round];
  const done = score.P1 >= WINS_NEEDED || score.P2 >= WINS_NEEDED;
  const next: GameState = {
    score,
    history,
    pending: { P1: null, P2: null },
    status: done ? 'WON' : 'IN_PROGRESS',
    winner: done ? (score.P1 >= WINS_NEEDED ? 'P1' : 'P2') : null,
  };
  return { ok: true, round, state: next };
}

// Medium bot: looks at the human's most common pick so far and plays the
// counter about 55% of the time. Otherwise it picks at random.
export function chooseBotChoice(state: GameState, random: () => number = Math.random): Choice {
  const counts: Record<Choice, number> = { stone: 0, paper: 0, scissors: 0 };
  for (const round of state.history) counts[round.P1] += 1;
  const favourite = CHOICES.reduce((best, choice) => (counts[choice] > counts[best] ? choice : best));
  if (state.history.length > 0 && random() < 0.55) {
    return CHOICES.find((choice) => roundWinner(choice, favourite) === 'P2') ?? 'paper';
  }
  return CHOICES[Math.floor(random() * CHOICES.length)];
}
