import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronUp,
  History,
  MessageSquarePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { PortfolioAnalyticsComputed } from '@/lib/investmentCalculators';
import { formatRelativeAge } from '@/lib/investmentFormat';
import {
  InvestmentAiChatMessage,
  InvestmentAiChatSession,
} from '@/types/investment';

const ADVISOR_QUICK_PROMPTS = [
  'Analyze my current portfolio concentration, XIRR, and sector weight risks.',
  'Compare RELIANCE, TCS, and HDFCBANK valuation and recent price action using available data.',
  'What data is currently available or missing to run a full DCF fair value check on INFY?',
  'Explain key risk controls for a concentrated Indian equity portfolio when INDIAVIX spikes.',
];

interface InvestmentAiAdvisorViewProps {
  uid?: string;
  portfolioAnalytics: PortfolioAnalyticsComputed;
  demoMode: boolean;
  initialFocusAssetId?: string;
  sessions: InvestmentAiChatSession[];
  onSaveSession: (session: InvestmentAiChatSession) => Promise<void>;
  onDeleteSession: (chatId: string) => Promise<void>;
  variant?: 'modal' | 'embedded';
  onClose?: () => void;
}

function buildChatTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 46) return cleaned;
  return `${cleaned.slice(0, 44)}...`;
}

