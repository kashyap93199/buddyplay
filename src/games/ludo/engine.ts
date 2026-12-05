// Ludo rules engine. Pure functions only: no database, no network.
//
// Rules (confirmed in chat):
//   * A token leaves the base only with a 6, onto its own start square.
//   * A 6 gives a bonus roll. A capture also gives a bonus roll.
//   * A 6 with no legal move still gives the bonus roll. A roll with no 6 and no legal move passes the turn.
//   * Capture is on. A token on a safe square cannot be captured.
//   * Finishing needs an exact roll. Overshooting the centre is not allowed.
//   * Ranking runs until one player is left. Every finished player gets a rank (1st to 4th).
//   * Three 6s in a row: the third roll is cancelled and the turn passes.
//
// Assumption to confirm: star squares count as safe in addition to the start squares.
//
// Progress values per token:
//   -1      base (in the yard)
//   0..50   shared loop, counted from the owner's start square (51 squares;
//           the last one is the square just before the start)
//   51..55  own home column (never captured)
//   56      finished (centre)
//
// Optional RulesConfig (defined below) is the last argument. Defaults reproduce the rules above.

export const COLORS = ['red', 'green', 'yellow', 'blue'] as const;
export type Color = (typeof COLORS)[number];

// ---------- Rules configuration ----------

export type RulesConfig = {
  // Bonus roll after a capture (default ON).
  extraRollOnCapture: boolean;
  // Bonus roll after a token reaches the centre (default ON).
  extraRollOnHome: boolean;
  // Approved: keep ranking 2nd..4th after the first finisher (default ON).
  // OFF = the match ends at the first finisher.
  continueForRankings: boolean;
  // House rule (default OFF): two tokens of one player on a non-safe square block opponents.
  blocksEnabled: boolean;
  // House rule (default OFF). Not implemented yet: it needs a per-player capture count in the state.
  // Turning it on is rejected by validateRules so it can never be ignored silently.
  requireCaptureBeforeHome: boolean;
  // UI option: play a single legal move automatically after a short delay (default ON).
  forcedMoveAutoPlay: boolean;
  // Server timer for one action (roll or move). Spec: 15 seconds.
  actionTimeoutSeconds: number;
  // Grace period after a player disconnects before the server auto-plays for them (spec: 30 to 45 seconds).
  disconnectGraceSeconds: number;
};

export const DEFAULT_RULES: RulesConfig = {
  extraRollOnCapture: true,
  extraRollOnHome: true,
  continueForRankings: true,
  blocksEnabled: false,
  requireCaptureBeforeHome: false,
  forcedMoveAutoPlay: true,
  actionTimeoutSeconds: 15,
  disconnectGraceSeconds: 30,
};

// Returns the complete rules object, or throws if a value is unsupported or out of range.
export function validateRules(overrides: Partial<RulesConfig> = {}): RulesConfig {
  const rules: RulesConfig = { ...DEFAULT_RULES, ...overrides };
  if (rules.requireCaptureBeforeHome) {
    throw new Error('requireCaptureBeforeHome is not implemented yet.');
  }
  if (!Number.isInteger(rules.disconnectGraceSeconds) || rules.disconnectGraceSeconds < 30 || rules.disconnectGraceSeconds > 45) {
    throw new Error('disconnectGraceSeconds must be a whole number from 30 to 45.');
  }
  if (!Number.isInteger(rules.actionTimeoutSeconds) || rules.actionTimeoutSeconds < 5 || rules.actionTimeoutSeconds > 60) {
    throw new Error('actionTimeoutSeconds must be a whole number from 5 to 60.');
  }
  return rules;
}

// Colours used for a game with the given number of players.
// 2 players sit on opposite corners (red and yellow, start squares 26 apart), as the spec requires.
// 3 and 4 players use the next seats in turn order.
export function seatColorsFor(count: number): Color[] {
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  if (count === 4) return ['red', 'green', 'yellow', 'blue'];
  throw new Error('Ludo needs 2 to 4 players.');
}

export const TOKENS_PER_PLAYER = 4;
export const BASE = -1;
export const LAST_LOOP_PROGRESS = 50;
export const FINISH = 56;
const LOOP_SIZE = 52;

