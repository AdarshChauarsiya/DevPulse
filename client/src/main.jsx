import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App';
import './index.css';
import './store/themeStore';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <Toaster position="bottom-right" toastOptions={{ style: { fontSize: 14, background: 'var(--color-surface)', color: 'var(--color-slate-800)', border: '1px solid var(--color-slate-200)' } }} />
    </BrowserRouter>
  </StrictMode>
);
