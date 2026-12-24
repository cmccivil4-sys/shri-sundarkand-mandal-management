import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

import { AuthGate } from './components/auth/AuthGate';
import { useMandalRole } from './hooks/useMandalRole';
import { LanguageProvider } from './contexts/LanguageContext';

const Layout = lazy(() => import('./components/layout/Layout').then((mod) => ({ default: mod.Layout })));
const PinVerificationProvider = lazy(() => import('./contexts/PinVerificationContext').then((mod) => ({ default: mod.PinVerificationProvider })));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Income = lazy(() => import('./pages/Income'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Programs = lazy(() => import('./pages/Programs'));
const BhajanCollection = lazy(() => import('./pages/BhajanCollection'));
const Music = lazy(() => import('./pages/Music'));
const Members = lazy(() => import('./pages/Members'));
const Reports = lazy(() => import('./pages/Reports'));
const Backup = lazy(() => import('./pages/Backup'));
const Settings = lazy(() => import('./pages/Settings'));
const UpdatePassword = lazy(() => import('./pages/UpdatePassword'));

const LoadingFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="min-h-[240px] flex items-center justify-center p-8 text-maroon">
    <p className="text-sm font-medium">पृष्ठ लोड होत आहे…</p>
  </div>
);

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
    <LanguageProvider>
    <Suspense fallback={<LoadingFallback />}>
      <PinVerificationProvider>
        <Layout>
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/income" element={<AdminRoute><Income /></AdminRoute>} />
              <Route path="/expenses" element={<AdminRoute><Expenses /></AdminRoute>} />
              <Route path="/programs" element={<ProgramRoute><Programs /></ProgramRoute>} />
              <Route path="/bhajans" element={<ProgramRoute><BhajanCollection /></ProgramRoute>} />
              <Route path="/music" element={<ProgramRoute><Music /></ProgramRoute>} />
              <Route path="/members" element={<AdminRoute><Members /></AdminRoute>} />
              <Route path="/reports" element={<AdminRoute><Reports /></AdminRoute>} />
              <Route path="/backup" element={<AdminRoute><Backup /></AdminRoute>} />
              <Route path="/settings" element={<AdminRoute><Settings /></AdminRoute>} />
              <Route path="*" element={<div className="p-4">पृष्ठ सापडले नाही</div>} />
            </Routes>
          </Suspense>
        </Layout>
      </PinVerificationProvider>
    </Suspense>
    </LanguageProvider>
  </AuthGate>
);

const App: React.FC = () => (
  <Suspense fallback={<LoadingFallback />}>
    <Routes>
      <Route path="/update-password" element={<UpdatePassword />} />
      <Route path="/*" element={<ProtectedApp />} />
    </Routes>
  </Suspense>
);

export default App;
