import { lazy, Suspense, type ReactNode } from 'react';
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { GameLoading } from '../components/GameLoading';
import { RouteErrorBoundary } from '../components/RouteErrorBoundary';
import { usePlayer } from '../features/player/usePlayer';
import { NotFoundPage } from '../pages/NotFoundPage';
import { FriendsPage } from '../pages/FriendsPage';
import { DirectChatPage } from '../pages/DirectChatPage';
import { LoginPage } from '../pages/LoginPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { SignupPage } from '../pages/SignupPage';

const GameSelectionPage = lazy(() =>
  import('../pages/GameSelectionPage').then((module) => ({
    default: module.GameSelectionPage,
  })),
);
const MultiplayerMatchPage = lazy(() =>
  import('../pages/MultiplayerMatchPage').then((module) => ({
    default: module.MultiplayerMatchPage,
  })),
);
const LudoHomePage = lazy(() =>
  import('../pages/LudoHomePage').then((module) => ({
    default: module.LudoHomePage,
  })),
);
const LudoSoloPage = lazy(() =>
  import('../pages/LudoSoloPage').then((module) => ({
    default: module.LudoSoloPage,
  })),
);
const LudoRoomPage = lazy(() =>
  import('../pages/LudoRoomPage').then((module) => ({
    default: module.LudoRoomPage,
  })),
);
const SinglePlayerConnectFourPage = lazy(() =>
  import('../pages/SinglePlayerConnectFourPage').then((module) => ({
    default: module.SinglePlayerConnectFourPage,
  })),
);
const ConnectFourDetailPage = lazy(() =>
  import('../pages/ConnectFourDetailPage').then((module) => ({
    default: module.ConnectFourDetailPage,
  })),
);
const SinglePlayerMemoryPage = lazy(() =>
  import('../pages/SinglePlayerMemoryPage').then((module) => ({
    default: module.SinglePlayerMemoryPage,
  })),
);
const SinglePlayerDotsPage = lazy(() =>
  import('../pages/SinglePlayerDotsPage').then((module) => ({
    default: module.SinglePlayerDotsPage,
  })),
);
const SinglePlayerSpsPage = lazy(() =>
  import('../pages/SinglePlayerSpsPage').then((module) => ({
    default: module.SinglePlayerSpsPage,
  })),
);
const NewGameDetailPage = lazy(() =>
  import('../pages/NewGameDetailPage').then((module) => ({
    default: module.NewGameDetailPage,
  })),
);
const RoomEntryPage = lazy(() =>
  import('../pages/RoomEntryPage').then((module) => ({
    default: module.RoomEntryPage,
  })),
);
const RoomLobbyPage = lazy(() =>
  import('../pages/RoomLobbyPage').then((module) => ({
    default: module.RoomLobbyPage,
  })),
);
const SinglePlayerTicTacToePage = lazy(() =>
  import('../pages/SinglePlayerTicTacToePage').then((module) => ({
    default: module.SinglePlayerTicTacToePage,
  })),
);
const TicTacToeDetailPage = lazy(() =>
  import('../pages/TicTacToeDetailPage').then((module) => ({
    default: module.TicTacToeDetailPage,
  })),
);

function RouteLoading() {
  return (
    <main className="pd-game bp-page flex min-h-dvh items-center justify-center px-6">
      <GameLoading label="Loading…" />
    </main>
  );
}

function LazyPage({ children }: { children: ReactNode }) {
  const location = useLocation();
  // Keyed by path so navigating away from a failed screen resets its error state.
  return (
    <RouteErrorBoundary key={location.pathname}>
      <Suspense fallback={<RouteLoading />}>{children}</Suspense>
    </RouteErrorBoundary>
  );
}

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
      <main className="pd-home bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return (
      <Navigate
        to="/login"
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
      <Route path="/" element={<Navigate to="/play" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/reset" element={<ResetPasswordPage />} />
      {/* Old setup links go to signup. */}
      <Route path="/setup" element={<Navigate to="/signup" replace />} />
      <Route element={<RequirePlayer />}>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/friends/:friendId/chat" element={<DirectChatPage />} />
        <Route
          path="/play"
          element={
            <LazyPage>
              <GameSelectionPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/tic-tac-toe"
          element={
            <LazyPage>
              <TicTacToeDetailPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/tic-tac-toe/solo"
          element={
            <LazyPage>
              <SinglePlayerTicTacToePage />
            </LazyPage>
          }
        />
        <Route
          path="/play/connect-four"
          element={
            <LazyPage>
              <ConnectFourDetailPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/connect-four/solo"
          element={
            <LazyPage>
              <SinglePlayerConnectFourPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/memory-match"
          element={
            <LazyPage>
              <NewGameDetailPage gameId="memory-match" />
            </LazyPage>
          }
        />
        <Route
          path="/play/memory-match/solo"
          element={
            <LazyPage>
              <SinglePlayerMemoryPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/dots-and-boxes"
          element={
            <LazyPage>
              <NewGameDetailPage gameId="dots-and-boxes" />
            </LazyPage>
          }
        />
        <Route
          path="/play/dots-and-boxes/solo"
          element={
            <LazyPage>
              <SinglePlayerDotsPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/stone-paper-scissors"
          element={
            <LazyPage>
              <NewGameDetailPage gameId="stone-paper-scissors" />
            </LazyPage>
          }
        />
        <Route
          path="/play/stone-paper-scissors/solo"
          element={
            <LazyPage>
              <SinglePlayerSpsPage />
            </LazyPage>
          }
        />
        <Route
          path="/play/ludo"
          element={
            <LazyPage>
              <LudoHomePage />
            </LazyPage>
          }
        />
        <Route
          path="/play/ludo/solo"
          element={
            <LazyPage>
              <LudoSoloPage />
            </LazyPage>
          }
        />
        <Route
          path="/ludo/rooms/:roomId"
          element={
            <LazyPage>
              <LudoRoomPage />
            </LazyPage>
          }
        />
        <Route
          path="/rooms"
          element={
            <LazyPage>
              <RoomEntryPage />
            </LazyPage>
          }
        />
        <Route
          path="/rooms/:roomId"
          element={
            <LazyPage>
              <RoomLobbyPage />
            </LazyPage>
          }
        />
        <Route
          path="/rooms/:roomId/game"
          element={
            <LazyPage>
              <MultiplayerMatchPage />
            </LazyPage>
          }
        />
      </Route>
      <Route path="/rooms/join/:code" element={<RoomInviteRedirect />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
