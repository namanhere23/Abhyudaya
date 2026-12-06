import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import './styles/app.css';
import { AppProviders } from './app/App';
import { createRouter } from './app/router';
import { applyTheme, THEMES, type Theme } from './lib/preferences';

// Apply the saved theme before first paint to avoid a flash.
const saved = localStorage.getItem('kp.theme');
applyTheme(THEMES.includes(saved as Theme) ? (saved as Theme) : 'light');

const router = createRouter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);

// App-shell caching (PRD §16.4). A new version is announced in the shell, never forced mid-task.
const updateSW = registerSW({
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent('kp:update-ready', { detail: () => void updateSW(true) }));
  },
});
