import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User as FirebaseUser, 
  onAuthStateChanged,
  signOut as firebaseSignOut,
  deleteUser
} from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  deleteDoc, 
  writeBatch 
} from 'firebase/firestore';
import { UserProfile, Dashboard } from '@/types';
import { uploadAvatarFile } from '@/lib/avatarStorage';
import { logSecurityEvent } from '@/lib/securityService';
import { createAppNotification } from '@/lib/appNotificationService';

interface AuthContextType {
  user: FirebaseUser | null;
  loading: boolean;
  isAdmin: boolean;
  profile: UserProfile | null;
  loadingProfile: boolean;
  accountsLoaded: boolean;
  accountsLoadError: string | null;
  retryLoadAccounts: () => Promise<void>;
  activeDashboard: Dashboard | null;
  dashboards: Dashboard[];
  archivedDashboards: Dashboard[];
  setActiveDashboard: (d: Dashboard | null) => void;
  createDashboard: (
    name: string,
    currency: string,
    balance: number,
    meta?: { accountType?: string; broker?: string; description?: string }
  ) => Promise<Dashboard>;
  deleteDashboard: (id: string) => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  uploadAvatar: (file: File) => Promise<string>;
  removeAvatar: () => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};

// Helper to remove undefined values before Firestore operations
const cleanUndefined = (obj: any): any => {
  if (Array.isArray(obj)) return obj.map(cleanUndefined);
  if (obj === null || typeof obj !== 'object') return obj;
  const cleaned: any = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = cleanUndefined(value);
    }
  }
  return cleaned;
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accountsLoadError, setAccountsLoadError] = useState<string | null>(null);
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [archivedDashboards, setArchivedDashboards] = useState<Dashboard[]>([]);
  const [activeDashboard, setActiveDashboard] = useState<Dashboard | null>(null);

  // Helper with safe timeout for background network operations
  const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))
    ]);
  };

  // Strict timeout helper that rejects on timeout so network errors are never mistaken for 0 accounts
  const withStrictTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error('Request timed out while loading your trading accounts.')), ms)
      )
    ]);
  };

  const loadUserDashboards = async (uid: string) => {
    setAccountsLoadError(null);
    try {
      const dashRef = collection(db, 'users', uid, 'dashboards');
      const q = query(dashRef, orderBy('createdAt', 'asc'));
      const snap = await withStrictTimeout(getDocs(q), 8000);

      const seen = new Set<string>();
      const allLoaded = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as Dashboard))
        .filter(d => {
          if (!d?.id || seen.has(d.id)) return false;
          seen.add(d.id);
          return true;
        });

      const active = allLoaded.filter(d => d.archived !== true);
      const archived = allLoaded.filter(d => d.archived === true);

      setDashboards(active);
      setArchivedDashboards(archived);

      if (active.length > 0) {
        const lastActiveId = localStorage.getItem('tradevault_last_dashboard');
        const lastActive = active.find(d => d.id === lastActiveId);
        const chosen = lastActive || active[0];
        setActiveDashboard(chosen);
        localStorage.setItem('tradevault_last_dashboard', chosen.id);
      } else {
        setActiveDashboard(null);
        localStorage.removeItem('tradevault_last_dashboard');
      }
      setAccountsLoadError(null);
    } catch (error: any) {
      console.error('Failed to load trading accounts:', error);
      setAccountsLoadError(
        error?.message || 'Unable to load your trading accounts. Please check your connection and try again.'
      );
    } finally {
      setAccountsLoaded(true);
    }
  };

  const retryLoadAccounts = async () => {
    if (!user) return;
    setAccountsLoaded(false);
    await loadUserDashboards(user.uid);
  };

  useEffect(() => {
    // Safety timer: ensure loading state is released even if network is slow or offline
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 2500);

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(safetyTimer);
      setUser(firebaseUser);

      if (!firebaseUser) {
        setIsAdmin(false);
        setProfile(null);
        setDashboards([]);
        setArchivedDashboards([]);
        setActiveDashboard(null);
        setAccountsLoaded(false);
        setAccountsLoadError(null);
        setLoading(false);
        return;
      }

      setAccountsLoaded(false);
      setAccountsLoadError(null);

      // Check admin status immediately for bootstrap super admin
      const isBootstrapEmail = firebaseUser.email?.toLowerCase() === 'aryanrana73111@gmail.com';
      if (isBootstrapEmail) {
        setIsAdmin(true);
      }

      // 1. Instantly provide initial profile object so UI renders smoothly
      const initialProfile: UserProfile = {
        uid: firebaseUser.uid,
        fullName: firebaseUser.displayName || 'Trader',
        email: firebaseUser.email || '',
        tradingStyle: 'Day Trading',
        tradingExperience: '',
        preferredMarkets: '',
        preferredTradingSession: '',
        defaultAccountType: 'Personal Live',
        bio: '',
        avatarUrl: firebaseUser.photoURL || '',
        onboardingCompleted: true,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      setProfile((prev) => prev || initialProfile);

      // 2. Unblock initial auth gate (accountsLoaded controls route-level account verification)
      setLoading(false);

      // 3. Synchronize user metadata, profile, and trading accounts from Firestore
      (async () => {
        setLoadingProfile(true);
        try {
          // Load trading accounts first so onboarding / dashboard gate resolves rapidly and accurately
          const dashPromise = loadUserDashboards(firebaseUser.uid);

          // Token claims check
          const tokenResult = await firebaseUser.getIdTokenResult().catch(() => null);
          const hasAdminClaim = tokenResult?.claims?.admin === true;

          let isDocAdmin = false;
          try {
            const adminDocSnap = await withTimeout(
              getDoc(doc(db, 'admins', firebaseUser.uid)),
              2500,
              null
            );
            if (adminDocSnap && adminDocSnap.exists()) {
              isDocAdmin = true;
            }
          } catch {}

          const userIsAdmin = hasAdminClaim || isBootstrapEmail || isDocAdmin;
          setIsAdmin(userIsAdmin);

          // Bootstrap admin sync
          if (isBootstrapEmail) {
            try {
              if (!isDocAdmin) {
                setDoc(doc(db, 'admins', firebaseUser.uid), {
                  uid: firebaseUser.uid,
                  email: firebaseUser.email,
                  role: 'super_admin',
                  assignedAt: Date.now()
                }, { merge: true }).catch(() => {});
              }

              if (!hasAdminClaim) {
                const currentToken = await firebaseUser.getIdToken().catch(() => null);
                if (currentToken) {
                  fetch('/api/admin/verify', {
                    headers: { 'Authorization': `Bearer ${currentToken}` }
                  }).catch(() => {});
                }
              }
            } catch (e) {
              console.warn('Bootstrap admin sync notice:', e);
            }
          }

          // Top-level user record
          const userRef = doc(db, 'users', firebaseUser.uid);
          const userSnap = await withTimeout(getDoc(userRef), 2500, null);
          const userData = userSnap && userSnap.exists() ? userSnap.data() : null;

          if (userData?.status === 'DISABLED' && !userIsAdmin) {
            console.warn('Account disabled by administrator. Signing out user.');
            await firebaseSignOut(auth);
            setUser(null);
            setIsAdmin(false);
            setProfile(null);
            setDashboards([]);
            setArchivedDashboards([]);
            setActiveDashboard(null);
            setAccountsLoaded(false);
            return;
          }

          const userMetadata = {
            id: firebaseUser.uid,
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            name: firebaseUser.displayName || userData?.name || 'Trader',
            photoURL: firebaseUser.photoURL || userData?.photoURL || '',
            provider: firebaseUser.providerData?.[0]?.providerId || 'password',
            emailVerified: firebaseUser.emailVerified === true,
            lastLoginAt: Date.now(),
            status: userData?.status || 'ACTIVE',
            createdAt: userData?.createdAt || Date.now(),
            updatedAt: Date.now()
          };

          setDoc(userRef, userMetadata, { merge: true }).catch(() => {});

          // Profile sync
          const profileRef = doc(db, 'users', firebaseUser.uid, 'profile', 'info');
          const profileSnap = await withTimeout(getDoc(profileRef), 2500, null);

          if (profileSnap && profileSnap.exists()) {
            const loadedProfile = profileSnap.data() as UserProfile;
            setProfile(loadedProfile);
            setDoc(
              doc(db, 'users', firebaseUser.uid, 'public_profile', 'info'),
              {
                uid: firebaseUser.uid,
                fullName: loadedProfile.fullName || firebaseUser.displayName || 'Trader',
                avatarUrl: loadedProfile.avatarUrl || firebaseUser.photoURL || '',
                updatedAt: Date.now(),
              },
              { merge: true }
            ).catch(() => {});
          } else {
            const hasExistingInfo = Boolean(userData?.name && userData.name !== 'Trader');
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              fullName: firebaseUser.displayName || userData?.name || 'Trader',
              email: firebaseUser.email || '',
              tradingStyle: userData?.tradingStyle || 'Day Trading',
              tradingExperience: userData?.tradingExperience || '',
              preferredMarkets: userData?.preferredMarkets || '',
              preferredTradingSession: userData?.preferredTradingSession || '',
              defaultAccountType: userData?.defaultAccountType || 'Personal Live',
              bio: userData?.bio || '',
              avatarUrl: userData?.avatarUrl || firebaseUser.photoURL || '',
              onboardingCompleted: hasExistingInfo || Boolean(userData?.onboardingCompleted),
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
            setDoc(profileRef, cleanUndefined(newProfile), { merge: true }).catch(() => {});
            setDoc(
              doc(db, 'users', firebaseUser.uid, 'public_profile', 'info'),
              {
                uid: firebaseUser.uid,
                fullName: newProfile.fullName || 'Trader',
                avatarUrl: newProfile.avatarUrl || '',
                updatedAt: Date.now(),
              },
              { merge: true }
            ).catch(() => {});
            setProfile(newProfile);
          }

          await dashPromise;
        } catch (error) {
          console.warn('Background profile sync notice:', error);
        } finally {
          setLoadingProfile(false);
        }
      })();
    });

    return () => {
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You are currently offline. Please reconnect before updating your profile.');
    }
    if (!user) throw new Error('Not authenticated');

    const profileRef = doc(db, 'users', user.uid, 'profile', 'info');
    const userRef = doc(db, 'users', user.uid);

    const updatedData = {
      ...updates,
      updatedAt: Date.now()
    };

    await setDoc(profileRef, cleanUndefined(updatedData), { merge: true });

    // Sync display name and avatarUrl to user doc + non-PII public_profile doc
    const userSyncData: Record<string, any> = { updatedAt: Date.now() };
    if (updates.fullName !== undefined) userSyncData.name = updates.fullName;
    if (updates.avatarUrl !== undefined) userSyncData.avatarUrl = updates.avatarUrl;

    if (Object.keys(userSyncData).length > 1) {
      await setDoc(userRef, cleanUndefined(userSyncData), { merge: true });
      const nextPublicProfile = {
        uid: user.uid,
        fullName: updates.fullName ?? profile?.fullName ?? user.displayName ?? 'Trader',
        avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : (profile?.avatarUrl ?? user.photoURL ?? ''),
        updatedAt: Date.now(),
      };
      setDoc(doc(db, 'users', user.uid, 'public_profile', 'info'), nextPublicProfile, { merge: true }).catch(() => {});
    }

    setProfile(prev => prev ? { ...prev, ...updatedData } : null);
  };

  const uploadAvatar = async (file: File): Promise<string> => {
    if (!user) throw new Error('Not authenticated');
    const { url } = await uploadAvatarFile(user.uid, file);
    await updateProfile({ avatarUrl: url });
    return url;
  };

  const removeAvatar = async () => {
    if (!user) throw new Error('Not authenticated');
    await updateProfile({ avatarUrl: '' });
  };

  const createDashboard = async (
    name: string,
    currency: string,
    balance: number,
    meta?: { accountType?: string; broker?: string; description?: string }
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You are currently offline. Please reconnect before creating an account.');
    }
    if (!user) throw new Error('Not authenticated');
    const newDashRef = doc(collection(db, 'users', user.uid, 'dashboards'));
    const now = Date.now();
    const dash: Dashboard = cleanUndefined({
      id: newDashRef.id,
      name: name.trim(),
      currency,
      startingBalance: balance,
      accountType: meta?.accountType,
      broker: meta?.broker,
      description: meta?.description,
      archived: false,
      createdAt: now,
      updatedAt: now
    });
    await setDoc(newDashRef, dash);
    setDashboards(prev => [...prev.filter(d => d.id !== dash.id), dash]);
    setActiveDashboard(prev => {
      if (!prev) {
        localStorage.setItem('tradevault_last_dashboard', dash.id);
        return dash;
      }
      return prev;
    });
    setAccountsLoaded(true);
    setAccountsLoadError(null);
    createAppNotification({
      id: `account_dash_${dash.id}`,
      userId: user.uid,
      category: 'account_security',
      type: 'TRADING_ACCOUNT_CREATED',
      title: 'Trading Account Created',
      message: `Trading account "${dash.name}" (${dash.currency}) is ready in your workspace.`,
      link: '/settings?tab=accounts',
    }).catch(() => {});
    return dash;
  };

  // Safe soft-delete / archive: removes account from active list while preserving all historical journal trades, screenshots, and strategies
  const deleteDashboard = async (id: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You are currently offline. Please reconnect before removing an account.');
    }
    if (!user) throw new Error('Not authenticated');

    const now = Date.now();
    const dashRef = doc(db, 'users', user.uid, 'dashboards', id);

    // Soft-delete / archive the account document; NEVER delete historical trade or strategy subcollections
    await setDoc(
      dashRef,
      {
        archived: true,
        archivedAt: now,
        updatedAt: now
      },
      { merge: true }
    );

    const removedTarget = dashboards.find(d => d.id === id);
    const remaining = dashboards.filter(d => d.id !== id);
    setDashboards(remaining);
    if (removedTarget) {
      setArchivedDashboards(prev => [
        ...prev.filter(d => d.id !== id),
        { ...removedTarget, archived: true, archivedAt: now, updatedAt: now }
      ]);
    }

    if (activeDashboard?.id === id) {
      if (remaining.length > 0) {
        setActiveDashboard(remaining[0]);
        localStorage.setItem('tradevault_last_dashboard', remaining[0].id);
      } else {
        setActiveDashboard(null);
        localStorage.removeItem('tradevault_last_dashboard');
      }
    }
  };

  const handleSetActive = (d: Dashboard | null) => {
    setActiveDashboard(d);
    if (d) {
      localStorage.setItem('tradevault_last_dashboard', d.id);
    } else {
      localStorage.removeItem('tradevault_last_dashboard');
    }
  };

  const logout = async () => {
    if (user) {
      await logSecurityEvent(user.uid, {
        action: 'AUTH_LOGOUT',
        title: 'User Sign Out',
        description: `Session signed out from ${user.email || 'User'}.`,
        status: 'success'
      });
    }
    await firebaseSignOut(auth);
  };

  const deleteAccount = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You are currently offline. Please reconnect before deleting your account.');
    }
    if (!user) throw new Error('Not authenticated');
    const uid = user.uid;

    try {
      await logSecurityEvent(uid, {
        action: 'ACCOUNT_DELETION_ATTEMPTED',
        title: 'Permanent Account Purge',
        description: `Full account and data wipe requested for ${user.email}.`,
        status: 'warning'
      });
    } catch {}

    // 1. Delete each active and archived dashboard and all subcollections
    const allUserDashboards = [...dashboards, ...archivedDashboards];
    for (const d of allUserDashboards) {
      const subcollections = ['trades', 'strategies', 'learnings', 'rules', 'calculatorHistory'];
      for (const sub of subcollections) {
        try {
          const subRef = collection(db, 'users', uid, 'dashboards', d.id, sub);
          const snap = await getDocs(subRef);
          const BATCH_SIZE = 400;
          for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + BATCH_SIZE).forEach(docItem => batch.delete(docItem.ref));
            await batch.commit();
          }
        } catch (e) {
          console.warn(`Error deleting subcollection ${sub} for dashboard ${d.id}:`, e);
        }
      }
      try {
        await deleteDoc(doc(db, 'users', uid, 'dashboards', d.id));
      } catch (e) {}
    }

    // 2. Delete newsSettings and auditLogs subcollections
    const otherSubcollections = ['newsSettings', 'auditLogs'];
    for (const sub of otherSubcollections) {
      try {
        const subRef = collection(db, 'users', uid, sub);
        const snap = await getDocs(subRef);
        for (const d of snap.docs) {
          await deleteDoc(d.ref);
        }
      } catch (e) {}
    }

    // 3. Delete profile and academy docs
    try { await deleteDoc(doc(db, 'users', uid, 'profile', 'info')); } catch {}
    try { await deleteDoc(doc(db, 'users', uid, 'academy', 'profile')); } catch {}

    // 4. Delete top-level user doc
    try { await deleteDoc(doc(db, 'users', uid)); } catch {}

    // 5. Clear local storage caches
    localStorage.removeItem('tradevault_last_dashboard');
    localStorage.removeItem('tradevault_academy_progress');
    localStorage.removeItem(`tradevault_audit_logs_${uid}`);

    // 6. Delete Firebase Auth user account
    await deleteUser(user);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-100 selection:bg-[var(--accent)] selection:text-[var(--accent-foreground)]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center animate-pulse">
            <div className="w-6 h-6 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-bold tracking-tight text-white font-sans">TradeVault</h2>
            <p className="text-xs text-slate-400 mt-1">Initializing trading environment...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ 
      user, 
      loading, 
      isAdmin,
      profile,
      loadingProfile,
      accountsLoaded,
      accountsLoadError,
      retryLoadAccounts,
      activeDashboard, 
      dashboards, 
      archivedDashboards,
      setActiveDashboard: handleSetActive, 
      createDashboard,
      deleteDashboard,
      updateProfile,
      uploadAvatar,
      removeAvatar,
      logout,
      deleteAccount
    }}>
      {children}
    </AuthContext.Provider>
  );
};

