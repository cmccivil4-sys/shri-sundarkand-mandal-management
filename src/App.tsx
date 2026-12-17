import React, { useEffect, useState } from 'react';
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
import { getActiveMandalContext } from './services/supabaseLedgerService';

const AdminOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    getActiveMandalContext()
      .then(ctx => { if (active) setAllowed(ctx.role === 'admin'); })
      .catch(() => { if (active) setAllowed(false); });
    return () => { active = false; };
  }, []);
  if (allowed === null) return <div className="p-6 text-gray-500">प्रवेश तपासत आहे…</div>;
  return allowed ? <>{children}</> : <Navigate to="/dashboard" replace />;
};

const ProtectedApp: React.FC = () => (
  <AuthGate><Layout><Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/income" element={<AdminOnly><Income /></AdminOnly>} />
    <Route path="/expenses" element={<AdminOnly><Expenses /></AdminOnly>} />
    <Route path="/programs" element={<AdminOnly><Programs /></AdminOnly>} />
    <Route path="/members" element={<AdminOnly><Members /></AdminOnly>} />
    <Route path="/reports" element={<AdminOnly><Reports /></AdminOnly>} />
    <Route path="/backup" element={<AdminOnly><Backup /></AdminOnly>} />
    <Route path="/settings" element={<AdminOnly><Settings /></AdminOnly>} />
    <Route path="*" element={<div className="p-4">पृष्ठ सापडले नाही</div>} />
  </Routes></Layout></AuthGate>
);

const App: React.FC = () => <Routes>
  <Route path="/update-password" element={<UpdatePassword />} />
  <Route path="/*" element={<ProtectedApp />} />
</Routes>;
export default App;
