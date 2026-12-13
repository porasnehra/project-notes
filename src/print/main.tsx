import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PrintApp } from './PrintApp';
import './print.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrintApp />
  </StrictMode>
);
