import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/index.css';
import './styles/play-district.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('BuddyPlay could not find the application root element.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);