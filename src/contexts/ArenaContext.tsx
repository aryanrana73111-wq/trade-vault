import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Arena } from '@/types';
import { useAuth } from './AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { canViewCompetition } from '@/lib/arenaVisibility';
import { syncArenaInviteIndex } from '@/lib/arenaService';

interface ArenaContextType {
  arenas: Arena[];
  loading: boolean;
  error: Error | null;
}

export const ArenaContext = createContext<ArenaContextType | undefined>(undefined);

export function ArenaProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [arenas, setArenas] = useState<Arena[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const syncedInviteIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) {
      setArenas([]);
      setLoading(false);
      syncedInviteIdsRef.current.clear();
      return;
    }

    setLoading(true);
    let memberArenas: Arena[] = [];
    let publicArenas: Arena[] = [];
    let memberReady = false;
    let publicReady = false;

    const mergeAndPublish = () => {
      const mergedMap = new Map<string, Arena>();
      for (const a of publicArenas) {
        if (canViewCompetition(a, user.uid)) {
          mergedMap.set(a.id, a);
        }
      }
      for (const a of memberArenas) {
        if (canViewCompetition(a, user.uid)) {
          mergedMap.set(a.id, a);
        }
      }

      const sorted = Array.from(mergedMap.values()).sort(
        (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      );
      setArenas(sorted);

      if (memberReady || publicReady) {
        setLoading(false);
      }

      // Idempotently ensure invite lookup docs exist for competitions hosted by current user
      for (const arena of memberArenas) {
        if (
          arena.ownerId === user.uid &&
          arena.code &&
          !syncedInviteIdsRef.current.has(arena.id)
        ) {
          syncedInviteIdsRef.current.add(arena.id);
          syncArenaInviteIndex(arena).catch(() => {});
        }
      }
    };

    const qMember = query(
      collection(db, 'arenas'),
      where('memberIds', 'array-contains', user.uid)
    );
    const qPublic = query(
      collection(db, 'arenas'),
      where('visibility', '==', 'public')
    );

    const unsubMember = onSnapshot(
      qMember,
      (snapshot) => {
        memberArenas = snapshot.docs.map((d) => ({ ...(d.data() as Arena), id: d.id }));
        memberReady = true;
        setError(null);
        mergeAndPublish();
      },
      (err) => {
        console.error('Error fetching member arenas:', err);
        memberReady = true;
        setError(err);
        mergeAndPublish();
      }
    );

    const unsubPublic = onSnapshot(
      qPublic,
      (snapshot) => {
        publicArenas = snapshot.docs.map((d) => ({ ...(d.data() as Arena), id: d.id }));
        publicReady = true;
        mergeAndPublish();
      },
      (err) => {
        console.warn('Public arena discovery listener notice:', err);
        publicReady = true;
        mergeAndPublish();
      }
    );

    return () => {
      unsubMember();
      unsubPublic();
    };
  }, [user]);

  return (
    <ArenaContext.Provider value={{ arenas, loading, error }}>
      {children}
    </ArenaContext.Provider>
  );
}

export function useArena() {
  const context = useContext(ArenaContext);
  if (context === undefined) {
    throw new Error('useArena must be used within an ArenaProvider');
  }
  return context;
}
