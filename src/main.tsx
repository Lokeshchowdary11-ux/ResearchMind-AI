import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { installRateLimitFetchGuard } from './lib/rateLimitClient.ts';
import './index.css';

try {
  installRateLimitFetchGuard();
} catch (err) {
  console.warn('Skipped rate-limit fetch guard:', err);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
