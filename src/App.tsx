import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

import { AuthGate } from './components/auth/AuthGate';
import { useMandalRole } from './hooks/useMandalRole';

const Layout = lazy(() =>
  import('./components/layout/Layout').then((mod) => ({ default: mod.Layout }))
);
const PinVerificationProvider = lazy(() =>
  import('./contexts/PinVerificationContext').then((mod) => ({
    default: mod.PinVerificationProvider,
  }))
);

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Income = lazy(() => import('./pages/Income'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Programs = lazy(() => import('./pages/Programs'));
const Members = lazy(() => import('./pages/Members'));
const Reports = lazy(() => import('./pages/Reports'));
const Backup = lazy(() => import('./pages/Backup'));
const Settings = lazy(() => import('./pages/Settings'));
const UpdatePassword = lazy(() => import('./pages/UpdatePassword'));

const FullPageLoadingFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="min-h-screen devotional-hero-bg flex items-center justify-center text-maroon">
    <p className="text-sm font-medium">मंडळाचे ॲप लोड होत आहे…</p>
  </div>
);

const RouteLoadingFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="flex min-h-[240px] items-center justify-center rounded-xl border border-gold-light/70 bg-cream/60 p-8 text-maroon">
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
        <Link to="/dashboard" className="inline-block rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-amber-800">
          डॅशबोर्डवर परत जा
        </Link>
      </div>
    );
  }

  return <>{children}</>;
};

const ProtectedApp: React.FC = () => (
  <AuthGate>
    <Suspense fallback={<FullPageLoadingFallback />}>
      <PinVerificationProvider>
        <Layout>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/income" element={<AdminRoute><Income /></AdminRoute>} />
              <Route path="/expenses" element={<AdminRoute><Expenses /></AdminRoute>} />
              <Route path="/programs" element={<AdminRoute><Programs /></AdminRoute>} />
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
  </AuthGate>
);

const App: React.FC = () => (
  <Routes>
    <Route path="/update-password" element={<Suspense fallback={<FullPageLoadingFallback />}><UpdatePassword /></Suspense>} />
    <Route path="/*" element={<ProtectedApp />} />
  </Routes>
);

export default App;
