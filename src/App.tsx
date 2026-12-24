import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { AuthGate } from './components/auth/AuthGate';
import { useMandalRole } from './hooks/useMandalRole';
import { MandalLogo } from './components/common/BrandAssets';
import { canAccessV2Tab, type V2TabKey } from './utils/rolePermissions';

const Layout = lazy(() => import('./components/layout/Layout').then((mod) => ({ default: mod.Layout })));
const PinVerificationProvider = lazy(() => import('./contexts/PinVerificationContext').then((mod) => ({ default: mod.PinVerificationProvider })));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Transactions = lazy(() => import('./pages/Transactions'));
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

const FullPageLoadingFallback: React.FC<{ label?: string }> = ({ label = 'लोड होत आहे…' }) => (
  <div role="status" aria-live="polite" className="min-h-screen devotional-hero-bg flex flex-col items-center justify-center gap-3 text-maroon">
    <MandalLogo size="lg" /><p className="text-sm font-medium">{label}</p>
  </div>
);

const RouteLoadingFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-gold-light/70 bg-cream/60 p-8 text-maroon">
    <div className="h-7 w-7 rounded-full border-2 border-gold-light border-t-maroon animate-spin" /><p className="text-sm font-medium">पृष्ठ लोड होत आहे…</p>
  </div>
);

const AccessDeniedCard: React.FC<{ message?: string }> = ({
  message = 'हा विभाग फक्त Admin आणि Co-Admin साठी उपलब्ध आहे. आपण Dashboard, कार्यक्रम व्यवस्थापन, भजन संग्रह, संगीत आणि Settings मधील आपले प्रोफाइल पाहू शकता.',
}) => (
  <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-white p-6 shadow-sm space-y-4">
    <div className="flex items-center gap-2 text-amber-800">
      <ShieldAlert className="h-5 w-5 shrink-0" />
      <h2 className="text-lg font-bold">प्रवेश प्रतिबंधित</h2>
    </div>
    <p className="text-sm text-gray-700 leading-relaxed">{message}</p>
    <Link to="/dashboard" className="inline-block rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white">
      Dashboard वर परत जा
    </Link>
  </div>
);

const RoleGuardRoute: React.FC<{ tab: V2TabKey; children: React.ReactNode }> = ({ tab, children }) => {
  const { role, loading } = useMandalRole();
  if (loading) return <div className="p-6 text-sm text-gray-500">प्रवेश तपासत आहे…</div>;
  if (!canAccessV2Tab(tab, role)) {
    return <AccessDeniedCard />;
  }
  return <>{children}</>;
};

const AdminOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, loading } = useMandalRole();
  if (loading) return <div className="p-6 text-sm text-gray-500">प्रवेश तपासत आहे…</div>;
  if (role !== 'admin') {
    return <AccessDeniedCard message="हा विभाग फक्त मुख्य Admin साठी उपलब्ध आहे." />;
  }
  return <>{children}</>;
};

const ProtectedApp: React.FC = () => (
  <AuthGate>
    <Suspense fallback={<FullPageLoadingFallback label="Dashboard तयार होत आहे…" />}>
      <PinVerificationProvider>
        <Layout>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route
                path="/transactions"
                element={
                  <RoleGuardRoute tab="transactions">
                    <Transactions />
                  </RoleGuardRoute>
                }
              />
              {/* Keep legacy routes working by redirecting to merged Accounting tab */}
              <Route
                path="/income"
                element={
                  <RoleGuardRoute tab="transactions">
                    <Income />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/expenses"
                element={
                  <RoleGuardRoute tab="transactions">
                    <Expenses />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <RoleGuardRoute tab="reports">
                    <Reports />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/programs"
                element={
                  <RoleGuardRoute tab="programs">
                    <Programs />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/bhajans"
                element={
                  <RoleGuardRoute tab="bhajans">
                    <BhajanCollection />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/music"
                element={
                  <RoleGuardRoute tab="music">
                    <Music />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/members"
                element={
                  <RoleGuardRoute tab="members">
                    <Members />
                  </RoleGuardRoute>
                }
              />
              <Route
                path="/backup"
                element={
                  <AdminOnlyRoute>
                    <Backup />
                  </AdminOnlyRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <RoleGuardRoute tab="settings">
                    <Settings />
                  </RoleGuardRoute>
                }
              />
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
