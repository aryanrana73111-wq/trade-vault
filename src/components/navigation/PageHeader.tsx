import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Home } from 'lucide-react';
import { useSmartNavigation, ROOT_ROUTES, ROUTE_TITLE_MAP } from '@/contexts/NavigationHistoryContext';

export interface Breadcrumb {
  label: string;
  path?: string;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  showBackButton?: boolean;
  breadcrumbs?: Breadcrumb[];
  fallbackPath?: string;
  badge?: string;
  actions?: React.ReactNode;
  onBack?: () => void;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  showBackButton,
  breadcrumbs,
  fallbackPath = '/dashboard',
  badge,
  actions,
  onBack,
  className = ''
}) => {
  const location = useLocation();
  const { smartBack } = useSmartNavigation();

  // Root pages (like /dashboard and /features) should not show a back button unless explicitly requested
  const isRootRoute = ROOT_ROUTES.has(location.pathname);
  const shouldShowBack = showBackButton !== undefined ? showBackButton : !isRootRoute;

  const handleBackClick = () => {
    if (onBack) {
      onBack();
    } else {
      smartBack(fallbackPath);
    }
  };

  // Derive default breadcrumbs if not explicitly provided
  const derivedBreadcrumbs: Breadcrumb[] = React.useMemo(() => {
    if (breadcrumbs) return breadcrumbs;

    const pathSegments = location.pathname.split('/').filter(Boolean);
    const crumbs: Breadcrumb[] = [{ label: 'Dashboard', path: '/dashboard' }];

    let accumulatedPath = '';
    pathSegments.forEach((seg, idx) => {
      accumulatedPath += `/${seg}`;
      if (accumulatedPath === '/dashboard') return;

      const mappedTitle = ROUTE_TITLE_MAP[accumulatedPath] || seg.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      const isLast = idx === pathSegments.length - 1;

      crumbs.push({
        label: isLast ? title : mappedTitle,
        path: isLast ? undefined : accumulatedPath
      });
    });

    return crumbs;
  }, [breadcrumbs, location.pathname, title]);

  return (
    <header className={`w-full space-y-2 mb-6 ${className}`}>
      {/* Top Navigation Row: Back Arrow + Breadcrumbs (Desktop) / Mobile Title */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 min-h-[44px]">
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
          {shouldShowBack && (
            <button
              type="button"
              onClick={handleBackClick}
              className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] -ml-1.5 sm:-ml-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] shrink-0"
              title="Navigate Back"
              aria-label="Go back to previous page"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.4]" />
            </button>
          )}

          {/* Desktop & Tablet Breadcrumbs */}
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 overflow-x-auto no-scrollbar py-1">
            {derivedBreadcrumbs.map((crumb, idx) => {
              const isLast = idx === derivedBreadcrumbs.length - 1;
              return (
                <React.Fragment key={idx}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                  {crumb.path && !isLast ? (
                    <Link
                      to={crumb.path}
                      className="hover:text-[var(--accent)] font-medium transition-colors whitespace-nowrap truncate max-w-[140px] md:max-w-none"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate whitespace-nowrap">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {/* Mobile Title beside compact back arrow */}
          <div className="sm:hidden flex items-center gap-2 min-w-0 flex-1">
            <h1 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h1>
            {badge && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] shrink-0 font-mono">
                {badge}
              </span>
            )}
          </div>
        </div>

        {/* Actions slot in header */}
        {actions && (
          <div className="w-full sm:w-auto flex items-center justify-start sm:justify-end gap-2 min-w-0 sm:shrink-0">
            {actions}
          </div>
        )}
      </div>

      {/* Primary Page Title & Subtitle (Tablet & Desktop, hidden on phone if already in header) */}
      <div className="hidden sm:flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {title}
            </h1>
            {badge && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-mono">
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </header>
  );
};
