import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import Home from '@/pages/Home';
import Login from '@/pages/Login';
import Dashboard from '@/pages/Dashboard';
import { useAuth } from '@/contexts/AuthContext';
import { NavigationHistoryProvider } from '@/contexts/NavigationHistoryContext';
import { Loader2 } from 'lucide-react';

// Resilient lazy loader that retries on dynamic import network hiccups
function safeLazy<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T } | { [key: string]: any }>,
  retries = 2
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: any;
    for (let i = 0; i <= retries; i++) {
      try {
        const mod = await factory();
        if ('default' in mod && mod.default) {
          return { default: mod.default as T };
        }
        const candidate = (mod as any).default || Object.values(mod).find((v) => typeof v === 'function');
        if (candidate) {
          return { default: candidate as T };
        }
        return mod as { default: T };
      } catch (err) {
        lastError = err;
        if (i < retries) {
          await new Promise((r) => setTimeout(r, 300 * (i + 1)));
        }
      }
    }
    // If dynamic chunk fetch failed after retries, attempt recovery reload once
    const isDynamicImportError =
      lastError?.message?.includes('Failed to fetch dynamically imported module') ||
      lastError?.message?.includes('error loading dynamically imported module') ||
      lastError?.name === 'ChunkLoadError';
    if (isDynamicImportError && typeof window !== 'undefined') {
      const retryKey = 'tv_module_reload_' + window.location.pathname;
      const count = parseInt(sessionStorage.getItem(retryKey) || '0', 10);
      if (count < 2) {
        sessionStorage.setItem(retryKey, String(count + 1));
        window.location.reload();
      }
    }
    throw lastError;
  });
}

// Resilient lazy loading of secondary modules
const ArenaPage = safeLazy(() => import('@/pages/Arena'));
const CreateCompetitionPage = safeLazy(() => import('@/pages/CreateCompetitionPage'));
const CompetitionDetailPage = safeLazy(() => import('@/pages/CompetitionDetailPage'));
const AddTrade = safeLazy(() => import('@/pages/AddTrade'));
const Journal = safeLazy(() => import('@/pages/Journal'));
const Strategies = safeLazy(() => import('@/pages/Strategies'));
const CreateStrategy = safeLazy(() => import('@/pages/CreateStrategy'));
const StrategyDetail = safeLazy(() => import('@/pages/StrategyDetail'));
const RiskCalculator = safeLazy(() => import('@/pages/RiskCalculator'));
const LearningRules = safeLazy(() => import('@/pages/LearningRules'));
const CommandCenter = safeLazy(() => import('@/pages/CommandCenter'));
const Charts = safeLazy(() => import('@/pages/Charts'));
const InvestmentCenter = safeLazy(() => import('@/pages/InvestmentCenter'));
const InvestmentAssetDetail = safeLazy(() => import('@/pages/InvestmentAssetDetail'));
const Settings = safeLazy(() => import('@/pages/Settings'));
const AllFeaturesHub = safeLazy(() => import('@/pages/AllFeaturesHub'));
const AccountOnboardingPage = safeLazy(() => import('@/pages/AccountOnboardingPage'));

// Named export lazy loaders with safeLazy
const NewsIntelligence = safeLazy(async () => {
  const module = await import('@/pages/NewsIntelligence');
  return { default: module.NewsIntelligence };
});

const AdminDashboard = safeLazy(async () => {
  const module = await import('@/pages/AdminDashboard');
  return { default: module.AdminDashboard };
});

function RouteLoadingFallback() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#020617',
        color: '#f8fafc',
        padding: '24px'
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 12,
            border: '1px solid rgba(59,130,246,.35)',
            background: 'rgba(37,99,235,.15)',
            margin: '0 auto 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <div
            style={{
              width: 20,
              height: 20,
              border: '2px solid #3b82f6',
              borderTopColor: 'transparent',
              borderRadius: '50%',
              animation: 'tv-route-spin .75s linear infinite'
            }}
          />
        </div>

        <div style={{ fontWeight: 700, fontSize: 17 }}>
          TradeVault
        </div>

        <div
          style={{
            marginTop: 5,
            color: '#94a3b8',
            fontSize: 12
          }}
        >
          Loading workspace...
        </div>

        <style>
          {`
            @keyframes tv-route-spin {
              to { transform: rotate(360deg); }
            }
          `}
        </style>
      </div>
    </div>
  );
}

const AuthOnlyRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading, accountsLoaded } = useAuth();

  if (loading || (user && !accountsLoaded)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mb-4" />
        <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">Verifying your trading accounts...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading, accountsLoaded, accountsLoadError, dashboards, retryLoadAccounts } = useAuth();

  if (loading || (user && !accountsLoaded)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mb-4" />
        <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">Loading TradeVault workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (accountsLoadError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-slate-900/90 p-6 text-center space-y-4 shadow-xl">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Unable to Load Trading Accounts</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{accountsLoadError}</p>
          <button
            type="button"
            onClick={() => retryLoadAccounts()}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-sm font-semibold cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  // Mandatory first trading account creation when authenticated user has zero active accounts
  if (dashboards.length === 0) {
    return <Navigate to="/onboarding/account" replace />;
  }

  return <>{children}</>;
};

const RootRoute = () => {
  const { user, loading, accountsLoaded, accountsLoadError, dashboards } = useAuth();
  if (loading || (user && !accountsLoaded)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mb-4" />
        <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">Loading TradeVault...</p>
      </div>
    );
  }
  if (!user) {
    return <Home />;
  }
  if (!accountsLoadError && dashboards.length === 0) {
    return <Navigate to="/onboarding/account" replace />;
  }
  return <Navigate to="/dashboard" replace />;
};

export default function App() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* Root gateway: shows Public Website for visitors, navigates to Dashboard for authenticated traders */}
        <Route path="/" element={<RootRoute />} />

        {/* Standalone Public & Authenticated Welcome Gateway */}
        <Route path="/home" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Login defaultSignUp={true} />} />

        {/* Mandatory First Trading Account Setup (Non-Skippable) */}
        <Route
          path="/onboarding/account"
          element={
            <AuthOnlyRoute>
              <AccountOnboardingPage />
            </AuthOnlyRoute>
          }
        />

        {/* Authenticated Internal Workspace */}
        <Route
          element={
            <ProtectedRoute>
              <NavigationHistoryProvider>
                <Layout />
              </NavigationHistoryProvider>
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/charts" element={<Charts />} />
          <Route path="/investment" element={<InvestmentCenter />} />
          <Route path="/investment/india/stocks/:assetId" element={<InvestmentAssetDetail />} />
          <Route path="/investment/asset/:assetId" element={<InvestmentAssetDetail />} />
          <Route path="/command-center" element={<CommandCenter />} />
          <Route path="/arena" element={<ArenaPage />} />
          <Route path="/competitions/create" element={<CreateCompetitionPage />} />
          <Route path="/competitions/:competitionId/performance/:subView" element={<CompetitionDetailPage />} />
          <Route path="/competitions/:competitionId/:section" element={<CompetitionDetailPage />} />
          <Route path="/competitions/:competitionId" element={<CompetitionDetailPage />} />
          <Route path="/add" element={<AddTrade />} />
          <Route path="/calculator" element={<RiskCalculator />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/analytics" element={<Navigate to="/dashboard" replace />} />
          <Route path="/strategies" element={<Strategies />} />
          <Route path="/strategies/create" element={<CreateStrategy />} />
          <Route path="/strategies/:id" element={<StrategyDetail />} />
          <Route path="/psychology" element={<Navigate to="/dashboard" replace />} />
          <Route path="/academy" element={<Navigate to="/dashboard" replace />} />
          <Route path="/education" element={<Navigate to="/dashboard" replace />} />
          <Route path="/ai-labs" element={<Navigate to="/dashboard" replace />} />
          <Route path="/labs" element={<Navigate to="/dashboard" replace />} />
          <Route path="/learning-rules" element={<LearningRules />} />
          <Route path="/learning" element={<Navigate to="/learning-rules?tab=learning" replace />} />
          <Route path="/rules" element={<Navigate to="/learning-rules?tab=rules" replace />} />
          <Route path="/news" element={<NewsIntelligence />} />
          <Route path="/news-intelligence" element={<Navigate to="/news" replace />} />
          <Route path="/economic-calendar" element={<Navigate to="/news?tab=calendar" replace />} />
          <Route path="/features" element={<AllFeaturesHub />} />
          <Route path="/all-features" element={<Navigate to="/features" replace />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        {/* Secure Admin User Management System */}
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/users" element={<AdminDashboard />} />
        <Route path="/admin/users/:uid" element={<AdminDashboard />} />

        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </Suspense>
  );
}
