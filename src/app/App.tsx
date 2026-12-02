import { BrowserRouter } from 'react-router-dom';
import { PlayerProvider } from '../features/player/PlayerProvider';
import { AppRoutes } from './routes';

export function App() {
  return (
    <BrowserRouter>
      <PlayerProvider>
        <AppRoutes />
      </PlayerProvider>
    </BrowserRouter>
  );
}