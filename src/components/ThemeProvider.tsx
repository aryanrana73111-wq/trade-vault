import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { getSettings, saveSettings, UserSettings, normalizeAccent, NormalizedAccent } from '@/lib/settings';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ContrastMode = 'system' | 'medium' | 'increased';
export type AccentColor = NormalizedAccent;
export type InterfaceDensity = 'comfortable' | 'compact';

interface ThemeContextType {
  settings: UserSettings;
  updateSettings: () => void;
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  contrast: ContrastMode;
  accent: AccentColor;
  density: InterfaceDensity;
  setTheme: (theme: ThemeMode) => void;
  setContrast: (contrast: ContrastMode) => void;
  setAccent: (accent: AccentColor) => void;
  setDensity: (density: InterfaceDensity) => void;
  resetAppearance: () => void;
  persistAppearance: (overrideAppearance?: UserSettings['appearance']) => Promise<boolean>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function applyAppearanceToDom(
  themeMode: ThemeMode,
  resolvedTheme: 'light' | 'dark',
  contrastMode: ContrastMode,
  accentColor: AccentColor,
  interfaceDensity: InterfaceDensity
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const body = document.body;

  root.classList.remove('light', 'dark');
  if (body) body.classList.remove('light', 'dark');

  root.classList.add(resolvedTheme);
  root.style.colorScheme = resolvedTheme;

  root.setAttribute('data-theme', themeMode);
  root.setAttribute('data-resolved-theme', resolvedTheme);
  root.setAttribute('data-contrast', contrastMode);
  root.setAttribute('data-accent', accentColor);
  root.setAttribute('data-density', interfaceDensity);

  const bgHex = resolvedTheme === 'light' ? '#F5F7FA' : '#212121';
  const fgHex = resolvedTheme === 'light' ? '#172033' : '#f5f5f5';
  root.style.backgroundColor = bgHex;

  if (body) {
    body.style.backgroundColor = bgHex;
    body.style.color = fgHex;
  }

  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', bgHex);
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => getSettings());
  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const currentUidRef = useRef<string | null>(null);

  const persistRemoteAppearance = useCallback(
    async (appearance: UserSettings['appearance']): Promise<boolean> => {
      const uid = currentUidRef.current || auth.currentUser?.uid;
      if (!uid) return true;
      const payload = {
        theme: appearance?.theme || 'system',
        contrast: appearance?.contrast || 'system',
        accent: normalizeAccent(appearance?.accent),
        density: appearance?.density || 'comfortable',
        updatedAt: appearance?.updatedAt || Date.now(),
      };
      try {
        await setDoc(doc(db, 'users', uid, 'settings', 'appearance'), payload, { merge: true });
        return true;
      } catch (err) {
        console.warn('Firestore appearance persistence warning:', err);
        return false;
      }
    },
    []
  );

  const updateSettings = useCallback(() => {
    setSettings(getSettings());
  }, []);

