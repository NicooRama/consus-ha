import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { useSpotify } from './spotify/store';

// Procesa la vuelta del login de Spotify (?code=…) antes de que arranque el router.
void useSpotify.getState().init();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
