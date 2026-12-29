import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import PageBoundary from './components/PageBoundary.jsx';
import { STATION_APP } from './build.js';
import { restoreFullscreen } from './desktop.js';
import './styles.css';
import './experience.css';
import './auth.css';
import './entry.css';
import './forestGlass.css';

// Only the installed station application shows it, so the website does not load it (or its styles) on the sign-in page.
const UpdateNotice = STATION_APP ? lazy(() => import('./components/station/UpdateNotice.jsx')) : null;

restoreFullscreen();

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <PageBoundary whole><App /></PageBoundary>
    {UpdateNotice && <Suspense fallback={null}><UpdateNotice /></Suspense>}
  </BrowserRouter>
);
