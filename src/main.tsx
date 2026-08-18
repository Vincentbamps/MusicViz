import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// The action popup uses Chrome's maximum supported 800×600 canvas. A toolbar
// control can open the exact same bundle as a full browser tab; this class
// releases the popup-only fixed width before React paints.
const pageMode = new URLSearchParams(window.location.search).get('mode');
if (pageMode === 'full' || pageMode === 'settings') {
  document.documentElement.classList.add('musicviz-full');
  document.title = pageMode === 'settings' ? 'MusicViz — Settings' : 'MusicViz — Full Dashboard';
} else {
  document.documentElement.classList.add('musicviz-popup');
}

const root = document.getElementById('root');
if (!root) throw new Error('MusicViz root element was not found.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