// Absolute loop index of each colour's start square.
export const START_OFFSET: Record<Color, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
// Start squares and star squares. Tokens standing here cannot be captured.
export const SAFE_LOOP_INDEXES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];
const SAFE_LOOP_SQUARES: ReadonlySet<number> = new Set(SAFE_LOOP_INDEXES);

export type Token = number;

export type LudoPlayer = {
  color: Color;
  tokens: Token[];
  // 1 = first to finish, null = still playing.
  rank: number | null;
};

export type LudoStatus = 'IN_PROGRESS' | 'FINISHED';

export type LudoState = {
  players: LudoPlayer[];
  turn: Color;
  phase: 'ROLL' | 'MOVE';
  dice: number | null;
  lastRoll: number | null;
  // Consecutive 6s by the current player. The third 6 forfeits the turn.
  sixStreak: number;
  ranked: Color[];
  status: LudoStatus;
};

export type LudoRejection =
  | 'GAME_OVER'
  | 'WRONG_PHASE'
  | 'INVALID_DICE'
  | 'ILLEGAL_TOKEN';

// What happened in one action. All flags are always present.
export type LudoEvents = {
  captured: Color[];
  enteredHome: boolean;
  extraRoll: boolean;
  turnPassed: boolean;
  won: boolean;
  threeSixes: boolean;
};

export type LudoResult =
  | { ok: true; state: LudoState; captured: Color[]; events: LudoEvents }
  | { ok: false; reason: LudoRejection };

function emptyEvents(): LudoEvents {
  return { captured: [], enteredHome: false, extraRoll: false, turnPassed: false, won: false, threeSixes: false };
}

function mergeEvents(first: LudoEvents, second: LudoEvents): LudoEvents {
  return {
    captured: [...first.captured, ...second.captured],
    enteredHome: first.enteredHome || second.enteredHome,
    extraRoll: second.extraRoll,
    turnPassed: second.turnPassed,
    won: first.won || second.won,
    threeSixes: first.threeSixes || second.threeSixes,
  };
}

// Creates a game for the given colours. Seats are kept in COLORS order, so the turn order is fixed.
export function createLudoGame(activeColors: readonly Color[]): LudoState {
  const unique = new Set(activeColors);
  if (unique.size !== activeColors.length) throw new Error('Duplicate Ludo colour.');
  if (activeColors.length < 2 || activeColors.length > 4) throw new Error('Ludo needs 2 to 4 players.');
  for (const color of activeColors) {
    if (!(COLORS as readonly string[]).includes(color)) throw new Error(`Unknown Ludo colour: ${color}`);
  }
  const ordered = COLORS.filter((color) => unique.has(color));
  return {
    players: ordered.map((color) => ({
      color,
      tokens: Array.from({ length: TOKENS_PER_PLAYER }, () => BASE),
      rank: null,
    })),
    turn: ordered[0],
    phase: 'ROLL',
    dice: null,
    lastRoll: null,
    sixStreak: 0,
    ranked: [],
    status: 'IN_PROGRESS',
  };
}

// Absolute loop square for a progress value, or null when the token is off the shared loop.
export function absoluteSquare(color: Color, progress: Token): number | null {
  if (progress < 0 || progress > LAST_LOOP_PROGRESS) return null;
  return (START_OFFSET[color] + progress) % LOOP_SIZE;
}

export function isSafeSquare(square: number): boolean {
  return SAFE_LOOP_SQUARES.has(square);
}

export function rollDie(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 6);
}

function canMove(progress: Token, dice: number): boolean {
  if (progress === FINISH) return false;
  if (progress === BASE) return dice === 6;
  return progress + dice <= FINISH;
}

// Non-safe loop squares where two or more tokens of one player (not the mover) stand.
function blockedSquaresFor(state: LudoState, mover: Color): Set<number> {
  const blocked = new Set<number>();
  for (const player of state.players) {
    if (player.color === mover) continue;
    const counts = new Map<number, number>();
    for (const progress of player.tokens) {
      const square = absoluteSquare(player.color, progress);
      if (square === null || isSafeSquare(square)) continue;
      counts.set(square, (counts.get(square) ?? 0) + 1);
    }
    for (const [square, count] of counts) {
      if (count >= 2) blocked.add(square);
    }
  }
  return blocked;
}

