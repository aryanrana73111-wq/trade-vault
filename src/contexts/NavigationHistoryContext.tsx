import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

interface BreadcrumbItem {
  label: string;
  path?: string;
}

interface OverlayRegistration {
  id: string;
  close: () => void;
}

interface NavigationHistoryContextType {
  historyStack: string[];
  smartBack: (fallbackPath?: string) => void;
  canGoBack: boolean;
  registerOverlay: (id: string, close: () => void) => () => void;
  isOverlayOpen: boolean;
  setUnsavedChanges: (isDirty: boolean, message?: string) => void;
  hasUnsavedChanges: boolean;
  discardAndNavigate: (targetPath: string) => void;
  cancelNavigation: () => void;
  pendingNavigationPath: string | null;
  showUnsavedModal: boolean;
}

const NavigationHistoryContext = createContext<NavigationHistoryContextType | null>(null);

// Root routes where a Back arrow should NEVER be shown
export const ROOT_ROUTES = new Set(['/', '/dashboard', '/features', '/all-features']);

// Route name mapping for intelligent auto-breadcrumbs
export const ROUTE_TITLE_MAP: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/features': 'All Features',
  '/all-features': 'All Features',
  '/charts': 'Charts',
  '/investment': 'Investment Center',
  '/investment/india/stocks': 'Company Research',
  '/investment/asset': 'Asset Detail',
  '/command-center': 'Command Center',
  '/arena': 'Competition Arena',
  '/news': 'News Intelligence',
  '/add': 'Add Trade',
  '/calculator': 'Risk Calculator',
  '/journal': 'Trade Journal',
  '/strategies': 'Strategy Lab',
  '/learning-rules': 'Learning & Rules',
  '/settings': 'Settings'
};

export const NavigationHistoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Internal route history stack to avoid loops and preserve real user sequence
  const [historyStack, setHistoryStack] = useState<string[]>(() => {
    try {
      const stored = sessionStorage.getItem('tv_nav_history_stack');
      return stored ? JSON.parse(stored) : [location.pathname];
    } catch {
      return [location.pathname];
    }
  });

  // Overlay (Modal / Drawer) priority stack
  const overlayStackRef = useRef<OverlayRegistration[]>([]);
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);

  // Unsaved changes protection
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [pendingNavigationPath, setPendingNavigationPath] = useState<string | null>(null);

  // Scroll restoration positions map
  const scrollPositionsRef = useRef<Record<string, number>>({});

  // Record route transitions without duplicate consecutive entries
  useEffect(() => {
    const current = location.pathname;

    setHistoryStack(prev => {
      // Don't duplicate consecutive identical paths
      if (prev[prev.length - 1] === current) return prev;

      // Prevent navigation loops (e.g. A -> B -> A) by trimming cycle
      const existingIdx = prev.lastIndexOf(current);
      let next: string[];
      if (existingIdx !== -1 && existingIdx === prev.length - 2) {
        next = prev.slice(0, existingIdx + 1);
      } else {
        next = [...prev, current].slice(-25); // retain last 25 paths
      }

      try {
        sessionStorage.setItem('tv_nav_history_stack', JSON.stringify(next));
      } catch {}

      return next;
    });

    // Save scroll position of previous page
    const handleScroll = () => {
      scrollPositionsRef.current[current] = window.scrollY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Restore scroll position if available
    const savedScroll = scrollPositionsRef.current[current];
    if (savedScroll !== undefined) {
      window.scrollTo({ top: savedScroll, behavior: 'instant' });
    }

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [location.pathname]);

  // Handle browser BeforeUnload protection
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isFormDirty) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isFormDirty]);

  // Android & Mobile PWA hardware back gesture listener for modal closing
  useEffect(() => {
    const handlePopState = () => {
      // If a modal or drawer is open, close it first before navigating away
      if (overlayStackRef.current.length > 0) {
        const topOverlay = overlayStackRef.current.pop();
        if (topOverlay) {
          topOverlay.close();
          setIsOverlayOpen(overlayStackRef.current.length > 0);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Register an overlay in the priority stack
  const registerOverlay = useCallback((id: string, close: () => void) => {
    overlayStackRef.current.push({ id, close });
    setIsOverlayOpen(true);

    // Push dummy history entry for Android back button integration
    try {
      window.history.pushState({ modalId: id }, '');
    } catch {}

    return () => {
      overlayStackRef.current = overlayStackRef.current.filter(o => o.id !== id);
      setIsOverlayOpen(overlayStackRef.current.length > 0);
    };
  }, []);

  // Set form dirty status
  const setUnsavedChanges = useCallback((isDirty: boolean) => {
    setIsFormDirty(isDirty);
  }, []);

  // Universal Smart Back Handler
  const smartBack = useCallback((fallbackPath: string = '/dashboard') => {
    // 1. If an overlay is open, close the topmost overlay first!
    if (overlayStackRef.current.length > 0) {
      const topOverlay = overlayStackRef.current.pop();
      if (topOverlay) {
        topOverlay.close();
        setIsOverlayOpen(overlayStackRef.current.length > 0);
        return;
      }
    }

    // Determine target back path from internal stack
    let target = fallbackPath;
    if (historyStack.length > 1) {
      target = historyStack[historyStack.length - 2];
    } else {
      // Fallback hierarchy: if on inner page without history, go to Dashboard
      target = location.pathname.startsWith('/features') ? '/dashboard' : '/features';
    }

    // Never navigate back to identical route
    if (target === location.pathname) {
      target = fallbackPath;
    }

    // 2. If user has unsaved changes, prompt confirmation dialog
    if (isFormDirty) {
      setPendingNavigationPath(target);
      setShowUnsavedModal(true);
      return;
    }

    // 3. Otherwise navigate to the target route
    navigate(target);
  }, [historyStack, location.pathname, isFormDirty, navigate]);

  const discardAndNavigate = useCallback((targetPath: string) => {
    setIsFormDirty(false);
    setShowUnsavedModal(false);
    setPendingNavigationPath(null);
    navigate(targetPath);
  }, [navigate]);

  const cancelNavigation = useCallback(() => {
    setShowUnsavedModal(false);
    setPendingNavigationPath(null);
  }, []);

  const isCurrentRoot = ROOT_ROUTES.has(location.pathname);
  const canGoBack = !isCurrentRoot;

  return (
    <NavigationHistoryContext.Provider
      value={{
        historyStack,
        smartBack,
        canGoBack,
        registerOverlay,
        isOverlayOpen,
        setUnsavedChanges,
        hasUnsavedChanges: isFormDirty,
        discardAndNavigate,
        cancelNavigation,
        pendingNavigationPath,
        showUnsavedModal
      }}
    >
      {children}
    </NavigationHistoryContext.Provider>
  );
};

export function useSmartNavigation() {
  const context = useContext(NavigationHistoryContext);
  if (!context) {
    throw new Error('useSmartNavigation must be used within a NavigationHistoryProvider');
  }
  return context;
}

export const useNavigationHistory = useSmartNavigation;
