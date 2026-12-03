import { getSupabaseClient } from '../../services/supabase/client';
import {
  MatchOperationError,
  type ConnectFourMatch,
  type Match,
  type MatchResult,
  type MatchResultValue,
  type MatchStatus,
  type TicTacToeMatch,
} from './types';

const matchColumns =
  'id, room_id, game_id, player_x_id, player_o_id, status, board, current_turn, state_version, winner_id, started_at, ended_at';

type MatchRow = {
  id: string;
  room_id: string;
  game_id: string;
  player_x_id: string;
  player_o_id: string;
  status: string;
  board: unknown;
  current_turn: string | null;
  state_version: number;
  winner_id: string | null;
  started_at: string;
  ended_at: string | null;
};

type MatchResultRow = {
  match_id: string;
  player_id: string;
  result: string;
  score: number;
  created_at: string;
};

type MatchResponse = {
  ok?: boolean;
  code?: string;
  message?: string;
  match?: unknown;
};

const CELLS_BY_GAME = {
  'tic-tac-toe': { size: 9, values: ['X', 'O'] },
  'connect-four': { size: 42, values: ['R', 'Y'] },
} as const;

function parseBoard(gameId: string, value: unknown): unknown[] | null {
  if (gameId !== 'tic-tac-toe' && gameId !== 'connect-four') return null;
  const rules = CELLS_BY_GAME[gameId];
  if (!Array.isArray(value) || value.length !== rules.size) return null;

  const allowed: ReadonlyArray<unknown> = [null, ...rules.values];
  if (!value.every((cell) => allowed.includes(cell))) return null;
  return value;
}

function parseMatch(value: unknown): Match | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const board = parseBoard(String(candidate.gameId), candidate.board);

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.roomId !== 'string' ||
    (candidate.gameId !== 'tic-tac-toe' && candidate.gameId !== 'connect-four') ||
    typeof candidate.playerXId !== 'string' ||
    typeof candidate.playerOId !== 'string' ||
    !['ACTIVE', 'COMPLETED', 'ABANDONED'].includes(String(candidate.status)) ||
    !board ||
    !(typeof candidate.currentTurn === 'string' || candidate.currentTurn === null) ||
    typeof candidate.stateVersion !== 'number' ||
    !(typeof candidate.winnerId === 'string' || candidate.winnerId === null) ||
    typeof candidate.startedAt !== 'string' ||
    !(typeof candidate.endedAt === 'string' || candidate.endedAt === null)
  ) {
    return null;
  }

  const base = {
    id: candidate.id,
    roomId: candidate.roomId,
    playerXId: candidate.playerXId,
    playerOId: candidate.playerOId,
    status: candidate.status as MatchStatus,
    currentTurn: candidate.currentTurn,
    stateVersion: candidate.stateVersion,
    winnerId: candidate.winnerId,
    startedAt: candidate.startedAt,
    endedAt: candidate.endedAt,
  };

  if (candidate.gameId === 'connect-four') {
    return { ...base, gameId: 'connect-four', board: board as unknown as ConnectFourMatch['board'] };
  }
  return { ...base, gameId: 'tic-tac-toe', board: board as unknown as TicTacToeMatch['board'] };
}

function rowToMatch(row: MatchRow): Match {
  const match = parseMatch({
    id: row.id,
    roomId: row.room_id,
    gameId: row.game_id,
    playerXId: row.player_x_id,
    playerOId: row.player_o_id,
    status: row.status,
    board: row.board,
    currentTurn: row.current_turn,
    stateVersion: row.state_version,
    winnerId: row.winner_id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  });

  if (!match) {
    throw new MatchOperationError(
      'INVALID_MATCH_STATE',
      'The game state could not be read. Refresh and try again.',
      500,
    );
  }

  return match;
}

function rowToMatchResult(row: MatchResultRow): MatchResult {
  return {
    matchId: row.match_id,
    playerId: row.player_id,
    result: row.result as MatchResultValue,
    score: row.score,
    createdAt: row.created_at,
  };
}

async function errorPayload(response: Response): Promise<MatchResponse> {
  try {
    return (await response.json()) as MatchResponse;
  } catch {
    return {};
  }
}

