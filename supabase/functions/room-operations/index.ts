import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const corsHeaders = {
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

type JsonObject = Record<string, unknown>;

// Keep in step with public.games. The database re-checks every game id.
const playableGames = [
  'tic-tac-toe',
  'connect-four',
  'memory-match',
  'dots-and-boxes',
  'stone-paper-scissors',
];
const spsChoices = ['stone', 'paper', 'scissors'];

type RoomAction =
  | 'create'
  | 'join'
  | 'leave'
  | 'start'
  | 'heartbeat'
  | 'move'
  | 'ludo-create'
  | 'ludo-start'
  | 'ludo-takeover'
  | 'ludo-roll'
  | 'ludo-move'
  | 'ludo-bot-step'
  | 'rematch-request'
  | 'rematch-accept'
  | 'switch-request'
  | 'switch-respond'
  | 'switch-cancel';

const actionNames = new Set<RoomAction>([
  'create',
  'join',
  'leave',
  'start',
  'heartbeat',
  'move',
  'ludo-create',
  'ludo-start',
  'ludo-takeover',
  'ludo-roll',
  'ludo-move',
  'ludo-bot-step',
  'rematch-request',
  'rematch-accept',
  'switch-request',
  'switch-respond',
  'switch-cancel',
]);

const ludoColors = ['red', 'green', 'yellow', 'blue'];

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

function errorResponse(
  code: string,
  message: string,
  status: number,
  extra: Record<string, unknown> = {},
): Response {
  return response({ ok: false, code, message, ...extra }, status);
}

function stringValue(body: JsonObject, key: string): string | undefined {
  const value = body[key];
  return typeof value === 'string' ? value : undefined;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function actionErrorStatus(code: string): number {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return 404;
    case 'ROOM_EXPIRED':
      return 410;
    case 'ROOM_FULL':
    case 'ALREADY_IN_ANOTHER_ROOM':
    case 'GAME_IN_PROGRESS':
    case 'GAME_ALREADY_STARTED':
    case 'ROOM_NOT_READY':
      return 409;
    case 'STALE_STATE':
      return 409;
    case 'NOT_YOUR_TURN':
    case 'WRONG_PHASE':
    case 'CELL_OCCUPIED':
    case 'CARD_UNAVAILABLE':
    case 'LINE_TAKEN':
    case 'ALREADY_CHOSEN':
    case 'COLUMN_FULL':
    case 'REMATCH_NOT_AVAILABLE':
    case 'REMATCH_NOT_REQUESTED':
    case 'REMATCH_OWN_REQUEST':
      return 409;
    case 'HOST_ONLY':
    case 'NOT_A_MEMBER':
    case 'NOT_A_PARTICIPANT':
      return 403;
    case 'GAME_ALREADY_SELECTED':
    case 'GAME_NOT_AVAILABLE':
    case 'NOT_ENOUGH_PLAYERS':
    case 'SWITCH_ALREADY_PENDING':
    case 'SWITCH_OWN_REQUEST':
      return 409;
    case 'SWITCH_NOT_FOUND':
      return 404;
    case 'MATCH_NOT_FOUND':
      return 404;
    case 'SEAT_NOT_FOUND':
      return 404;
    case 'SEAT_NOT_HUMAN':
    case 'SEAT_NOT_DISCONNECTED':
      return 409;
    case 'CANNOT_TAKE_OWN_SEAT':
      return 403;
    case 'BUSY':
      return 409;
    case 'ROOM_UNAVAILABLE':
    case 'GAME_OVER':
    case 'GAME_NOT_ACTIVE':
      return 409;
    default:
      return 400;
  }
}

// Browser origins allowed to call this function. Requests without an Origin header
// (server-to-server, curl) are not affected by CORS.
const ALLOWED_ORIGIN_PATTERNS: RegExp[] = [
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/\d+-[a-z0-9]+\.e2b\.app$/,
];
// Production site origin, set as the APP_ORIGIN secret before going live.
const APP_ORIGIN = Deno.env.get('APP_ORIGIN')?.trim() || null;

function withCors(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  const origin = req.headers.get('origin');
  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  const allowedOrigin =
    origin !== null &&
    ((APP_ORIGIN !== null && origin === APP_ORIGIN) ||
      ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin)))
      ? origin
      : null;
  if (allowedOrigin !== null) headers.set('Access-Control-Allow-Origin', allowedOrigin);
  else headers.delete('Access-Control-Allow-Origin');
  return new Response(res.body, { status: res.status, headers });
}

const serve = (handler: (req: Request) => Promise<Response>) =>
  Deno.serve(async (req: Request) => withCors(req, await handler(req)));

serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Use POST for room actions.', 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return errorResponse(
      'SERVER_NOT_CONFIGURED',
      'Online rooms are not available right now.',
      503,
    );
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return errorResponse(
      'NOT_AUTHENTICATED',
      'Log in and try again.',
      401,
    );
  }

  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) {
    return errorResponse(
      'NOT_AUTHENTICATED',
      'Log in and try again.',
      401,
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  const { data: authData, error: authError } =
    await admin.auth.getUser(accessToken);

  if (authError || !authData.user) {
    return errorResponse(
      'NOT_AUTHENTICATED',
      'Log in and try again.',
      401,
    );
  }

  // Accounts only: guest (anonymous) sessions cannot create or join rooms.
  if (authData.user.is_anonymous === true) {
    return errorResponse(
      'ACCOUNT_REQUIRED',
      'Log in with an account to use rooms.',
      403,
    );
  }

  let body: JsonObject;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return errorResponse('INVALID_REQUEST', 'Check the room request.', 400);
    }
    body = parsed as JsonObject;
  } catch {
    return errorResponse('INVALID_REQUEST', 'Check the room request.', 400);
  }

  const action = stringValue(body, 'action');
  if (!action || !actionNames.has(action as RoomAction)) {
    return errorResponse('INVALID_ACTION', 'That room action is not available.', 400);
  }

  const playerId = authData.user.id;
  let rpcName: string;
  let parameters: Record<string, unknown>;

  switch (action as RoomAction) {
    case 'create': {
      const gameId = stringValue(body, 'gameId') ?? 'tic-tac-toe';
      // The database re-checks against the games table; this is the early reject.
      if (!playableGames.includes(gameId)) {
        return errorResponse('INVALID_GAME', 'That game is not available.', 400);
      }
      rpcName = 'create_room';
      parameters = { p_player_id: playerId, p_game_id: gameId };
      break;
    }
    case 'join': {
      const code = stringValue(body, 'code')?.trim().toUpperCase() ?? '';
      if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(code)) {
        return errorResponse(
          'INVALID_CODE',
          'Enter a valid 6-character room code.',
          400,
        );
      }
      rpcName = 'join_room';
      parameters = { p_player_id: playerId, p_code: code };
      break;
    }
    case 'move': {
      const matchId = stringValue(body, 'matchId') ?? '';
      const cellIndex = body.cellIndex;
      const expectedVersion = body.expectedVersion;
      if (!isUuid(matchId)) {
        return errorResponse('INVALID_MATCH', 'That game is not available.', 400);
      }
      let moveAction: JsonObject;
      if (typeof body.choice === 'string') {
        // Stone Paper Scissors: a hidden pick, not a board cell.
        if (!spsChoices.includes(body.choice)) {
          return errorResponse(
            'INVALID_CHOICE',
            'Choose stone, paper, or scissors.',
            400,
          );
        }
        moveAction = { choice: body.choice };
      } else {
        // Range is checked here only as a shape check. The database checks the
        // exact range for each game: 0-8 (tic-tac-toe), 0-6 (Connect Four
        // column), 0-15 (Memory Match card), 0-39 (Dots & Boxes line).
        if (
          !Number.isInteger(cellIndex) ||
          (cellIndex as number) < 0 ||
          (cellIndex as number) > 41
        ) {
          return errorResponse(
            'INVALID_CELL',
            'Choose an empty square on the board.',
            400,
          );
        }
        moveAction = { cell: cellIndex };
      }
      if (
        !Number.isInteger(expectedVersion) ||
        (expectedVersion as number) < 0
      ) {
        return errorResponse(
          'INVALID_VERSION',
          'The game state is invalid. Refresh the board.',
          400,
        );
      }
      // One entry point for every game. It routes to the game's own rules.
      rpcName = 'make_match_action';
      parameters = {
        p_match_id: matchId,
        p_player_id: playerId,
        p_action: moveAction,
        p_expected_version: expectedVersion,
      };
      break;
    }
    case 'ludo-create': {
      // Ludo rooms hold 4 seats. The database checks that the Ludo game is enabled.
      rpcName = 'create_ludo_room';
      parameters = { p_player_id: playerId };
      break;
    }
    case 'ludo-start': {
      const roomId = stringValue(body, 'roomId') ?? '';
      const fillBots = body.fillBots;
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      // Host chooses whether empty seats become bots. The database checks the host and the 2-human minimum.
      if (typeof fillBots !== 'boolean') {
        return errorResponse('INVALID_REQUEST', 'Check the room request.', 400);
      }
      rpcName = 'start_ludo_room';
      parameters = { p_room_id: roomId, p_player_id: playerId, p_fill_bots: fillBots };
      break;
    }
    case 'ludo-takeover': {
      const roomId = stringValue(body, 'roomId') ?? '';
      const color = stringValue(body, 'color') ?? '';
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      if (!ludoColors.includes(color)) {
        return errorResponse('SEAT_NOT_FOUND', 'That seat is not available.', 404);
      }
      rpcName = 'ludo_takeover_seat';
      parameters = { p_room_id: roomId, p_host_id: playerId, p_color: color };
      break;
    }
    case 'ludo-roll':
    case 'ludo-move': {
      // Ludo: the dice are rolled on the server. The client only names the token.
      const matchId = stringValue(body, 'matchId') ?? '';
      const expectedVersion = body.expectedVersion;
      if (!isUuid(matchId)) {
        return errorResponse('INVALID_MATCH', 'That game is not available.', 400);
      }
      if (!Number.isInteger(expectedVersion) || (expectedVersion as number) < 0) {
        return errorResponse(
          'INVALID_VERSION',
          'The game state is invalid. Refresh the board.',
          400,
        );
      }
      let ludoAction: JsonObject;
      if (action === 'ludo-roll') {
        ludoAction = { type: 'roll' };
      } else {
        const tokenIndex = body.tokenIndex;
        if (!Number.isInteger(tokenIndex) || (tokenIndex as number) < 0 || (tokenIndex as number) > 3) {
          return errorResponse('INVALID_TOKEN', 'Choose one of your four tokens.', 400);
        }
        ludoAction = { type: 'move', token: tokenIndex };
      }
      rpcName = 'ludo_match_action';
      parameters = {
        p_match_id: matchId,
        p_player_id: playerId,
        p_action: ludoAction,
        p_expected_version: expectedVersion,
      };
      break;
    }
    case 'ludo-bot-step': {
      // One bot action (roll or move) for the seat that is up. The caller must be a seated human.
      const matchId = stringValue(body, 'matchId') ?? '';
      const expectedVersion = body.expectedVersion;
      if (!isUuid(matchId)) {
        return errorResponse('INVALID_MATCH', 'That game is not available.', 400);
      }
      if (!Number.isInteger(expectedVersion) || (expectedVersion as number) < 0) {
        return errorResponse('INVALID_VERSION', 'The game state is invalid. Refresh the board.', 400);
      }
      rpcName = 'ludo_bot_step';
      parameters = {
        p_match_id: matchId,
        p_player_id: playerId,
        p_expected_version: expectedVersion,
      };
      break;
    }
    case 'rematch-request':
    case 'rematch-accept': {
      const matchId = stringValue(body, 'matchId') ?? '';
      if (!isUuid(matchId)) {
        return errorResponse('INVALID_MATCH', 'That game is not available.', 400);
      }
      rpcName =
        action === 'rematch-request'
          ? 'request_match_rematch'
          : 'accept_match_rematch';
      parameters = { p_match_id: matchId, p_player_id: playerId };
      break;
    }
    case 'switch-request': {
      const roomId = stringValue(body, 'roomId') ?? '';
      const gameId = stringValue(body, 'gameId') ?? '';
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      // Format check only. The database decides whether the game is enabled.
      if (!/^[a-z0-9-]{1,40}$/.test(gameId)) {
        return errorResponse('INVALID_GAME', 'That game is not available.', 400);
      }
      rpcName = 'request_game_switch';
      parameters = { p_room_id: roomId, p_player_id: playerId, p_to_game_id: gameId };
      break;
    }
    case 'switch-respond': {
      const roomId = stringValue(body, 'roomId') ?? '';
      const requestId = stringValue(body, 'requestId') ?? '';
      const accept = body.accept;
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      if (!isUuid(requestId)) {
        return errorResponse('SWITCH_NOT_FOUND', 'That switch request is no longer available.', 404);
      }
      if (typeof accept !== 'boolean') {
        return errorResponse('INVALID_REQUEST', 'Check the room request.', 400);
      }
      rpcName = 'respond_game_switch';
      parameters = {
        p_room_id: roomId,
        p_player_id: playerId,
        p_request_id: requestId,
        p_accept: accept,
      };
      break;
    }
    case 'switch-cancel': {
      const roomId = stringValue(body, 'roomId') ?? '';
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      rpcName = 'cancel_game_switch';
      parameters = { p_room_id: roomId, p_player_id: playerId };
      break;
    }
    case 'leave':
    case 'start':
    case 'heartbeat': {
      const roomId = stringValue(body, 'roomId') ?? '';
      if (!isUuid(roomId)) {
        return errorResponse('INVALID_ROOM', 'That room is not available.', 400);
      }
      rpcName = `${action}_room`;
      parameters = { p_room_id: roomId, p_player_id: playerId };
      break;
    }
  }

  const { data, error } = await admin.rpc(rpcName, parameters);

  if (error) {
    console.error('Trusted room operation failed', {
      action,
      code: error.code,
      message: error.message,
    });
    return errorResponse(
      'ROOM_OPERATION_FAILED',
      'We could not update the room. Please try again.',
      500,
    );
  }

  const result = data as {
    ok?: boolean;
    code?: string;
    match?: unknown;
  } | null;
  if (!result || result.ok !== true) {
    const code = result?.code ?? 'ROOM_OPERATION_FAILED';
    const messages: Record<string, string> = {
      INVALID_CODE: 'Enter a valid 6-character room code.',
      INVALID_GAME: 'That game is not available.',
      PLAYER_NOT_FOUND: 'Log in and try again.',
      ROOM_NOT_FOUND: 'We could not find that room. Check the code and try again.',
      ROOM_EXPIRED: 'This room has expired. Ask your buddy for a new code.',
      ROOM_FULL: 'This room is full.',
      ALREADY_IN_ANOTHER_ROOM: 'Leave your current room before joining another.',
      GAME_IN_PROGRESS: 'This game has already started.',
      ROOM_UNAVAILABLE: 'This room is no longer available.',
      ROOM_NOT_READY: 'The room needs two players before the game can start.',
      GAME_ALREADY_STARTED: 'This game has already started.',
      HOST_ONLY: 'Only the host can start the game.',
      NOT_A_MEMBER: 'You are not a member of this room.',
      MATCH_NOT_FOUND: 'This game is no longer available.',
      NOT_A_PARTICIPANT: 'You are not a player in this game.',
      GAME_OVER: 'This game has already ended.',
      GAME_NOT_ACTIVE: 'This game is not active.',
      STALE_STATE: 'The game changed. The latest board is shown.',
      NOT_YOUR_TURN: 'Wait for your turn.',
      CELL_OCCUPIED: 'That square is already taken.',
      COLUMN_FULL: 'That column is full. Pick another column.',
      INVALID_CELL: 'Choose an empty square on the board.',
      INVALID_CHOICE: 'Choose stone, paper, or scissors.',
      CARD_UNAVAILABLE: 'That card is already face up. Pick another card.',
      LINE_TAKEN: 'That line is already drawn. Pick another line.',
      ALREADY_CHOSEN: 'You have already picked this round. Wait for your buddy.',
      INVALID_VERSION: 'The game state is invalid. Refresh the board.',
      INVALID_MATCH: 'That game is not available.',
      REMATCH_NOT_AVAILABLE:
        'A rematch is not available right now. Ask your buddy to join a new room.',
      REMATCH_NOT_REQUESTED: 'Your buddy has not asked for a rematch yet.',
      REMATCH_OWN_REQUEST: 'Wait for your buddy to accept your rematch request.',
      GAME_ALREADY_SELECTED: 'The room is already playing this game.',
      GAME_NOT_AVAILABLE: 'That game is not available yet.',
      NOT_ENOUGH_PLAYERS: 'Both players must be in the room to switch games.',
      SWITCH_ALREADY_PENDING: 'A game switch is already waiting for an answer.',
      SWITCH_NOT_FOUND: 'That switch request is no longer available.',
      SWITCH_OWN_REQUEST: 'Wait for your buddy to answer your switch request.',
      INVALID_TOKEN: 'Choose one of your four tokens.',
      ILLEGAL_TOKEN: 'That token cannot move with this roll. Pick another token.',
      INVALID_DICE: 'The dice roll is not valid. Roll again.',
      INVALID_ACTION: 'That Ludo action is not available.',
      BUSY: 'The game is updating. Try again in a moment.',
      SEAT_NOT_FOUND: 'That seat is not in this game.',
      SEAT_NOT_HUMAN: 'That seat is already a bot.',
      SEAT_NOT_DISCONNECTED: 'That player is still connected. Seats can only be taken over after 45 seconds offline.',
      CANNOT_TAKE_OWN_SEAT: 'You cannot take over your own seat.',
    };

    return errorResponse(
      code,
      messages[code] ?? 'We could not update the room. Please try again.',
      actionErrorStatus(code),
      {
        ...(result?.match ? { match: result.match } : {}),
        ...(typeof (result as { state_version?: unknown } | null)?.state_version === 'number'
          ? { state_version: (result as { state_version: number }).state_version }
          : {}),
      },
    );
  }

  return response(data);
});
