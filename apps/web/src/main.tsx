import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App';
import Dashboard from './pages/Dashboard';
import Accounts from './pages/Accounts';
import Transactions from './pages/Transactions';
import Assets from './pages/Assets';
import Positions from './pages/Positions';
import Risk from './pages/Risk';
import Journal from './pages/Journal';
import Notes from './pages/Notes';
import Files from './pages/Files';
import Charts from './pages/Charts';
import Plans from './pages/Plans';
import './index.css';
import { I18nProvider } from './i18n';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <BrowserRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
        <Route path="/" element={<App />}>
          <Route index element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="assets" element={<Assets />} />
          <Route path="positions" element={<Positions />} />
          <Route path="risk" element={<Risk />} />
          <Route path="journal" element={<Journal />} />
          <Route path="notes" element={<Notes />} />
          <Route path="files" element={<Files />} />
        <Route path="charts" element={<Charts />} />
        <Route path="plans" element={<Plans />} />
        </Route>
      </Routes>
      </BrowserRouter>
    </I18nProvider>
  </React.StrictMode>,
);
