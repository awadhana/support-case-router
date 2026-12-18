import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './index.css';

// The focus ring is for keyboard users only (index.css reads this attribute).
const html = document.documentElement;
html.dataset.input = 'keyboard';
window.addEventListener('keydown', () => (html.dataset.input = 'keyboard'), true);
window.addEventListener('pointerdown', () => (html.dataset.input = 'pointer'), true);

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