export const InvestmentAiAdvisorView: React.FC<InvestmentAiAdvisorViewProps> = ({
  uid,
  portfolioAnalytics,
  demoMode,
  initialFocusAssetId = 'in-reliance',
  sessions,
  onSaveSession,
  onDeleteSession,
  variant = 'embedded',
  onClose,
}) => {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [focusAssetId, setFocusAssetId] = useState<string>(initialFocusAssetId);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [draftMessages, setDraftMessages] = useState<InvestmentAiChatMessage[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Sync active session automatically on mount/update if user has persisted chats
  useEffect(() => {
    if (activeSessionId === null && sessions.length > 0 && draftMessages.length === 0) {
      setActiveSessionId(sessions[0].id);
      if (sessions[0].focusAssetId) setFocusAssetId(sessions[0].focusAssetId);
    }
  }, [sessions, activeSessionId, draftMessages.length]);

  const activeSession = useMemo(
    () => (activeSessionId ? sessions.find((s) => s.id === activeSessionId) || null : null),
    [sessions, activeSessionId]
  );

  const displayedMessages = activeSession ? activeSession.messages : draftMessages;
  const focusAsset = CATALOG_BY_ID.get(focusAssetId);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayedMessages.length, loading]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setDraftMessages([]);
    setInput('');
    setShowHistoryMobile(false);
  };

  const handleSelectSession = (sess: InvestmentAiChatSession) => {
    setActiveSessionId(sess.id);
    setDraftMessages([]);
    if (sess.focusAssetId) setFocusAssetId(sess.focusAssetId);
    setShowHistoryMobile(false);
  };

  const handleSend = async (customPrompt?: string) => {
    const q = (customPrompt ?? input).trim();
    if (!q || loading) return;

    const now = Date.now();
    const userMsg: InvestmentAiChatMessage = {
      id: `u-${now}`,
      role: 'user',
      content: q,
      timestamp: now,
    };

    const currentSessId = activeSession?.id || `chat-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const baseMessages = activeSession ? activeSession.messages : draftMessages;
    const withUserMessages = [...baseMessages, userMsg];

    const draftSession: InvestmentAiChatSession = {
      id: currentSessId,
      userId: uid || 'anon',
      title: activeSession?.title || buildChatTitle(q),
      focusAssetId,
      messages: withUserMessages,
      createdAt: activeSession?.createdAt || now,
      updatedAt: now,
    };

    setActiveSessionId(currentSessId);
    setDraftMessages(withUserMessages);
    if (!customPrompt) setInput('');
    setLoading(true);

    if (uid) {
      onSaveSession(draftSession).catch(() => {});
    }

    try {
      const portfolioSummary =
        portfolioAnalytics.holdings.length > 0
          ? {
              mode: demoMode ? 'DEMO DATA' : 'USER PORTFOLIO',
              totalInvestedCost: portfolioAnalytics.totalInvestedCost,
              totalCurrentValue: portfolioAnalytics.totalCurrentValue,
              unrealizedPnlPct: portfolioAnalytics.totalUnrealizedPnlPct,
              xirrPct: portfolioAnalytics.xirrPct,
              totalDividends: portfolioAnalytics.totalDividends,
              topHoldings: portfolioAnalytics.holdings.slice(0, 8).map((h) => ({
                symbol: h.symbol,
                weightPct: h.weightPct,
                qty: h.quantity,
                avgCost: h.avgCost,
                currentPrice: h.currentPrice,
                unrealizedPnlPct: h.unrealizedPnlPct,
              })),
              sectorWeights: portfolioAnalytics.sectorWeights,
            }
          : null;

      // Reuse exact existing backend Gemini AI endpoint
      const res = await fetch('/api/investment/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          focusAssetId,
          assetIds: portfolioAnalytics.holdings.slice(0, 8).map((h) => h.assetId),
          portfolioSummary,
          history: withUserMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'AI Advisor request failed.');
      }

      const replyMsg: InvestmentAiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: json.result?.answer || '',
        timestamp: Date.now(),
        structured: json.result,
        contextSymbols: json.contextAssetSymbols,
      };

      const finalMessages = [...withUserMessages, replyMsg];
      setDraftMessages(finalMessages);
      if (uid) {
        await onSaveSession({
          ...draftSession,
          messages: finalMessages,
          updatedAt: Date.now(),
        });
      }
    } catch (err: any) {
      const errMsg: InvestmentAiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        error: err?.message || 'Unable to contact AI Investment Advisor.',
      };
      const finalMessages = [...withUserMessages, errMsg];
      setDraftMessages(finalMessages);
      if (uid) {
        await onSaveSession({
          ...draftSession,
          messages: finalMessages,
          updatedAt: Date.now(),
        }).catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteChat = async (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation();
    if (activeSessionId === chatId) {
      setActiveSessionId(null);
      setDraftMessages([]);
    }
    if (uid) {
      await onDeleteSession(chatId);
    }
  };

  const containerClass =
    variant === 'modal'
      ? 'flex flex-col h-[88dvh] sm:h-[82vh] rounded-t-3xl sm:rounded-3xl border border-[var(--investment-glass-border)] bg-[var(--investment-glass-background-strong)] backdrop-blur-2xl shadow-2xl overflow-hidden'
      : 'flex flex-col min-h-[600px] investment-glass-card overflow-hidden';

  return (
    <div className={containerClass}>
      {/* Top Bar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--inv-border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] truncate">
              AI Investment Advisor
            </h2>
            <p className="text-[11px] font-mono text-[var(--inv-text-muted)] truncate">
              {focusAsset?.symbol || 'NIFTY 50'} · {portfolioAnalytics.holdings.length} Holdings
              {demoMode ? ' · Demo' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowHistoryMobile((v) => !v)}
            className="lg:hidden inv-btn-secondary inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            Chats ({sessions.length})
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="inv-btn-primary inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl text-xs font-bold cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            + New Chat
          </button>

          {variant === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Advisor"
              className="w-9 h-9 rounded-xl border border-[var(--inv-border)] flex items-center justify-center text-[var(--inv-text-muted)] hover:text-[var(--inv-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Saved Conversations Rail + Active Thread */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Saved Conversation History */}
        <aside
          className={`${
            showHistoryMobile ? 'block' : 'hidden'
          } lg:block w-full lg:w-64 xl:w-72 border-b lg:border-b-0 lg:border-r border-[var(--inv-border)] bg-[var(--inv-elevated)]/55 overflow-y-auto shrink-0 max-h-60 lg:max-h-none`}
        >
          <div className="p-3 space-y-2">
            <div className="px-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)]">
              Saved Conversations ({sessions.length})
            </div>

            {sessions.length === 0 ? (
              <div className="p-3 rounded-xl border border-dashed border-[var(--inv-border)] text-[11px] text-[var(--inv-text-muted)]">
                Your persisted AI advisor conversations appear here automatically.
              </div>
            ) : (
              <div className="space-y-1">
                {sessions.map((sess) => {
                  const isActive = activeSession?.id === sess.id;
                  return (
                    <div
                      key={sess.id}
                      onClick={() => handleSelectSession(sess)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleSelectSession(sess);
                      }}
                      className={`group p-2.5 rounded-xl border flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--inv-text)]'
                          : 'border-transparent hover:bg-[var(--inv-hover)] text-[var(--inv-text-secondary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{sess.title}</div>
                        <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">
                          {sess.messages.length} msgs · {formatRelativeAge(sess.updatedAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteChat(e, sess.id)}
                        aria-label={`Delete conversation ${sess.title}`}
                        className="p-1 rounded-md opacity-70 hover:opacity-100 hover:text-[var(--inv-loss)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Thread Body */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          {/* Context Asset Picker Strip */}
          <div className="px-4 py-2.5 border-b border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/35 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--inv-text-muted)] font-medium">Focus Asset:</span>
              <select
                aria-label="Focus Asset for AI Advisor"
                value={focusAssetId}
                onChange={(e) => setFocusAssetId(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-panel)] text-xs font-semibold text-[var(--inv-text)] max-w-[220px]"
              >
                {INVESTMENT_ASSET_CATALOG.slice(0, 80).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[10px] font-mono text-[var(--inv-text-muted)]">
              Educational research · Live quotes + FIFO ledger
            </span>
          </div>

          {/* Scrollable Messages */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {displayedMessages.length === 0 ? (
              <div className="py-6 space-y-5 max-w-xl mx-auto text-center">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center mx-auto">
                  <Bot className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)]">
                    Quantitative Portfolio &amp; Research Assistant
                  </h3>
                  <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">
                    Ask about your holdings concentration, XIRR, valuation multiples, fundamentals, or missing disclosure gaps. Conversations save automatically to your account.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {ADVISOR_QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSend(prompt)}
                      className="p-3 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/70 hover:border-[var(--accent-border)] text-xs text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              displayedMessages.map((msg) => <ChatBubble key={msg.id} msg={msg} />)
            )}

            {loading && (
              <div className="p-3.5 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/70 max-w-md text-xs text-[var(--inv-text-secondary)] animate-pulse">
                Analyzing live market quotes, fundamentals, and your portfolio ledger...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 sm:p-4 border-t border-[var(--inv-border)] bg-[var(--inv-panel)] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about ${focusAsset?.symbol || 'stocks'}, valuation, or portfolio risk...`}
              className="flex-1 px-3.5 min-h-[44px] rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs sm:text-sm text-[var(--inv-text)]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message to AI Advisor"
              className="inv-btn-primary min-h-[44px] px-4 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{loading ? 'Thinking...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

const ChatBubble: React.FC<{ msg: InvestmentAiChatMessage }> = ({ msg }) => {
  const [showDetails, setShowDetails] = useState(false);
  const isUser = msg.role === 'user';

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 ${
        isUser
          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] ml-auto max-w-2xl'
          : 'border-[var(--inv-border)] bg-[var(--inv-elevated)]/70 max-w-3xl'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--inv-text-muted)]">
        <span className={isUser ? 'font-bold text-[var(--accent)]' : 'font-bold text-[var(--inv-text)]'}>
          {isUser ? 'YOU' : 'AI ADVISOR'}
        </span>
        <span>{formatRelativeAge(msg.timestamp)}</span>
      </div>

      {msg.error ? (
        <div className="text-xs text-[var(--inv-loss)] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{msg.error}</span>
        </div>
      ) : msg.structured ? (
        <div className="space-y-2.5">
          <p className="text-xs sm:text-sm text-[var(--inv-text)] leading-relaxed whitespace-pre-wrap">
            {msg.structured.answer}
          </p>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {showDetails ? 'Hide Methodology & Sources' : 'Sources & Methodology'}
            {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showDetails && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2.5 border-t border-[var(--inv-border-subtle)] text-[11px]">
              <div className="space-y-1">
                <div className="font-mono uppercase text-[var(--inv-text-muted)]">
                  Sources · {msg.structured.reportingPeriod}
                </div>
                <div className="text-[var(--inv-text-secondary)]">
                  {msg.structured.dataSources.join(' · ') || 'None'}
                </div>
              </div>
              <div className="space-y-1">
                <div className="font-mono uppercase text-[var(--inv-text-muted)]">Method</div>
                <div className="text-[var(--inv-text-secondary)]">
                  {msg.structured.calculationMethod}
                </div>
              </div>
              {msg.structured.assumptions?.length > 0 && (
                <div className="space-y-1">
                  <div className="font-mono uppercase text-[var(--inv-text-muted)]">Assumptions</div>
                  <ul className="list-disc pl-4 text-[var(--inv-text-secondary)] space-y-0.5">
                    {msg.structured.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="space-y-1">
                <div className="font-mono uppercase text-[var(--inv-text-muted)]">
                  Uncertainty &amp; Missing Fields
                </div>
                <div className="text-[var(--inv-text-secondary)]">
                  {msg.structured.uncertainty}
                </div>
                {msg.structured.missingData?.length > 0 && (
                  <div className="font-mono text-amber-600 dark:text-amber-400">
                    Missing: {msg.structured.missingData.join(', ')}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs sm:text-sm text-[var(--inv-text)] leading-relaxed whitespace-pre-wrap">
          {msg.content}
        </p>
      )}
    </div>
  );
};