// True when a move from `from` by `dice` passes or lands on a blocked loop square.
function crossesBlock(color: Color, from: Token, dice: number, blocked: ReadonlySet<number>): boolean {
  if (from === BASE || blocked.size === 0) return false;
  for (let step = 1; step <= dice; step += 1) {
    const progress = from + step;
    if (progress > LAST_LOOP_PROGRESS) break; // home column: no blocks there
    const square = absoluteSquare(color, progress);
    if (square !== null && blocked.has(square)) return true;
  }
  return false;
}

// Token indexes the current player may move with the rolled dice.
export function legalTokens(state: LudoState, rules: RulesConfig = DEFAULT_RULES): number[] {
  if (state.status !== 'IN_PROGRESS' || state.phase !== 'MOVE' || state.dice === null) return [];
  const player = findPlayer(state, state.turn);
  const dice = state.dice as number;
  const blocked = rules.blocksEnabled ? blockedSquaresFor(state, state.turn) : new Set<number>();
  const legal: number[] = [];
  player.tokens.forEach((progress, index) => {
    if (canMove(progress, dice) && !crossesBlock(state.turn, progress, dice, blocked)) legal.push(index);
  });
  return legal;
}

function findPlayer(state: LudoState, color: Color): LudoPlayer {
  const player = state.players.find((candidate) => candidate.color === color);
  if (!player) throw new Error(`No Ludo player for ${color}.`);
  return player;
}

// Next colour still playing, going round in seat order.
function nextActiveColor(players: readonly LudoPlayer[], current: Color): Color {
  const index = players.findIndex((player) => player.color === current);
  for (let step = 1; step <= players.length; step += 1) {
    const candidate = players[(index + step) % players.length];
    if (candidate.rank === null) return candidate.color;
  }
  return current;
}

// Ends the current action. keepTurn = true keeps the same player (bonus roll) and their 6 streak.
function endTurn(state: LudoState, keepTurn: boolean): LudoState {
  const turn = keepTurn || state.status === 'FINISHED' ? state.turn : nextActiveColor(state.players, state.turn);
  const sixStreak = keepTurn ? state.sixStreak : 0;
  return { ...state, turn, phase: 'ROLL', dice: null, sixStreak };
}

export function roll(state: LudoState, value: number, rules: RulesConfig = DEFAULT_RULES): LudoResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (state.phase !== 'ROLL') return { ok: false, reason: 'WRONG_PHASE' };
  if (!Number.isInteger(value) || value < 1 || value > 6) return { ok: false, reason: 'INVALID_DICE' };

  const streak = value === 6 ? state.sixStreak + 1 : 0;
  if (streak === 3) {
    // Third 6 in a row: the turn is forfeited without any move.
    const events = { ...emptyEvents(), threeSixes: true, turnPassed: true };
    return { ok: true, state: endTurn({ ...state, lastRoll: value, sixStreak: 3 }, false), captured: [], events };
  }

  const rolled: LudoState = { ...state, dice: value, lastRoll: value, phase: 'MOVE', sixStreak: streak };
  if (legalTokens(rolled, rules).length === 0) {
    // No legal move: a 6 is still an extra turn, any other roll passes the turn.
    const events = { ...emptyEvents(), extraRoll: value === 6, turnPassed: value !== 6 };
    return { ok: true, state: endTurn(rolled, value === 6), captured: [], events };
  }
  return { ok: true, state: rolled, captured: [], events: emptyEvents() };
}

