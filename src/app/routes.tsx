import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { PlayerSetupPage } from '../pages/PlayerSetupPage';
import { PlayPlaceholderPage } from '../pages/PlayPlaceholderPage';
import { RoomEntryPage } from '../pages/RoomEntryPage';
import { RoomLobbyPage } from '../pages/RoomLobbyPage';

function RoomInviteRedirect() {
  const { code } = useParams<{ code: string }>();
  const normalizedCode = code?.trim().toUpperCase() ?? '';
  return <Navigate to={`/rooms?code=${encodeURIComponent(normalizedCode)}`} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/setup" replace />} />
      <Route path="/setup" element={<PlayerSetupPage />} />
      <Route path="/play" element={<PlayPlaceholderPage />} />
      <Route path="/rooms" element={<RoomEntryPage />} />
      <Route path="/rooms/join/:code" element={<RoomInviteRedirect />} />
      <Route path="/rooms/:roomId" element={<RoomLobbyPage />} />
      <Route path="*" element={<Navigate to="/setup" replace />} />
    </Routes>
  );
}
