import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { LoadingState } from '../components/LoadingState';
import { MultiplayerTicTacToePage } from '../pages/MultiplayerTicTacToePage';
import { usePlayer } from '../features/player/usePlayer';
import { GameSelectionPage } from '../pages/GameSelectionPage';
import { PlayerSetupPage } from '../pages/PlayerSetupPage';
import { PlayPlaceholderPage } from '../pages/PlayPlaceholderPage';
import { RoomEntryPage } from '../pages/RoomEntryPage';
import { RoomLobbyPage } from '../pages/RoomLobbyPage';
import { SinglePlayerTicTacToePage } from '../pages/SinglePlayerTicTacToePage';
import { TicTacToeDetailPage } from '../pages/TicTacToeDetailPage';

function RoomInviteRedirect() {
  const { code } = useParams<{ code: string }>();
  const normalizedCode = code?.trim().toUpperCase() ?? '';
  return (
    <Navigate
      to={`/rooms?code=${encodeURIComponent(normalizedCode)}`}
      replace
    />
  );
}

function RequirePlayer() {
  const { player, isLoading } = usePlayer();
  const location = useLocation();

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return (
      <Navigate
        to="/setup"
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  return <Outlet />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/setup" replace />} />
      <Route path="/setup" element={<PlayerSetupPage />} />
      <Route element={<RequirePlayer />}>
        <Route path="/play" element={<GameSelectionPage />} />
        <Route path="/play/tic-tac-toe" element={<TicTacToeDetailPage />} />
        <Route
          path="/play/tic-tac-toe/solo"
          element={<SinglePlayerTicTacToePage />}
        />
        <Route path="/play/placeholder" element={<PlayPlaceholderPage />} />
      </Route>
      <Route path="/rooms" element={<RoomEntryPage />} />
      <Route path="/rooms/join/:code" element={<RoomInviteRedirect />} />
      <Route path="/rooms/:roomId" element={<RoomLobbyPage />} />
      <Route
        path="/rooms/:roomId/game"
        element={<MultiplayerTicTacToePage />}
      />
      <Route path="*" element={<Navigate to="/setup" replace />} />
    </Routes>
  );
}
