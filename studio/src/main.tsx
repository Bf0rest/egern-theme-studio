import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'glisse/styles.css';
import './styles/tailwind.css';
import './styles/shell.css';
import './styles/phone.css';
import App from './App';

document.documentElement.style.backgroundColor = '';

const isStandalone =
  (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true ||
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: minimal-ui)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches;
document.documentElement.classList.toggle('is-standalone', isStandalone);

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root is missing');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
