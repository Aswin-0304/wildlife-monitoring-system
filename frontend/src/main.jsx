import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import UpdateNotice from './components/station/UpdateNotice.jsx';
import { STATION_APP } from './build.js';
import { restoreFullscreen } from './desktop.js';
import './styles.css';
import './experience.css';
import './auth.css';
import './entry.css';
import './forestGlass.css';
import './forestLight.css';

restoreFullscreen();

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
    {STATION_APP && <UpdateNotice />}
  </BrowserRouter>
);
