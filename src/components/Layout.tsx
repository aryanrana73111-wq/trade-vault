import React, { useState, useRef, useEffect, useCallback } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { 
  Home as HomeIcon,
  LayoutDashboard, 
  CandlestickChart, 
  Cpu, 
  Trophy, 
  Newspaper, 
  PlusCircle, 
  CirclePlus,
  Calculator, 
  BookOpen, 
  Target, 
  BookOpenCheck,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Zap,
  Users,
  Activity,
  Menu,
  X,
  LayoutGrid,
  Brain,
  Swords,
  HeartPulse,
  UserRound,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  Laptop
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/components/ThemeProvider';
import { dedupById } from '@/lib/utils';
import { PWAInstallButton } from './PWAInstallButton';
import { UserAvatar } from '@/components/UserAvatar';
import { OnboardingModal } from '@/components/OnboardingModal';
import { UnsavedChangesModal } from '@/components/navigation/UnsavedChangesModal';
import { MobileSlideOutDrawer } from '@/components/navigation/MobileSlideOutDrawer';
import { useSmartNavigation, ROUTE_TITLE_MAP } from '@/contexts/NavigationHistoryContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';

// Desktop Sidebar Navigation Items
const navItems = [
  { icon: LayoutGrid, label: 'All Features', path: '/features' },
  { icon: LayoutDashboard, label: 'Dashboard', path: '/dashboard' },
  { icon: CandlestickChart, label: 'Charts', path: '/charts' },
  { icon: Cpu, label: 'Command Center', path: '/command-center' },
  { icon: Swords, label: 'Competition Arena', path: '/arena' },
  { icon: Newspaper, label: 'News Intelligence', path: '/news' },
  { icon: CirclePlus, label: 'Add Trade', path: '/add' },
  { icon: Calculator, label: 'Calculator', path: '/calculator' },
  { icon: BookOpen, label: 'Journal', path: '/journal' },
  { icon: Brain, label: 'Strategies', path: '/strategies' },
  { icon: BookOpenCheck, label: 'Learning & Rules', path: '/learning-rules' },
];



export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, activeDashboard, dashboards, setActiveDashboard, isAdmin } = useAuth();
  const { theme, setTheme } = useTheme();
  const isOwnerAdmin = isAdmin || user?.email?.toLowerCase() === 'aryanrana73111@gmail.com';
  const [showDashboardMenu, setShowDashboardMenu] = useState(false);
  
  // Tablet/Desktop collapsible sidebar state (default to compact on tablet screens)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('tradevault_sidebar_collapsed');
      if (saved !== null) return saved === 'true';
      return typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;
    } catch {
      return false;
    }
  });

  // Mobile/Tablet navigation slide-out drawer
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const { smartBack } = useSmartNavigation();

  // Stable mobile navigation handlers
  const closeMobileSidebar = useCallback(() => setIsMobileDrawerOpen(false), []);
  const toggleMobileSidebar = useCallback(() => setIsMobileDrawerOpen(prev => !prev), []);

  // Prevent background scrolling while mobile/tablet drawer is open
  useEffect(() => {
    if (isMobileDrawerOpen) {
      document.body.style.overflow = 'hidden';
      document.body.classList.add('lock');
    } else {
      document.body.style.overflow = '';
      document.body.classList.remove('lock');
    }
    return () => {
      document.body.style.overflow = '';
      document.body.classList.remove('lock');
    };
  }, [isMobileDrawerOpen]);

  // TradeVault Mobile Shell: Edge-swipe open (<28px from left edge) / Swipe-left close (dx < -50px)
  useEffect(() => {
    let touchStartX: number | null = null;
    let touchStartY: number | null = null;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (touchStartX === null || touchStartY === null) return;
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      const dx = touchEndX - touchStartX;
      const dy = touchEndY - touchStartY;

      // Ensure horizontal intent dominates vertical scrolling (prevent accidental interception)
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        // Edge-swipe right from left edge (< 28px) -> open drawer
        if (touchStartX < 28 && dx > 50) {
          setIsMobileDrawerOpen(true);
        }
        // Swipe left when drawer is open -> close drawer
        else if (isMobileDrawerOpen && dx < -50) {
          setIsMobileDrawerOpen(false);
        }
      }

      touchStartX = null;
      touchStartY = null;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isMobileDrawerOpen]);

  const toggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('tradevault_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileDrawerOpen(false);
  }, [location.pathname]);




  const handleDashboardSwitch = (d: any) => {
    setActiveDashboard(d);
    setShowDashboardMenu(false);
  };

  return (
    <div className="flex h-screen h-[100dvh] min-h-[100dvh] bg-[#ffffff] dark:bg-[#212121] font-sans text-[#171717] dark:text-[#f5f5f5] overflow-hidden relative">
      {/* Subtle ambient light refractions */}
      <div className="fixed -top-10 -left-10 w-[500px] h-[500px] rounded-full bg-[var(--accent-soft)] opacity-45 blur-[140px] pointer-events-none z-0" />
      <div className="fixed bottom-0 -left-10 w-[450px] h-[450px] rounded-full bg-[var(--accent-soft)] opacity-35 blur-[140px] pointer-events-none z-0" />

      {/* Desktop Sidebar (ChatGPT Surface Styling: #f7f7f8 in light, #171717 in dark) */}
      <aside className={`hidden lg:flex ${isSidebarCollapsed ? 'w-20' : 'w-64'} flex-shrink-0 border-r border-[#e5e7eb] dark:border-[#333333] bg-[#f7f7f8] dark:bg-[#171717] flex-col z-20 transition-all duration-200`}>
        <div 
          className={`h-16 flex items-center ${isSidebarCollapsed ? 'justify-center px-2' : 'justify-between px-5'} border-b border-[#e5e7eb] dark:border-[#333333] bg-transparent`}
        >
          {!isSidebarCollapsed ? (
            <>
              <Link to="/home" className="flex items-center gap-2.5 text-[var(--accent)] font-bold text-lg tracking-tight overflow-hidden hover:opacity-90 transition-opacity">
                <div className="w-8 h-8 bg-[var(--accent)] rounded-xl flex items-center justify-center shrink-0 shadow-sm shadow-[var(--accent-soft)]">
                  <svg className="w-5 h-5 text-[var(--accent-foreground)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </div>
                <span className="tracking-tight font-bold text-[var(--accent)]">TradeVault</span>
              </Link>
              <button
                type="button"
                onClick={toggleSidebar}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/40 dark:hover:bg-white/[0.08] transition-all cursor-pointer group"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <ChevronLeft className="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={toggleSidebar}
              className="p-2 rounded-xl text-slate-400 hover:text-[var(--accent)] hover:bg-slate-200/40 dark:hover:bg-white/[0.08] transition-all cursor-pointer group"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}
        </div>

        {/* Active Journal dropdown */}
        <div 
          className={`py-3 relative ${isSidebarCollapsed ? 'px-2' : 'px-4'} bg-transparent`}
        >
          <button 
            onClick={() => setShowDashboardMenu(!showDashboardMenu)}
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center p-2' : 'justify-between px-3 py-2'} bg-white/20 dark:bg-white/[0.06] backdrop-blur-md border border-slate-200/40 dark:border-white/[0.08] rounded-xl hover:border-[var(--accent-border)] hover:bg-white/30 dark:hover:bg-white/[0.12] transition-all group shadow-2xs`}
            title={activeDashboard?.name || 'Active Journal'}
          >
            {isSidebarCollapsed ? (
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                {(activeDashboard?.name || 'J').slice(0, 2)}
              </span>
            ) : (
              <>
                <div className="flex flex-col items-start text-left truncate">
                  <span className="text-[10px] text-slate-400 font-semibold tracking-wider uppercase">Active Journal</span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[140px]">{activeDashboard?.name || 'Select Dashboard'}</span>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-[var(--accent)] transition-transform" />
              </>
            )}
          </button>
          
          {showDashboardMenu && (
            <div className={`absolute top-full ${isSidebarCollapsed ? 'left-2 w-52' : 'left-4 right-4'} mt-1.5 glass-dropdown rounded-2xl shadow-xl py-1 z-50 overflow-hidden border border-slate-200/80 dark:border-white/[0.1]`}>
              <div className="max-h-48 overflow-y-auto py-1">
                {dedupById(dashboards).map(d => (
                  <button 
                    key={d.id}
                    onClick={() => handleDashboardSwitch(d)}
                    className={`w-full text-left px-4 py-2 text-sm transition-colors ${d.id === activeDashboard?.id ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-white/[0.06]'}`}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-200/60 dark:border-white/[0.08] mt-1 space-y-0.5">
                <button 
                  onClick={() => { setShowDashboardMenu(false); navigate('/settings?tab=accounts'); }}
                  className="w-full flex items-center justify-between px-4 py-2 text-sm text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-500" />
                    <span>MT5 Accounts</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                    Auto-Sync
                  </span>
                </button>
                <button 
                  onClick={() => { setShowDashboardMenu(false); navigate('/settings?tab=dashboards'); }}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-[var(--accent)] font-medium hover:bg-[var(--accent-soft)] transition-colors"
                >
                  <Plus className="w-4 h-4" /> Manage Dashboards
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation list */}
        <nav 
          className={`flex-1 ${isSidebarCollapsed ? 'px-2' : 'px-3'} pb-4 space-y-1 overflow-y-auto bg-transparent`}
        >
          {navItems.map((item) => {
            const isItemActive = (item.path === '/' || item.path === '/dashboard')
              ? (location.pathname === '/' || location.pathname === '/dashboard')
              : (
                  location.pathname === item.path ||
                  location.pathname.startsWith(item.path + '/') ||
                  (item.path === '/arena' && location.pathname.startsWith('/competitions'))
                );

            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={isSidebarCollapsed ? item.label : undefined}
                className={() =>
                  `flex items-center ${isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl text-sm font-medium transition-all duration-150 ${
                    isItemActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)] shadow-2xs backdrop-blur-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-white/20 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`
                }
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
                {!isSidebarCollapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div 
          className={`p-3 border-t border-slate-200/30 dark:border-white/[0.08] space-y-1.5 bg-transparent`}
        >
          {isSidebarCollapsed ? (
            <button
              onClick={() => navigate('/settings?tab=profile')}
              className="w-full flex justify-center p-1.5 rounded-xl hover:bg-slate-200/40 dark:hover:bg-white/[0.06] transition-colors"
              title={profile?.fullName || 'Profile Settings'}
            >
              <UserAvatar avatarUrl={profile?.avatarUrl} size="sm" />
            </button>
          ) : (
            <button
              onClick={() => navigate('/settings?tab=profile')}
              className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-200/40 dark:hover:bg-white/[0.06] cursor-pointer transition-colors text-left group"
              title="Profile & Settings"
            >
              <UserAvatar avatarUrl={profile?.avatarUrl} size="sm" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-[var(--accent)] transition-colors">
                  {profile?.fullName || user?.displayName || user?.email?.split('@')[0] || 'Trader'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {profile?.tradingStyle || 'Trading Profile'}
                </p>
              </div>
            </button>
          )}

          <NavLink
            to="/settings"
            title={isSidebarCollapsed ? 'Settings' : undefined}
            className={({ isActive }) =>
              `flex items-center ${isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl text-sm font-medium transition-all duration-150 ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)] shadow-2xs backdrop-blur-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
              }`
            }
          >
            <Settings className="w-5 h-5" />
            {!isSidebarCollapsed && <span>Settings</span>}
          </NavLink>

          {/* Theme Mode Quick Switcher (Light / Dark / System) */}
          {isSidebarCollapsed ? (
            <button
              type="button"
              onClick={() => {
                if (theme === 'light') setTheme('dark');
                else if (theme === 'dark') setTheme('system');
                else setTheme('light');
              }}
              className="w-full flex justify-center p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-[#333333] transition-colors cursor-pointer"
              title={`Theme: ${theme} (click to toggle)`}
            >
              {theme === 'light' ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : theme === 'dark' ? (
                <Moon className="w-4 h-4 text-[var(--accent)]" />
              ) : (
                <Laptop className="w-4 h-4 text-[var(--accent)]" />
              )}
            </button>
          ) : (
            <div className="p-1 rounded-xl bg-slate-200/50 dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex items-center justify-center gap-1 py-1 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Light theme"
              >
                <Sun className="w-3 h-3" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex items-center justify-center gap-1 py-1 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Dark theme"
              >
                <Moon className="w-3 h-3" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('system')}
                className={`flex items-center justify-center gap-1 py-1 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  theme === 'system'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="System theme"
              >
                <Laptop className="w-3 h-3" />
                <span>Auto</span>
              </button>
            </div>
          )}

          {/* Owner Admin Navigation — strictly hidden for normal users */}
          {isOwnerAdmin && (
            <div className="pt-2 mt-1 border-t border-slate-200/50 dark:border-white/[0.06] space-y-1">
              {!isSidebarCollapsed && (
                <div className="px-3 py-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--accent)] font-mono">
                    Admin
                  </span>
                  <span className="text-[9px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] px-1 py-0.5 rounded font-mono">
                    Owner
                  </span>
                </div>
              )}

              <NavLink
                to="/admin/users"
                title={isSidebarCollapsed ? "Users (Admin)" : undefined}
                className={({ isActive }) =>
                  `flex items-center ${isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2'} rounded-xl text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)] shadow-2xs backdrop-blur-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`
                }
              >
                <Users className="w-5 h-5 flex-shrink-0" />
                {!isSidebarCollapsed && <span>Users</span>}
              </NavLink>

              <NavLink
                to="/admin?tab=activity"
                title={isSidebarCollapsed ? "Activity (Admin)" : undefined}
                className={({ isActive }) =>
                  `flex items-center ${isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2'} rounded-xl text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)] shadow-2xs backdrop-blur-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`
                }
              >
                <Activity className="w-5 h-5 flex-shrink-0" />
                {!isSidebarCollapsed && <span>Activity</span>}
              </NavLink>
            </div>
          )}

          {!isSidebarCollapsed && (
            <div className="mb-1">
              <PWAInstallButton />
            </div>
          )}
        </div>
      </aside>

      {/* Standalone Minimal Mobile Hamburger Button (ChatGPT-Style, No Upper Header) */}
      <button
        id="navToggle"
        type="button"
        onClick={toggleMobileSidebar}
        className="mobile-menu-button lg:hidden"
        aria-label={isMobileDrawerOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={isMobileDrawerOpen}
        aria-controls="tradevault-mobile-sidebar"
      >
        <Menu className="w-6 h-6 stroke-[2]" />
      </button>

      {/* ChatGPT-Style Mobile Slide-Over Navigation Drawer */}
      <MobileSlideOutDrawer 
        isOpen={isMobileDrawerOpen} 
        onClose={closeMobileSidebar} 
      />

      {/* Main Content Area (Maximum screen real estate with clearance for the compact hamburger icon) */}
      <main 
        className="flex-1 flex flex-col min-w-0 overflow-y-auto no-scrollbar pt-[calc(env(safe-area-inset-top,0px)+10px)] lg:pt-0 pb-8 sm:pb-10 md:pb-12 lg:pb-8 relative bg-[#ffffff] dark:bg-[#212121] text-[#171717] dark:text-[#f5f5f5] transition-colors duration-200 overscroll-y-contain"
        style={{ 
          WebkitOverflowScrolling: 'touch',
          scrollPaddingTop: 'calc(3.5rem + env(safe-area-inset-top, 0px))',
          scrollPaddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))'
        }}
      >
        <div 
          className="p-3 sm:p-6 md:p-8 pt-10 sm:pt-10 md:pt-6 w-full max-w-7xl mx-auto min-w-0 bg-transparent rounded-2xl min-h-[100dvh] pb-12 transition-colors duration-200"
        >
          <ErrorBoundary fallbackTitle="Section View Recovery">
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>

      {/* New User Onboarding Modal */}
      <OnboardingModal />

      {/* Form Unsaved Changes Confirmation Modal */}
      <UnsavedChangesModal />
    </div>
  );
}