export function moveToken(state: LudoState, tokenIndex: number, rules: RulesConfig = DEFAULT_RULES): LudoResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  if (state.phase !== 'MOVE' || state.dice === null) return { ok: false, reason: 'WRONG_PHASE' };
  if (!legalTokens(state, rules).includes(tokenIndex)) return { ok: false, reason: 'ILLEGAL_TOKEN' };

  const dice = state.dice;
  const color = state.turn;
  const players: LudoPlayer[] = state.players.map((player) => ({ ...player, tokens: [...player.tokens] }));
  const mover = players.find((player) => player.color === color) as LudoPlayer;
  const from = mover.tokens[tokenIndex];
  const to = from === BASE ? 0 : from + dice;
  mover.tokens[tokenIndex] = to;

  // Capture: any other colour's token on the same non-safe loop square goes back to base.
  const captured: Color[] = [];
  const landing = absoluteSquare(color, to);
  if (landing !== null && !isSafeSquare(landing)) {
    for (const other of players) {
      if (other.color === color) continue;
      other.tokens = other.tokens.map((progress) => {
        if (absoluteSquare(other.color, progress) === landing) {
          if (!captured.includes(other.color)) captured.push(other.color);
          return BASE;
        }
        return progress;
      });
    }
  }

  // Finishing: a player with all four tokens home gets the next rank.
  let ranked = state.ranked;
  const finishedNow = mover.tokens.every((progress) => progress === FINISH);
  if (finishedNow && mover.rank === null) {
    mover.rank = ranked.length + 1;
    ranked = [...ranked, color];
  }
  let status: LudoStatus = state.status;
  const remaining = players.filter((player) => player.rank === null);
  if (remaining.length <= 1) {
    if (remaining.length === 1) {
      remaining[0].rank = ranked.length + 1;
      ranked = [...ranked, remaining[0].color];
    }
    status = 'FINISHED';
  }
  // continueForRankings off: the match ends at the first finisher.
  if (!rules.continueForRankings && ranked.length > 0) {
    status = 'FINISHED';
  }

  const movedState: LudoState = { ...state, players, ranked, status, dice: null, phase: 'ROLL' };
  // A 6, a capture, or a token reaching the centre gives a bonus roll to the same player,
  // unless that player just finished (all four tokens home). Each action gives at most one bonus roll.
  const reachedHome = to === FINISH;
  const bonus =
    (dice === 6 ||
      (rules.extraRollOnCapture && captured.length > 0) ||
      (rules.extraRollOnHome && reachedHome)) &&
    mover.rank === null &&
    status === 'IN_PROGRESS';
  const events: LudoEvents = {
    captured,
    enteredHome: reachedHome,
    extraRoll: bonus,
    turnPassed: !bonus && status === 'IN_PROGRESS',
    won: mover.rank === 1,
    threeSixes: false,
  };
  return { ok: true, state: endTurn(movedState, bonus), captured, events };
}

// Simple bot: prefer a capture, then finishing, then leaving the base, then the furthest token.
export function chooseBotToken(state: LudoState, rules: RulesConfig = DEFAULT_RULES): number | null {
  const legal = legalTokens(state, rules);
  if (legal.length === 0) return null;
  const player = findPlayer(state, state.turn);
  const dice = state.dice as number;

  let best = legal[0];
  let bestScore = -Infinity;
  for (const index of legal) {
    const from = player.tokens[index];
    const to = from === BASE ? 0 : from + dice;
    let score = to;
    if (to === FINISH) score += 1000;
    if (from === BASE) score += 500;
    const landing = absoluteSquare(state.turn, to);
    if (landing !== null && !isSafeSquare(landing)) {
      const hitsOpponent = state.players.some(
        (other) =>
          other.color !== state.turn &&
          other.tokens.some((progress) => absoluteSquare(other.color, progress) === landing),
      );
      if (hitsOpponent) score += 2000;
    }
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best;
}

// Timeout action (15 seconds). Rolls if the player has not rolled yet, then moves with the bot's choice.
// A roll that passes the turn, or a third 6, stops here with no move.
export function autoAction(
  state: LudoState,
  random: () => number = Math.random,
  rules: RulesConfig = DEFAULT_RULES,
): LudoResult {
  if (state.status !== 'IN_PROGRESS') return { ok: false, reason: 'GAME_OVER' };
  let current = state;
  let events = emptyEvents();
  if (current.phase === 'ROLL') {
    const rolled = roll(current, rollDie(random), rules);
    if (!rolled.ok) return rolled;
    current = rolled.state;
    events = rolled.events;
    if (current.phase !== 'MOVE') return { ok: true, state: current, captured: events.captured, events };
  }
  const index = chooseBotToken(current, rules);
  if (index === null) return { ok: false, reason: 'ILLEGAL_TOKEN' };
  const moved = moveToken(current, index, rules);
  if (!moved.ok) return moved;
  return {
    ok: true,
    state: moved.state,
    captured: [...events.captured, ...moved.captured],
    events: mergeEvents(events, moved.events),
  };
}
