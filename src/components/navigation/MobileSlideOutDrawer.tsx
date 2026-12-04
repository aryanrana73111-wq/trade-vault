import React, { useEffect, useState, useRef } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  LayoutGrid, 
  CirclePlus, 
  BookOpen, 
  Swords, 
  Brain, 
  BookOpenCheck, 
  Newspaper, 
  CandlestickChart, 
  Calculator, 
  Cpu, 
  Settings, 
  User, 
  Users, 
  Activity,
  Sparkles
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSmartNavigation } from '@/contexts/NavigationHistoryContext';
import { useNotifications } from '@/contexts/NotificationContext';

interface NavigationItem {
  label: string;
  path: string;
  icon: React.ElementType;
  isDesktopOnly?: boolean;
}

// All existing application sections in clean vertical list order
const NAVIGATION_ITEMS: NavigationItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'All Features', path: '/features', icon: LayoutGrid },
  { label: 'Investment Center', path: '/investment', icon: Sparkles },
  { label: 'Add Trade', path: '/add', icon: CirclePlus },
  { label: 'Journal', path: '/journal', icon: BookOpen },
  { label: 'Competition Arena', path: '/arena', icon: Swords },
  { label: 'Strategy', path: '/strategies', icon: Brain },
  { label: 'Learning & Rules / Academy', path: '/learning-rules', icon: BookOpenCheck },
  { label: 'News', path: '/news', icon: Newspaper },
  { label: 'Charts', path: '/charts', icon: CandlestickChart, isDesktopOnly: true },
  { label: 'Calculator', path: '/calculator', icon: Calculator },
  { label: 'Command Center', path: '/command-center', icon: Cpu },
  { label: 'Settings', path: '/settings', icon: Settings },
  { label: 'Profile', path: '/settings?tab=profile', icon: User },
];

interface MobileSlideOutDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MobileSlideOutDrawer: React.FC<MobileSlideOutDrawerProps> = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { unreadCount } = useNotifications();
  const { registerOverlay } = useSmartNavigation();
  const isOwnerAdmin = isAdmin || user?.email?.toLowerCase() === 'aryanrana73111@gmail.com';

  // Responsive device check: charts are hidden on phones (< 768px), visible on tablets & desktop
  const [isPhoneScreen, setIsPhoneScreen] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth < 768 : false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsPhoneScreen(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close drawer ONLY when location pathname actually changes (NOT on initial mount or re-render)
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      onClose();
    }
  }, [location.pathname, onClose]);

  // Lock background body scroll when drawer is open
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Android hardware back button integration
  useEffect(() => {
    if (!isOpen) return;
    const unregister = registerOverlay('chatgpt-mobile-sidebar', onClose);
    return () => {
      unregister();
    };
  }, [isOpen, onClose, registerOverlay]);

  // Filter items respecting phone-only visibility for charts
  const visibleNavItems = NAVIGATION_ITEMS.filter(item => {
    if (item.isDesktopOnly && isPhoneScreen) return false;
    return true;
  });

  const handleItemClick = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    navigate(path);
    onClose();
  };

  return (
    <>
      {/* Dark Translucent Overlay over remaining page */}
      <div
        className={`sidebar-overlay mobile-sidebar-overlay ${isOpen ? 'visible is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* ChatGPT-Style Left Mobile Sidebar */}
      <aside
        id="tradevault-mobile-sidebar"
        className={`mobile-sidebar ${isOpen ? 'open is-open' : ''}`}
        aria-label="Main navigation"
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        {/* Sidebar Header: Only TradeVault identity */}
        <div className="sidebar-brand">
          <span className="text-xl font-bold tracking-tight">TradeVault</span>
        </div>

        {/* Clean Vertical Navigation Content */}
        <nav className="sidebar-navigation no-scrollbar">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const currentPath = location.pathname;
            const isCurrentActive = 
              (item.path === '/' || item.path === '/dashboard')
                ? (currentPath === '/' || currentPath === '/dashboard')
                : (item.path.includes('?') 
                    ? (currentPath === item.path.split('?')[0] && location.search.includes(item.path.split('?')[1]))
                    : (
                        currentPath === item.path ||
                        (item.path !== '/' && currentPath.startsWith(item.path)) ||
                        (item.path === '/arena' && currentPath.startsWith('/competitions'))
                      ));

            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={(e) => handleItemClick(e, item.path)}
                className={`sidebar-item ${isCurrentActive ? 'active' : ''}`}
              >
                <Icon size={21} strokeWidth={1.8} className="shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.path === '/settings' && unreadCount > 0 && (
                  <span
                    className="w-[9px] h-[9px] rounded-full bg-[#ef4444] shrink-0"
                    aria-label={`${unreadCount} unread notifications`}
                  />
                )}
              </NavLink>
            );
          })}

          {/* Admin Section: strictly for authorized admin users */}
          {isOwnerAdmin && (
            <div className="pt-3 mt-3 border-t border-[var(--border,#414141)] space-y-1">
              <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 font-mono">
                Admin
              </div>
              <NavLink
                to="/admin/users"
                onClick={(e) => handleItemClick(e, '/admin/users')}
                className={`sidebar-item ${location.pathname === '/admin/users' ? 'active' : ''}`}
              >
                <Users size={21} strokeWidth={1.8} className="shrink-0 text-[var(--accent)]" />
                <span>Users</span>
              </NavLink>
              <NavLink
                to="/admin?tab=activity"
                onClick={(e) => handleItemClick(e, '/admin?tab=activity')}
                className={`sidebar-item ${location.pathname === '/admin' ? 'active' : ''}`}
              >
                <Activity size={21} strokeWidth={1.8} className="shrink-0 text-[var(--accent)]" />
                <span>Activity</span>
              </NavLink>
            </div>
          )}
        </nav>
      </aside>
    </>
  );
};
