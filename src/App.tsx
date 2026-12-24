import React from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

import { Layout } from './components/layout/Layout';
import { AuthGate } from './components/auth/AuthGate';
import { PinVerificationProvider } from './contexts/PinVerificationContext';
import { useMandalRole } from './hooks/useMandalRole';

import Dashboard from './pages/Dashboard';
import Income from './pages/Income';
import Expenses from './pages/Expenses';
import Programs from './pages/Programs';
import BhajanCollection from './pages/BhajanCollection';
import Members from './pages/Members';
import Reports from './pages/Reports';
import Backup from './pages/Backup';
import Settings from './pages/Settings';
import UpdatePassword from './pages/UpdatePassword';

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, loading } = useMandalRole();

  if (loading) {
    return <div className="p-6 text-sm text-gray-500">प्रवेश तपासत आहे…</div>;
  }

  if (role !== 'admin' && role !== 'sub_admin') {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-amber-800">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <h2 className="text-lg font-bold">प्रवेश प्रतिबंधित</h2>
        </div>
        <p className="text-sm text-gray-700">
          हा विभाग फक्त मंडळ प्रशासक (Admin) आणि सह-प्रशासक (Co-Admin) यांच्यासाठी उपलब्ध आहे.
        </p>
        <Link
          to="/dashboard"
          className="inline-block rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800"
        >
          डॅशबोर्डवर परत जा
        </Link>
      </div>
    );
  }

  return <>{children}</>;
};

const ProgramRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, loading } = useMandalRole();
  if (loading) return <div className="p-6 text-sm text-gray-500">प्रवेश तपासत आहे…</div>;
  if (role !== 'admin' && role !== 'sub_admin' && role !== 'member' && role !== 'user') {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-amber-800">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <h2 className="text-lg font-bold">प्रवेश प्रतिबंधित</h2>
        </div>
        <p className="text-sm text-gray-700">हा विभाग पाहण्यासाठी मंडळाची मंजूर परवानगी आवश्यक आहे.</p>
        <Link to="/dashboard" className="inline-block rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800">डॅशबोर्डवर परत जा</Link>
      </div>
    );
  }
  return <>{children}</>;
};

const ProtectedApp: React.FC = () => (
  <AuthGate>
    <PinVerificationProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/income" element={<AdminRoute><Income /></AdminRoute>} />
          <Route path="/expenses" element={<AdminRoute><Expenses /></AdminRoute>} />
          <Route path="/programs" element={<ProgramRoute><Programs /></ProgramRoute>} />
          <Route path="/bhajans" element={<ProgramRoute><BhajanCollection /></ProgramRoute>} />
          <Route path="/members" element={<AdminRoute><Members /></AdminRoute>} />
          <Route path="/reports" element={<AdminRoute><Reports /></AdminRoute>} />
          <Route path="/backup" element={<AdminRoute><Backup /></AdminRoute>} />
          <Route path="/settings" element={<AdminRoute><Settings /></AdminRoute>} />
          <Route path="*" element={<div className="p-4">पृष्ठ सापडले नाही</div>} />
        </Routes>
      </Layout>
    </PinVerificationProvider>
  </AuthGate>
);

const App: React.FC = () => (
  <Routes>
    <Route path="/update-password" element={<UpdatePassword />} />
    <Route path="/*" element={<ProtectedApp />} />
  </Routes>
);

export default App;
