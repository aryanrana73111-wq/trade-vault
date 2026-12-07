import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { safeSetDoc, safeUpdateDoc } from './firestoreSanitizer';
import {
  InvestmentAcademyProgress,
  InvestmentAiChatSession,
  InvestmentAlertEvent,
  InvestmentAlertRule,
  InvestmentCalculatorScenario,
  InvestmentGoal,
  InvestmentInsiderEntry,
  InvestmentJournalEntry,
  InvestmentPortfolio,
  InvestmentRecentlyViewed,
  InvestmentResearchNote,
  InvestmentSavedComparison,
  InvestmentSavedScreener,
  InvestmentSipPlan,
  InvestmentThesisEntry,
  InvestmentTransaction,
  InvestmentWatchlist,
} from '@/types/investment';

// 1. WATCHLISTS
export function subscribeWatchlists(
  uid: string,
  onData: (lists: InvestmentWatchlist[]) => void
) {
  const path = `users/${uid}/investmentWatchlists`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      const lists = snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentWatchlist));
      onData(lists);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveWatchlist(uid: string, watchlist: InvestmentWatchlist): Promise<void> {
  const path = `users/${uid}/investmentWatchlists/${watchlist.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentWatchlists', watchlist.id), {
      ...watchlist,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteWatchlist(uid: string, watchlistId: string): Promise<void> {
  const path = `users/${uid}/investmentWatchlists/${watchlistId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentWatchlists', watchlistId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 2. RECENTLY VIEWED ASSETS
export function subscribeRecentlyViewed(
  uid: string,
  onData: (items: InvestmentRecentlyViewed[]) => void
) {
  const path = `users/${uid}/investmentRecentlyViewed`;
  const q = query(collection(db, path), orderBy('viewedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentRecentlyViewed));
      onData(items.slice(0, 20));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function recordRecentlyViewed(
  uid: string,
  item: Omit<InvestmentRecentlyViewed, 'id' | 'userId' | 'viewedAt'>
): Promise<void> {
  const docId = item.assetId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const path = `users/${uid}/investmentRecentlyViewed/${docId}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentRecentlyViewed', docId), {
      id: docId,
      userId: uid,
      assetId: item.assetId,
      symbol: item.symbol,
      name: item.name,
      assetClass: item.assetClass,
      viewedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function clearRecentlyViewed(uid: string): Promise<void> {
  const path = `users/${uid}/investmentRecentlyViewed`;
  try {
    const snap = await getDocs(collection(db, path));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 3. RESEARCH NOTES & THESIS
export function subscribeResearchNotes(
  uid: string,
  onData: (notes: InvestmentResearchNote[]) => void
) {
  const path = `users/${uid}/investmentResearchNotes`;
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentResearchNote)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveResearchNote(uid: string, note: InvestmentResearchNote): Promise<void> {
  const path = `users/${uid}/investmentResearchNotes/${note.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentResearchNotes', note.id), {
      ...note,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteResearchNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/investmentResearchNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentResearchNotes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 4. SAVED SCREENERS
export function subscribeSavedScreeners(
  uid: string,
  onData: (items: InvestmentSavedScreener[]) => void
) {
  const path = `users/${uid}/investmentSavedScreeners`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentSavedScreener)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveScreenerConfig(uid: string, item: InvestmentSavedScreener): Promise<void> {
  const path = `users/${uid}/investmentSavedScreeners/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentSavedScreeners', item.id), {
      ...item,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteScreenerConfig(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentSavedScreeners/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentSavedScreeners', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 5. SAVED COMPARISONS
export function subscribeSavedComparisons(
  uid: string,
  onData: (items: InvestmentSavedComparison[]) => void
) {
  const path = `users/${uid}/investmentSavedComparisons`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentSavedComparison)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveComparisonView(uid: string, item: InvestmentSavedComparison): Promise<void> {
  const path = `users/${uid}/investmentSavedComparisons/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentSavedComparisons', item.id), {
      ...item,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// 6. CALCULATOR SCENARIOS
export function subscribeCalculatorScenarios(
  uid: string,
  onData: (items: InvestmentCalculatorScenario[]) => void
) {
  const path = `users/${uid}/investmentCalculatorScenarios`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentCalculatorScenario)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveCalculatorScenario(uid: string, item: InvestmentCalculatorScenario): Promise<void> {
  const path = `users/${uid}/investmentCalculatorScenarios/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentCalculatorScenarios', item.id), {
      ...item,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCalculatorScenario(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentCalculatorScenarios/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentCalculatorScenarios', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 7. PRICE ALERTS & NOTIFICATION EVENTS
export function subscribeAlertRules(
  uid: string,
  onData: (rules: InvestmentAlertRule[]) => void
) {
  const path = `users/${uid}/investmentAlertRules`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentAlertRule)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveAlertRule(uid: string, rule: InvestmentAlertRule): Promise<void> {
  const path = `users/${uid}/investmentAlertRules/${rule.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentAlertRules', rule.id), {
      ...rule,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateAlertRuleStatus(
  uid: string,
  ruleId: string,
  patch: Partial<InvestmentAlertRule>
): Promise<void> {
  const path = `users/${uid}/investmentAlertRules/${ruleId}`;
  try {
    await safeUpdateDoc(doc(db, 'users', uid, 'investmentAlertRules', ruleId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAlertRule(uid: string, ruleId: string): Promise<void> {
  const path = `users/${uid}/investmentAlertRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentAlertRules', ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeAlertEvents(
  uid: string,
  onData: (events: InvestmentAlertEvent[]) => void
) {
  const path = `users/${uid}/investmentAlertEvents`;
  const q = query(collection(db, path), orderBy('triggeredAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentAlertEvent)).slice(0, 30));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function logAlertEvent(uid: string, evt: InvestmentAlertEvent): Promise<void> {
  const path = `users/${uid}/investmentAlertEvents/${evt.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentAlertEvents', evt.id), {
      ...evt,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// 8. PORTFOLIOS & TRANSACTIONS
export function subscribeInvestmentPortfolios(
  uid: string,
  onData: (items: InvestmentPortfolio[]) => void
) {
  const path = `users/${uid}/investmentPortfolios`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentPortfolio))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInvestmentPortfolio(uid: string, item: InvestmentPortfolio): Promise<void> {
  const path = `users/${uid}/investmentPortfolios/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentPortfolios', item.id), {
      ...item,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentPortfolio(uid: string, portfolioId: string): Promise<void> {
  const path = `users/${uid}/investmentPortfolios/${portfolioId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentPortfolios', portfolioId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeInvestmentTransactions(
  uid: string,
  onData: (items: InvestmentTransaction[]) => void
) {
  const path = `users/${uid}/investmentTransactions`;
  const q = query(collection(db, path), orderBy('tradeDate', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentTransaction))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInvestmentTransaction(uid: string, item: InvestmentTransaction): Promise<void> {
  const path = `users/${uid}/investmentTransactions/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentTransactions', item.id), {
      ...item,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentTransaction(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentTransactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentTransactions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 9. SIP PLANS
export function subscribeSipPlans(
  uid: string,
  onData: (items: InvestmentSipPlan[]) => void
) {
  const path = `users/${uid}/investmentSipPlans`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentSipPlan))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveSipPlan(uid: string, plan: InvestmentSipPlan): Promise<void> {
  const path = `users/${uid}/investmentSipPlans/${plan.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentSipPlans', plan.id), {
      ...plan,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSipPlan(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentSipPlans/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentSipPlans', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 10. FINANCIAL GOALS
export function subscribeInvestmentGoals(
  uid: string,
  onData: (items: InvestmentGoal[]) => void
) {
  const path = `users/${uid}/investmentGoals`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentGoal))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInvestmentGoal(uid: string, goal: InvestmentGoal): Promise<void> {
  const path = `users/${uid}/investmentGoals/${goal.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentGoals', goal.id), {
      ...goal,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentGoal(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentGoals/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentGoals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 11. INVESTMENT JOURNAL
export function subscribeInvestmentJournal(
  uid: string,
  onData: (items: InvestmentJournalEntry[]) => void
) {
  const path = `users/${uid}/investmentJournalEntries`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentJournalEntry))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInvestmentJournalEntry(uid: string, item: InvestmentJournalEntry): Promise<void> {
  const path = `users/${uid}/investmentJournalEntries/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentJournalEntries', item.id), {
      ...item,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentJournalEntry(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentJournalEntries/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentJournalEntries', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 12. THESIS TRACKER
export function subscribeInvestmentTheses(
  uid: string,
  onData: (items: InvestmentThesisEntry[]) => void
) {
  const path = `users/${uid}/investmentTheses`;
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentThesisEntry))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInvestmentThesis(uid: string, item: InvestmentThesisEntry): Promise<void> {
  const path = `users/${uid}/investmentTheses/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentTheses', item.id), {
      ...item,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentThesis(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentTheses/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentTheses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 13. INSIDER / BULK DISCLOSURES TRACKER LOG
export function subscribeInsiderLogs(
  uid: string,
  onData: (items: InvestmentInsiderEntry[]) => void
) {
  const path = `users/${uid}/investmentInsiderLogs`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentInsiderEntry))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveInsiderLog(uid: string, item: InvestmentInsiderEntry): Promise<void> {
  const path = `users/${uid}/investmentInsiderLogs/${item.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentInsiderLogs', item.id), {
      ...item,
      userId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInsiderLog(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/investmentInsiderLogs/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentInsiderLogs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// 14. INVESTOR ACADEMY PROGRESS
export function subscribeAcademyProgress(
  uid: string,
  onData: (progress: InvestmentAcademyProgress | null) => void
) {
  const path = `users/${uid}/investmentAcademyProgress/default`;
  return onSnapshot(
    doc(db, 'users', uid, 'investmentAcademyProgress', 'default'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as InvestmentAcademyProgress) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export async function saveAcademyProgress(
  uid: string,
  progress: InvestmentAcademyProgress
): Promise<void> {
  const path = `users/${uid}/investmentAcademyProgress/default`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentAcademyProgress', 'default'), {
      ...progress,
      id: 'default',
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// 15. AI INVESTMENT ADVISOR CONVERSATION HISTORY
export function subscribeAiChatSessions(
  uid: string,
  onData: (sessions: InvestmentAiChatSession[]) => void
) {
  const path = `users/${uid}/investmentAiChats`;
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InvestmentAiChatSession)));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveAiChatSession(
  uid: string,
  session: InvestmentAiChatSession
): Promise<void> {
  const path = `users/${uid}/investmentAiChats/${session.id}`;
  try {
    await safeSetDoc(doc(db, 'users', uid, 'investmentAiChats', session.id), {
      ...session,
      userId: uid,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteAiChatSession(uid: string, chatId: string): Promise<void> {
  const path = `users/${uid}/investmentAiChats/${chatId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investmentAiChats', chatId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}


