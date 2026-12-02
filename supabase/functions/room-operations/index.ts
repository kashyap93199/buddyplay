import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const corsHeaders = {
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
};

type JsonObject = Record<string, unknown>;

type RoomAction =
  | 'create'
  | 'join'
  | 'leave'
  | 'start'
  | 'heartbeat';

const actionNames = new Set<RoomAction>([
  'create',
  'join',
  'leave',
  'start',
  'heartbeat',
]);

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
): Response {
  return response({ ok: false, code, message }, status);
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
    case 'GAME_IN_PROGRESS':
    case 'GAME_ALREADY_STARTED':
    case 'ROOM_NOT_READY':
      return 409;
    case 'HOST_ONLY':
    case 'NOT_A_MEMBER':
      return 403;
    default:
      return 400;
  }
}

Deno.serve(async (request: Request) => {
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
      'Your temporary player is not available. Start again.',
      401,
    );
  }

  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) {
    return errorResponse(
      'NOT_AUTHENTICATED',
      'Your temporary player is not available. Start again.',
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
      'Your temporary player is not available. Start again.',
      401,
    );
  }

  if (authData.user.is_anonymous !== true) {
    return errorResponse(
      'TEMPORARY_PLAYER_REQUIRED',
      'Use your BuddyPlay temporary player to join a room.',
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
      if (gameId !== 'tic-tac-toe') {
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

  const result = data as { ok?: boolean; code?: string } | null;
  if (!result || result.ok !== true) {
    const code = result?.code ?? 'ROOM_OPERATION_FAILED';
    const messages: Record<string, string> = {
      INVALID_CODE: 'Enter a valid 6-character room code.',
      INVALID_GAME: 'That game is not available.',
      PLAYER_NOT_FOUND: 'Your temporary player is not available. Start again.',
      ROOM_NOT_FOUND: 'We could not find that room. Check the code and try again.',
      ROOM_EXPIRED: 'This room has expired. Ask your buddy for a new code.',
      ROOM_FULL: 'This room already has two players.',
      GAME_IN_PROGRESS: 'This game has already started.',
      ROOM_UNAVAILABLE: 'This room is no longer available.',
      ROOM_NOT_READY: 'The room needs two players before the game can start.',
      GAME_ALREADY_STARTED: 'This game has already started.',
      HOST_ONLY: 'Only the host can start the game.',
      NOT_A_MEMBER: 'You are not a member of this room.',
    };

    return errorResponse(
      code,
      messages[code] ?? 'We could not update the room. Please try again.',
      actionErrorStatus(code),
    );
  }

  return response(data);
});
