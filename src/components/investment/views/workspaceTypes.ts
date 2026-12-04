import {
  AssetMetadata,
  InvestmentAlertEvent,
  InvestmentAlertRule,
  InvestmentCalculatorScenario,
  InvestmentCategoryId,
  InvestmentRecentlyViewed,
  InvestmentResearchNote,
  InvestmentSavedComparison,
  InvestmentSavedScreener,
  InvestmentWatchlist,
  MarketQuote,
} from '@/types/investment';

export interface InvestmentWorkspaceProps {
  featureId: string;
  quotesMap: Map<string, MarketQuote>;
  loadingQuotes: boolean;
  onRefreshQuotes: (ids?: string[]) => void;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  onNavigateFeature: (categoryId: InvestmentCategoryId, featureId: string, focusedAssetId?: string) => void;
  focusedAssetId: string;
  setFocusedAssetId: (assetId: string) => void;

  // Watchlists
  watchlists: InvestmentWatchlist[];
  isWatchlisted: (assetId: string) => boolean;
  onQuickToggleWatchlist: (assetId: string) => void;
  onCreateWatchlist: (name: string) => Promise<void>;
  onRenameWatchlist: (id: string, name: string) => Promise<void>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onUpdateWatchlistAssets: (id: string, assetIds: string[]) => Promise<void>;

  // Recently Viewed
  recentlyViewed: InvestmentRecentlyViewed[];
  onClearRecentlyViewed: () => Promise<void>;

  // Alerts
  alertRules: InvestmentAlertRule[];
  alertEvents: InvestmentAlertEvent[];
  onSaveAlertRule: (
    rule: Omit<InvestmentAlertRule, 'id' | 'userId' | 'createdAt' | 'lastEvaluatedAt' | 'triggeredCount'>
  ) => Promise<void>;
  onToggleAlertRule: (id: string, active: boolean) => Promise<void>;
  onDeleteAlertRule: (id: string) => Promise<void>;
  onEvaluateAlerts: () => Promise<number>;

  // Compare selection
  compareAssetIds: string[];
  onToggleCompare: (assetId: string) => void;

  // Saved Screeners, Comparisons, Notes, Calculator Scenarios
  savedScreeners: InvestmentSavedScreener[];
  onSaveScreener: (item: Omit<InvestmentSavedScreener, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  onDeleteScreener: (id: string) => Promise<void>;

  savedComparisons: InvestmentSavedComparison[];
  onSaveComparison: (item: Omit<InvestmentSavedComparison, 'id' | 'userId' | 'createdAt'>) => Promise<void>;

  researchNotes: InvestmentResearchNote[];
  onSaveResearchNote: (note: Omit<InvestmentResearchNote, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  onDeleteResearchNote: (id: string) => Promise<void>;

  savedScenarios: InvestmentCalculatorScenario[];
  onSaveCalculatorScenario: (item: Omit<InvestmentCalculatorScenario, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  onDeleteCalculatorScenario: (id: string) => Promise<void>;

  onOpenHowTo: () => void;
}