export async function loadMatch(matchId: string): Promise<Match | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('matches')
    .select(matchColumns)
    .eq('id', matchId)
    .maybeSingle<MatchRow>();

  if (error) {
    throw new MatchOperationError(
      'MATCH_LOAD_FAILED',
      'We could not load the game. Please try again.',
      500,
    );
  }

  return data ? rowToMatch(data) : null;
}

export async function loadMatchResults(
  matchId: string,
): Promise<MatchResult[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('match_results')
    .select('match_id, player_id, result, score, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true })
    .returns<MatchResultRow[]>();

  if (error) {
    throw new MatchOperationError(
      'MATCH_RESULTS_FAILED',
      'We could not load the final result. Please try again.',
      500,
    );
  }

  return (data ?? []).map(rowToMatchResult);
}

export async function makeMatchMove(
  matchId: string,
  cellIndex: number,
  expectedVersion: number,
): Promise<Match> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke<MatchResponse>(
    'room-operations',
    {
      body: {
        action: 'move',
        matchId,
        cellIndex,
        expectedVersion,
      },
    },
  );

  if (!error && data?.ok === true) {
    const match = parseMatch(data.match);
    if (match) return match;
  }

  if (error?.context instanceof Response) {
    const payload = await errorPayload(error.context);
    throw new MatchOperationError(
      payload.code ?? 'ROOM_OPERATION_FAILED',
      payload.message ?? 'We could not play that move. Please try again.',
      error.context.status,
      parseMatch(payload.match),
    );
  }

  if (data?.ok === false) {
    throw new MatchOperationError(
      data.code ?? 'ROOM_OPERATION_FAILED',
      data.message ?? 'We could not play that move. Please try again.',
      400,
      parseMatch(data.match),
    );
  }

  throw new MatchOperationError(
    'NETWORK_ERROR',
    'We could not reach the game. Check your connection and try again.',
    0,
  );
}

export type RematchRequestResult = {
  rematchRequested: boolean;
  requestedBy: string;
  nextPlayerXId: string;
};

export type RematchAcceptResult = {
  match: Match;
  alreadyStarted: boolean;
};

type RematchResponse = {
  ok?: boolean;
  code?: string;
  message?: string;
  match?: unknown;
  rematchRequested?: boolean;
  requestedBy?: string;
  nextPlayerXId?: string;
  alreadyStarted?: boolean;
};

async function performRematchOperation(
  action: 'rematch-request' | 'rematch-accept',
  matchId: string,
): Promise<RematchResponse> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke<RematchResponse>(
    'room-operations',
    { body: { action, matchId } },
  );

  if (!error && data?.ok === true) return data;

  if (error?.context instanceof Response) {
    const payload = await errorPayload(error.context);
    throw new MatchOperationError(
      payload.code ?? 'ROOM_OPERATION_FAILED',
      payload.message ?? 'We could not set up a rematch. Please try again.',
      error.context.status,
      parseMatch(payload.match),
    );
  }

  throw new MatchOperationError(
    'NETWORK_ERROR',
    'We could not reach the game. Check your connection and try again.',
    0,
  );
}

export async function requestMatchRematch(
  matchId: string,
): Promise<RematchRequestResult> {
  const result = await performRematchOperation('rematch-request', matchId);
  if (
    result.rematchRequested !== true ||
    typeof result.requestedBy !== 'string' ||
    typeof result.nextPlayerXId !== 'string'
  ) {
    throw new MatchOperationError(
      'ROOM_OPERATION_FAILED',
      'We could not request a rematch. Please try again.',
      500,
    );
  }

  return {
    rematchRequested: true,
    requestedBy: result.requestedBy,
    nextPlayerXId: result.nextPlayerXId,
  };
}

export async function acceptMatchRematch(
  matchId: string,
): Promise<RematchAcceptResult> {
  const result = await performRematchOperation('rematch-accept', matchId);
  const match = parseMatch(result.match);
  if (!match) {
    throw new MatchOperationError(
      'ROOM_OPERATION_FAILED',
      'We could not start the rematch. Please try again.',
      500,
    );
  }

  return { match, alreadyStarted: result.alreadyStarted === true };
}
