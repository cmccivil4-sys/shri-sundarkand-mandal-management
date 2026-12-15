import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { AuthGate } from './components/auth/AuthGate';
import Dashboard from './pages/Dashboard';
import Income from './pages/Income';
import Expenses from './pages/Expenses';
import Programs from './pages/Programs';
import Members from './pages/Members';
import Reports from './pages/Reports';
import Backup from './pages/Backup';
import Settings from './pages/Settings';
import UpdatePassword from './pages/UpdatePassword';

const ProtectedApp: React.FC = () => (
  <AuthGate><Layout><Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/income" element={<Income />} />
    <Route path="/expenses" element={<Expenses />} />
    <Route path="/programs" element={<Programs />} />
    <Route path="/members" element={<Members />} />
    <Route path="/reports" element={<Reports />} />
    <Route path="/backup" element={<Backup />} />
    <Route path="/settings" element={<Settings />} />
    <Route path="*" element={<div className="p-4">पृष्ठ सापडले नाही</div>} />
  </Routes></Layout></AuthGate>
);

const App: React.FC = () => <Routes>
  <Route path="/update-password" element={<UpdatePassword />} />
  <Route path="/*" element={<ProtectedApp />} />
</Routes>;
export default App;
