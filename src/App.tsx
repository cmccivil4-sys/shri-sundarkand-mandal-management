// src/App.tsx
import React, { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import Dashboard from './pages/Dashboard';
import Income from './pages/Income';
import Expenses from './pages/Expenses';
import Programs from './pages/Programs';
import Members from './pages/Members';
import Reports from './pages/Reports';
import Backup from './pages/Backup';
import Settings from './pages/Settings';
import DeleteAllData from './pages/DeleteAllData';
import { maybeArchivePastMonths } from './services/archiveService';

const App: React.FC = () => {
  // Trigger archive generation once on app startup (non‑blocking)
  useEffect(() => {
    maybeArchivePastMonths().catch((e) => {
      console.warn('Archive initialization error:', e);
    });
  }, []);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/income" element={<Income />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/members" element={<Members />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="/settings" element={<Settings />} />
        {/* Delete All Data route */}
        <Route path="/delete-all" element={<DeleteAllData />} />
        {/* Fallback */}
        <Route path="*" element={<div className='p-4'>पृष्ठ सापडले नाही</div>} />
      </Routes>
    </Layout>
  );
};

export default App;
