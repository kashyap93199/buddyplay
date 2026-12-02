import { Navigate, Route, Routes } from 'react-router-dom';
import { PlayerSetupPage } from '../pages/PlayerSetupPage';
import { PlayPlaceholderPage } from '../pages/PlayPlaceholderPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/setup" replace />} />
      <Route path="/setup" element={<PlayerSetupPage />} />
      <Route path="/play" element={<PlayPlaceholderPage />} />
      <Route path="*" element={<Navigate to="/setup" replace />} />
    </Routes>
  );
}