  // Listen for custom settings update events across tabs/components & cross-tab storage
  useEffect(() => {
    const handleSettingsUpdate = () => updateSettings();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'tradevault_settings') updateSettings();
    };
    window.addEventListener('tradevault_settings_updated', handleSettingsUpdate);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('tradevault_settings_updated', handleSettingsUpdate);
      window.removeEventListener('storage', handleStorage);
    };
  }, [updateSettings]);

  // Synchronize appearance preferences with Firestore when user signs in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      currentUidRef.current = firebaseUser?.uid || null;
      if (!firebaseUser) return;

      try {
        const ref = doc(db, 'users', firebaseUser.uid, 'settings', 'appearance');
        const snap = await getDoc(ref);
        const local = getSettings();
        const localUpdatedAt = local.appearance?.updatedAt || 0;

        if (snap.exists()) {
          const remote = snap.data() as Partial<UserSettings['appearance']>;
          const remoteUpdatedAt = typeof remote.updatedAt === 'number' ? remote.updatedAt : 0;

          if (localUpdatedAt === 0 || remoteUpdatedAt > localUpdatedAt) {
            const merged: UserSettings = {
              ...local,
              appearance: {
                theme: remote.theme || local.appearance?.theme || 'system',
                contrast: remote.contrast || local.appearance?.contrast || 'system',
                accent: normalizeAccent(remote.accent || local.appearance?.accent),
                density: remote.density || local.appearance?.density || 'comfortable',
                updatedAt: remoteUpdatedAt || Date.now(),
              },
            };
            saveSettings(merged, { skipEvent: true });
            setSettings(merged);
          } else if (localUpdatedAt > remoteUpdatedAt) {
            void persistRemoteAppearance(local.appearance);
          }
        } else if (localUpdatedAt > 0) {
          void persistRemoteAppearance(local.appearance);
        }
      } catch {
        // Non-blocking: localStorage preferences still apply immediately
      }
    });

    return () => unsubscribe();
  }, [persistRemoteAppearance]);

  // Listen for operating system theme changes in real time
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (e: MediaQueryListEvent) => {
      setSystemIsDark(e.matches);
    };

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    } else if ((mediaQuery as any).addListener) {
      (mediaQuery as any).addListener(handleChange);
      return () => (mediaQuery as any).removeListener(handleChange);
    }
  }, []);

  const themeMode: ThemeMode = settings.appearance?.theme || 'system';
  const contrastMode: ContrastMode = settings.appearance?.contrast || 'system';
  const accentColor: AccentColor = normalizeAccent(settings.appearance?.accent);
  const interfaceDensity: InterfaceDensity = settings.appearance?.density || 'comfortable';

  // Compute resolved theme (Light or Dark)
  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemIsDark ? 'dark' : 'light') : themeMode;

  // Apply appearance attributes to DOM immediately when preferences or OS theme change
  useEffect(() => {
    applyAppearanceToDom(themeMode, resolvedTheme, contrastMode, accentColor, interfaceDensity);
  }, [resolvedTheme, themeMode, contrastMode, accentColor, interfaceDensity]);

  const commitAppearancePatch = useCallback(
    (patch: Partial<UserSettings['appearance']>) => {
      const current = getSettings();
      const prevUpdated = current.appearance?.updatedAt || 0;
      const nextTimestamp = Math.max(Date.now(), prevUpdated + 1);
      const nextAppearance: UserSettings['appearance'] = {
        ...current.appearance,
        ...patch,
        accent: normalizeAccent(patch.accent !== undefined ? patch.accent : current.appearance?.accent),
        updatedAt: nextTimestamp,
      };
      const updated: UserSettings = {
        ...current,
        appearance: nextAppearance,
        updatedAt: Math.max(Date.now(), current.updatedAt || 0),
      };
      saveSettings(updated);
      setSettings(updated);
      void persistRemoteAppearance(nextAppearance);
    },
    [persistRemoteAppearance]
  );

  const persistAppearance = useCallback(
    async (overrideAppearance?: UserSettings['appearance']): Promise<boolean> => {
      const current = getSettings();
      const targetAppearance = overrideAppearance || current.appearance;
      const stamped: UserSettings['appearance'] = {
        ...targetAppearance,
        accent: normalizeAccent(targetAppearance?.accent),
        updatedAt: Math.max(Date.now(), targetAppearance?.updatedAt || 0),
      };
      const nextSettings: UserSettings = {
        ...current,
        appearance: stamped,
        updatedAt: Math.max(Date.now(), current.updatedAt || 0),
      };
      saveSettings(nextSettings);
      setSettings(nextSettings);
      return persistRemoteAppearance(stamped);
    },
    [persistRemoteAppearance]
  );

  const setTheme = useCallback((newTheme: ThemeMode) => {
    commitAppearancePatch({ theme: newTheme });
  }, [commitAppearancePatch]);

  const setContrast = useCallback((newContrast: ContrastMode) => {
    commitAppearancePatch({ contrast: newContrast });
  }, [commitAppearancePatch]);

  const setAccent = useCallback((newAccent: AccentColor) => {
    commitAppearancePatch({ accent: normalizeAccent(newAccent) });
  }, [commitAppearancePatch]);

  const setDensity = useCallback((newDensity: InterfaceDensity) => {
    commitAppearancePatch({ density: newDensity });
  }, [commitAppearancePatch]);

  const resetAppearance = useCallback(() => {
    commitAppearancePatch({
      theme: 'system',
      contrast: 'system',
      accent: 'blue',
      density: 'comfortable',
    });
  }, [commitAppearancePatch]);

  return (
    <ThemeContext.Provider
      value={{
        settings,
        updateSettings,
        theme: themeMode,
        resolvedTheme,
        contrast: contrastMode,
        accent: accentColor,
        density: interfaceDensity,
        setTheme,
        setContrast,
        setAccent,
        setDensity,
        resetAppearance,
        persistAppearance,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
