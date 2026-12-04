import { InvestmentModuleId, InvestmentSidebarGroupId } from '@/types/investment';

export interface InvestmentModuleMeta {
  id: InvestmentModuleId;
  number: string; // '01' .. '24' or 'GM'
  groupId: InvestmentSidebarGroupId;
  title: string;
  shortTitle: string;
  subtitle: string;
  disclosureNote: string;
}

export interface InvestmentSidebarGroup {
  id: InvestmentSidebarGroupId;
  label: string;
  modules: InvestmentModuleMeta[];
}

export const INVESTMENT_MODULES_LIST: InvestmentModuleMeta[] = [
  // 1. OVERVIEW
  {
    id: 'mod-overview',
    number: '01',
    groupId: 'overview',
    title: 'Overview',
    shortTitle: 'Overview',
    subtitle: 'Executive portfolio KPIs, benchmark relative curve, sector allocation, and live market pulse.',
    disclosureNote: 'Reflects Firestore user portfolio ledger when transactions exist, or explicitly labeled illustrative demo data.',
  },
  // 2. RESEARCH
  {
    id: 'mod-discover-stocks',
    number: '02',
    groupId: 'research',
    title: 'Discover Stocks',
    shortTitle: 'Discover Stocks',
    subtitle: 'Curated Nifty 50/100/200/500 equities, factor screens, and complete 8,100+ NSE/BSE stock master.',
    disclosureNote: 'Delayed quotes sourced from Yahoo Finance; exchange master synced from NSE/BSE active equity lists.',
  },
  {
    id: 'mod-company-research',
    number: '03',
    groupId: 'research',
    title: 'Company Research',
    shortTitle: 'Company Research',
    subtitle: 'Institutional security tearsheet: OHLCV technicals, P&L statements, ratios, shareholding & DCF.',
    disclosureNote: 'Fundamentals, statements, and shareholding sourced from exchange/provider filings; missing items labeled Not Disclosed.',
  },
  {
    id: 'mod-compare-stocks',
    number: '04',
    groupId: 'research',
    title: 'Compare Stocks',
    shortTitle: 'Compare Stocks',
    subtitle: 'Side-by-side normalized return overlay and fundamental ratio comparison across 2–5 assets.',
    disclosureNote: 'Indexed base-100 return curves computed from aligned historical daily closes.',
  },
  {
    id: 'mod-ai-screener',
    number: '05',
    groupId: 'research',
    title: 'AI Stock Screener',
    shortTitle: 'AI Screener',
    subtitle: 'Natural-language quantitative equity filter powered by Gemini structured criteria extraction.',
    disclosureNote: 'AI translates queries into transparent screening criteria; unmatched metrics are flagged honestly.',
  },
  {
    id: 'mod-peer-benchmarking',
    number: '06',
    groupId: 'research',
    title: 'Peer Benchmarking',
    shortTitle: 'Peer Benchmark',
    subtitle: 'Valuation, profitability, growth, and leverage comparison against verified same-sector peers.',
    disclosureNote: 'Sector peers matched by exchange sector classification and audited via live research snapshots.',
  },
  {
    id: 'mod-research-reports',
    number: '07',
    groupId: 'research',
    title: 'Research Reports',
    shortTitle: 'Reports & PDF',
    subtitle: 'Generate institutional monochrome company research briefs with printable A4/PDF export.',
    disclosureNote: 'Combines verified market data with optional AI executive synthesis; strict educational non-advisory disclaimer.',
  },
  // 3. PORTFOLIO
  {
    id: 'mod-my-portfolio',
    number: '08',
    groupId: 'portfolio',
    title: 'My Portfolio',
    shortTitle: 'My Portfolio',
    subtitle: 'Multi-portfolio FIFO cost ledger, XIRR/CAGR analytics, realized/unrealized P&L, and benchmark tracking.',
    disclosureNote: 'All holdings, FIFO lots, and XIRR are computed deterministically from your recorded transactions.',
  },
  {
    id: 'mod-watchlist-alerts',
    number: '09',
    groupId: 'portfolio',
    title: 'Watchlist & Alerts',
    shortTitle: 'Watchlists',
    subtitle: 'Multi-watchlist management and automated price, 52W, volume, and valuation rule monitoring.',
    disclosureNote: 'Watchlists and alert logs persist per authenticated TradeVault user in Firestore.',
  },
  {
    id: 'mod-dividend-center',
    number: '10',
    groupId: 'portfolio',
    title: 'Dividend Center',
    shortTitle: 'Dividends',
    subtitle: 'Recorded dividend income, trailing yield across holdings, and upcoming corporate schedules.',
    disclosureNote: 'Cashflows track logged DIVIDEND entries alongside current provider dividend yield disclosures.',
  },
  {
    id: 'mod-risk-center',
    number: '11',
    groupId: 'portfolio',
    title: 'Risk Center',
    shortTitle: 'Risk Center',
    subtitle: 'Concentration gauges, historical drawdown, annualized volatility, and pairwise correlation matrix.',
    disclosureNote: 'Pearson correlations and volatility are calculated from retrieved daily close series.',
  },
  {
    id: 'mod-investment-journal',
    number: '12',
    groupId: 'portfolio',
    title: 'Investment Journal',
    shortTitle: 'Journal',
    subtitle: 'Timestamped decision log capturing buy/sell rationales, behavioral notes, and mistake audits.',
    disclosureNote: 'Stored privately in your Firestore Investment Journal.',
  },
  {
    id: 'mod-thesis-tracker',
    number: '13',
    groupId: 'portfolio',
    title: 'Thesis Tracker',
    shortTitle: 'Thesis Tracker',
    subtitle: 'Structured equity thesis records tracking KPIs, valuation bounds, and invalidation triggers.',
    disclosureNote: 'Private conviction tracking across your active research universe.',
  },
  // 4. INTELLIGENCE
  {
    id: 'mod-ai-advisor',
    number: '14',
    groupId: 'intelligence',
    title: 'AI Investment Advisor',
    shortTitle: 'AI Advisor',
    subtitle: 'Institutional research copilot citing data sources, reporting periods, assumptions, and gaps.',
    disclosureNote: 'Educational financial analysis only — never executes orders or replaces SEBI/SEC registered advice.',
  },
  {
    id: 'mod-investment-strategies',
    number: '15',
    groupId: 'intelligence',
    title: 'Investment Strategies',
    shortTitle: 'Strategies',
    subtitle: 'Seven classic quantitative factor playbooks, custom rule builder, and historical backtesting.',
    disclosureNote: 'Backtest curves are computed from real historical market bars without forward-looking bias.',
  },
  {
    id: 'mod-market-intelligence',
    number: '16',
    groupId: 'intelligence',
    title: 'Market Intelligence',
    shortTitle: 'Market Intel',
    subtitle: 'Index pulse (Nifty, Sensex, VIX, S&P 500, Nasdaq), sector heatmap, breadth, and macro status.',
    disclosureNote: 'Unsubscribed feeds (FII/DII, RBI MPC) display explicit DATA UNAVAILABLE disclosures.',
  },
  {
    id: 'mod-insider-tracker',
    number: '17',
    groupId: 'intelligence',
    title: 'Insider Activity Tracker',
    shortTitle: 'Insider Tracker',
    subtitle: 'Regulatory SAST / Reg 7(2) feed disclosure status and user-curated promoter & bulk deal log.',
    disclosureNote: 'Automatic exchange Reg 7(2) live feed requires institutional subscription; private audit log persists in Firestore.',
  },
  {
    id: 'mod-fair-value-alerts',
    number: '18',
    groupId: 'intelligence',
    title: 'Stock Fair Value Alerts',
    shortTitle: 'Fair Value',
    subtitle: 'Discounted Cash Flow (DCF) intrinsic value estimator with 1-click Margin of Safety alert triggers.',
    disclosureNote: 'Intrinsic value depends strictly on explicit cash flow, WACC, and terminal growth assumptions.',
  },
  // 5. INVESTMENT TOOLS
  {
    id: 'mod-sip-investment',
    number: '19',
    groupId: 'tools',
    title: 'SIP Investment',
    shortTitle: 'SIP Tracker',
    subtitle: 'Track active systematic investment plans, log NAV installments, and measure exact SIP XIRR.',
    disclosureNote: 'Exact SIP XIRR computed via Actual/365 Newton-Raphson solver.',
  },
  {
    id: 'mod-sip-simulator',
    number: '20',
    groupId: 'tools',
    title: 'SIP Simulator',
    shortTitle: 'SIP Simulator',
    subtitle: 'Interactive SIP, Step-Up SIP, SWP, Lump-Sum, and CAGR compounding projection workbench.',
    disclosureNote: 'Illustrative mathematical projections with optional Firestore scenario saving.',
  },
  {
    id: 'mod-goal-planner',
    number: '21',
    groupId: 'tools',
    title: 'Goal Planner',
    shortTitle: 'Goal Planner',
    subtitle: 'Inflation-adjusted wealth goal modeling computing required monthly SIP and corpus gap.',
    disclosureNote: 'Persists retirement, home, education, and reserve targets to Firestore.',
  },
  {
    id: 'mod-what-if',
    number: '22',
    groupId: 'tools',
    title: 'What-If Simulator',
    shortTitle: 'What-If Stress',
    subtitle: 'Portfolio drawdown shock, rate-sensitivity, and allocation rebalancing stress-test simulator.',
    disclosureNote: 'Runs deterministic stress scenarios on your active holdings (or explicit DEMO DATA basket).',
  },
  {
    id: 'mod-portfolio-doctor',
    number: '23',
    groupId: 'tools',
    title: 'Smart Portfolio Doctor',
    shortTitle: 'Portfolio Doctor',
    subtitle: 'Quantitative health diagnostics checking concentration, sector tilt, and volatility exposure.',
    disclosureNote: 'Rule-based mathematical audit — informational metrics only, not investment advice.',
  },
  // 6. LEARNING
  {
    id: 'mod-investor-academy',
    number: '24',
    groupId: 'learning',
    title: 'Investor Academy',
    shortTitle: 'Academy',
    subtitle: 'Structured institutional curriculum with interactive quizzes and Firestore mastery tracking.',
    disclosureNote: 'Covers Valuation, Statements, Technicals, Portfolio Theory, and Behavioral Finance.',
  },
];

export const INVESTMENT_SIDEBAR_GROUPS: InvestmentSidebarGroup[] = [
  {
    id: 'overview',
    label: 'OVERVIEW',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'overview'),
  },
  {
    id: 'research',
    label: 'RESEARCH',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'research'),
  },
  {
    id: 'portfolio',
    label: 'PORTFOLIO',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'portfolio'),
  },
  {
    id: 'intelligence',
    label: 'INTELLIGENCE',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'intelligence'),
  },
  {
    id: 'tools',
    label: 'INVESTMENT TOOLS',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'tools'),
  },
  {
    id: 'learning',
    label: 'LEARNING',
    modules: INVESTMENT_MODULES_LIST.filter((m) => m.groupId === 'learning'),
  },
];

export const MODULE_BY_ID = new Map<InvestmentModuleId, InvestmentModuleMeta>(
  INVESTMENT_MODULES_LIST.map((m) => [m.id, m])
);

export interface PredefinedStrategyDef {
  id: string;
  name: string;
  factor: 'Value' | 'Growth' | 'Quality' | 'Dividend' | 'GARP' | 'Momentum' | 'Index';
  summary: string;
  rules: string[];
  sampleAssetIds: string[];
  horizon: string;
  riskProfile: 'Conservative' | 'Moderate' | 'Aggressive';
}

export const PREDEFINED_STRATEGIES: PredefinedStrategyDef[] = [
  {
    id: 'strat-value',
    name: 'Deep Intrinsic Value',
    factor: 'Value',
    summary: 'Targets cash-generative businesses trading at compressed earnings multiples with conservative balance sheets.',
    rules: ['P/E (TTM) below sector median / <= 20x', 'Debt-to-Equity <= 0.8x', 'Positive Operating Cash Flow'],
    sampleAssetIds: ['in-sbin', 'in-ntpc', 'in-coalindia', 'in-ongc', 'in-powergrid'],
    horizon: '3–5+ Years',
    riskProfile: 'Moderate',
  },
  {
    id: 'strat-growth',
    name: 'Secular Compounding Growth',
    factor: 'Growth',
    summary: 'Focuses on market leaders expanding revenue and earnings faster than nominal GDP across structural themes.',
    rules: ['Revenue CAGR > 15%', 'ROE > 18%', 'Expanding or stable operating margins'],
    sampleAssetIds: ['in-trent', 'in-bel', 'in-hal', 'us-nvda', 'us-msft'],
    horizon: '5+ Years',
    riskProfile: 'Aggressive',
  },
  {
    id: 'strat-quality',
    name: 'High-ROCE Quality Moat',
    factor: 'Quality',
    summary: 'Captures asset-light franchises earning sustainably high return on equity and low leverage.',
    rules: ['ROE >= 20% consistently', 'Debt-to-Equity <= 0.3x', 'High Free Cash Flow conversion'],
    sampleAssetIds: ['in-tcs', 'in-infy', 'in-hindunilvr', 'in-itc', 'in-asianpaint'],
    horizon: '5–10 Years',
    riskProfile: 'Conservative',
  },
  {
    id: 'strat-dividend',
    name: 'Dividend Cashflow Core',
    factor: 'Dividend',
    summary: 'Prioritizes steady cash distribution, state/utility moats, and inflation-hedged payout consistency.',
    rules: ['Dividend Yield >= 2.5%', 'Sustainable payout coverage ratio', 'Low cyclical earnings shock'],
    sampleAssetIds: ['in-coalindia', 'in-itc', 'in-powergrid', 'in-ongc', 'in-hcltech'],
    horizon: '3+ Years',
    riskProfile: 'Conservative',
  },
  {
    id: 'strat-garp',
    name: 'GARP (Growth at Reasonable Price)',
    factor: 'GARP',
    summary: 'Balances double-digit earnings growth against valuation discipline using PEG and P/B ratios.',
    rules: ['Balanced P/E relative to 3Y EPS growth', 'ROE > 15%', 'Strong institutional coverage'],
    sampleAssetIds: ['in-hdfcbank', 'in-icicibank', 'in-lt', 'in-bhartiartl', 'us-googl'],
    horizon: '3–5 Years',
    riskProfile: 'Moderate',
  },
  {
    id: 'strat-momentum',
    name: 'Trend & Earnings Momentum',
    factor: 'Momentum',
    summary: 'Identifies securities trading above medium- and long-term moving averages with rising institutional volume.',
    rules: ['Price > SMA 50 & SMA 200', 'Positive 6M / 12M relative strength vs Nifty 50', 'Controlled ATR volatility'],
    sampleAssetIds: ['in-sunpharma', 'in-mahindra', 'in-bajajauto', 'in-trent', 'us-aapl'],
    horizon: '6–18 Months',
    riskProfile: 'Aggressive',
  },
  {
    id: 'strat-index',
    name: 'Core Passive Benchmark Allocation',
    factor: 'Index',
    summary: 'Low-turnover exposure mirroring broad market capitalization weights via benchmark indices and ETFs.',
    rules: ['Zero single-stock concentration risk', 'Systematic monthly SIP rebalancing', 'Ultra-low expense drag'],
    sampleAssetIds: ['idx-nifty50', 'idx-sensex', 'idx-sp500', 'etf-spy', 'etf-qqq'],
    horizon: '7+ Years',
    riskProfile: 'Conservative',
  },
];

export interface AcademyLessonDef {
  id: string;
  number: string;
  track: 'Basics' | 'Fundamental' | 'Technical' | 'Statements' | 'DCF' | 'Portfolio' | 'Risk' | 'Case Study';
  title: string;
  readMinutes: number;
  summary: string;
  keyTakeaways: string[];
  formulaOrFramework: string;
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

export const ACADEMY_LESSONS: AcademyLessonDef[] = [
  {
    id: 'ac-01',
    number: '01',
    track: 'Basics',
    title: 'Equities, Enterprise Value & Ownership Economics',
    readMinutes: 6,
    summary: 'Understand why share price alone never reflects company size, and how Market Cap and Enterprise Value quantify true acquisition cost.',
    keyTakeaways: [
      'Market Capitalization = Share Price × Diluted Shares Outstanding.',
      'Enterprise Value = Market Cap + Total Debt − Cash & Equivalents.',
      'A stock at ₹500 can be cheaper than a stock at ₹50 depending on earnings and share count.',
    ],
    formulaOrFramework: 'EV = Market Cap + Debt − Cash',
    quiz: {
      question: 'Which metric accounts for both a company’s debt obligations and cash reserves?',
      options: ['Share Price', 'Market Capitalization', 'Enterprise Value', 'Face Value'],
      correctIndex: 2,
      explanation: 'Enterprise Value adds total debt and subtracts cash & equivalents from Market Cap to measure total firm value.',
    },
  },
  {
    id: 'ac-02',
    number: '02',
    track: 'Statements',
    title: 'Reading P&L, Balance Sheet & Cash Flow Statements',
    readMinutes: 9,
    summary: 'Connect revenue recognition on the Income Statement to working capital changes and Free Cash Flow on the Cash Flow Statement.',
    keyTakeaways: [
      'Operating Profit (EBIT) strips out financing structure and tax distortions.',
      'Net Profit can diverge from Cash Flow from Operations (CFO) due to receivables or inventory buildup.',
      'Free Cash Flow (FCF) = Cash Flow from Operations − Capital Expenditures.',
    ],
    formulaOrFramework: 'FCF = CFO − CapEx',
    quiz: {
      question: 'If Net Profit surges 40% while Cash Flow from Operations turns negative, what is the primary warning sign?',
      options: ['High dividend payout', 'Earnings quality / working capital strain', 'Low share float', 'Zero debt'],
      correctIndex: 1,
      explanation: 'Persistent divergence between accrual Net Profit and CFO signals receivables buildup or aggressive revenue recognition.',
    },
  },
  {
    id: 'ac-03',
    number: '03',
    track: 'Fundamental',
    title: 'Return on Capital: ROE vs ROCE & DuPont Decomposition',
    readMinutes: 8,
    summary: 'Separate genuine operational profitability from financial leverage using ROCE and the 3-factor DuPont identity.',
    keyTakeaways: [
      'ROE = Net Margin × Asset Turnover × Equity Multiplier (Leverage).',
      'ROCE evaluates pre-tax operating return across total Debt + Equity capital employed.',
      'High ROE driven purely by excessive leverage collapses rapidly in downturns.',
    ],
    formulaOrFramework: 'ROCE = EBIT / (Total Assets − Current Liabilities)',
    quiz: {
      question: 'Why do institutional analysts pair ROE with ROCE when evaluating capital-intensive firms?',
      options: [
        'ROCE ignores tax and captures debt-funded capital efficiency',
        'ROE requires market price while ROCE does not',
        'ROCE always equals Dividend Yield',
        'ROE excludes net income',
      ],
      correctIndex: 0,
      explanation: 'Debt can artificially inflate ROE; ROCE measures operating return on total capital employed (debt + equity).',
    },
  },
  {
    id: 'ac-04',
    number: '04',
    track: 'Fundamental',
    title: 'Valuation Multiples: P/E, P/B, EV/EBITDA & Margin Context',
    readMinutes: 7,
    summary: 'Select the right valuation multiple for banks, software, manufacturing, and cyclical industries without falling into value traps.',
    keyTakeaways: [
      'P/B + ROE works best for banks and NBFCs where balance-sheet book assets drive earnings.',
      'EV/EBITDA neutralizes depreciation and capital-structure differences across asset-heavy peers.',
      'Cyclical commodity stocks often look cheapest on P/E right at peak earnings cycles.',
    ],
    formulaOrFramework: 'Price-to-Book Fair Justification ≈ (ROE − g) / (Cost of Equity − g)',
    quiz: {
      question: 'Which valuation metric is generally preferred for comparing two telecom or steel companies with vastly different debt loads?',
      options: ['Dividend Yield', 'EV / EBITDA', 'Face Value Ratio', 'EPS alone'],
      correctIndex: 1,
      explanation: 'EV/EBITDA measures pre-interest, pre-tax operating cash earnings against total enterprise value, removing leverage bias.',
    },
  },
  {
    id: 'ac-05',
    number: '05',
    track: 'DCF',
    title: 'Discounted Cash Flow (DCF) & Margin of Safety',
    readMinutes: 10,
    summary: 'Derive intrinsic value per share by discounting projected cash flows at WACC and testing sensitivity to terminal growth.',
    keyTakeaways: [
      'Terminal Value often accounts for 60–75% of total DCF value; keep terminal growth <= long-term nominal GDP.',
      'A small 1% change in WACC or terminal growth materially shifts intrinsic valuation.',
      'Margin of Safety protects against forecasting error: (Intrinsic Value − CMP) / Intrinsic Value.',
    ],
    formulaOrFramework: 'Terminal Value = FCF_n × (1 + g) / (WACC − g)',
    quiz: {
      question: 'What happens in a Gordon Growth DCF model if Terminal Growth (g) approaches or exceeds WACC (r)?',
      options: [
        'Intrinsic value converges to zero',
        'The denominator approaches zero and valuation explodes unrealistically',
        'Debt-to-Equity turns negative',
        'XIRR stabilizes at 12%',
      ],
      correctIndex: 1,
      explanation: 'Perpetual growth cannot exceed the discount rate in economic equilibrium; r must strictly exceed g.',
    },
  },
  {
    id: 'ac-06',
    number: '06',
    track: 'Technical',
    title: 'Trend Structure, Moving Averages & Volatility Regimes',
    readMinutes: 7,
    summary: 'Interpret SMA 50/200 alignment, EMA momentum, RSI zones, and ATR-normalized position sizing objectively.',
    keyTakeaways: [
      'Moving averages are lagging trend filters — not predictive oracles.',
      'RSI above 70 in a strong uptrend can persist for weeks; divergence matters more than raw overbought levels.',
      'ATR(14) quantifies daily price noise so stop distances adapt to volatility.',
    ],
    formulaOrFramework: 'ATR-Sized Position = Max Risk Currency / (k × ATR_14)',
    quiz: {
      question: 'Why does Average True Range (ATR) matter more than a fixed percentage stop-loss across diverse stocks?',
      options: [
        'ATR accounts for each stock’s actual realized daily range and gaps',
        'ATR guarantees profitable trades',
        'ATR replaces financial statements',
        'ATR measures dividend growth',
      ],
      correctIndex: 0,
      explanation: 'High-beta and low-beta stocks exhibit different normal daily fluctuations; ATR normalizes risk to realized volatility.',
    },
  },
  {
    id: 'ac-07',
    number: '07',
    track: 'Portfolio',
    title: 'XIRR vs CAGR & Capital-Weighted Performance Measurement',
    readMinutes: 6,
    summary: 'Understand why lump-sum CAGR breaks down when adding monthly SIP cashflows, and how Actual/365 XIRR solves multi-date returns.',
    keyTakeaways: [
      'CAGR assumes one initial cashflow and one ending value with no intermediate inflows or withdrawals.',
      'XIRR solves the discount rate where the Net Present Value of all dated cashflows equals zero.',
      'FIFO lot accounting matches the oldest purchased shares first when calculating realized capital gains.',
    ],
    formulaOrFramework: 'Σ CashFlow_i / (1 + XIRR)^((t_i − t_0) / 365) = 0',
    quiz: {
      question: 'Which return metric accurately evaluates a monthly SIP portfolio with staggered dates and occasional partial withdrawals?',
      options: ['Simple Average Return', 'XIRR (Extended Internal Rate of Return)', 'Dividend Yield', 'Day Change %'],
      correctIndex: 1,
      explanation: 'XIRR weights every individual cash inflow and outflow by the exact calendar days it remained invested.',
    },
  },
  {
    id: 'ac-08',
    number: '08',
    track: 'Risk',
    title: 'Portfolio Correlation, Drawdowns & Asymmetric Loss Math',
    readMinutes: 7,
    summary: 'Examine why diversification fails when assets share correlation ~0.9 and why a 50% drawdown demands a 100% gain just to recover.',
    keyTakeaways: [
      'A -50% drawdown requires +100% return to break even; a -75% loss requires +300%.',
      'Owning 15 stocks all inside the same sector creates illusionary diversification.',
      'Blending low-correlation assets (e.g., Equities + Sovereign Bonds/Gold) lowers portfolio variance.',
    ],
    formulaOrFramework: 'Required Recovery % = Drawdown / (1 − Drawdown)',
    quiz: {
      question: 'If a concentrated portfolio declines by 40%, what gain is required to return to the original peak?',
      options: ['40.0%', '50.0%', '66.7%', '80.0%'],
      correctIndex: 2,
      explanation: '0.40 / (1 − 0.40) = 0.6667, meaning a +66.7% gain is needed to recover from a 40% drop.',
    },
  },
  {
    id: 'ac-09',
    number: '09',
    track: 'Risk',
    title: 'Shareholding Analysis, Promoter Pledges & Governance Flags',
    readMinutes: 6,
    summary: 'Monitor promoter stake changes, share pledges, auditor remarks, and institutional accumulation responsibly.',
    keyTakeaways: [
      'Rising promoter pledges increase forced-liquidation risk during broad market selloffs.',
      'Consistent FII + DII institutional ownership expansion often accompanies governance institutionalization.',
      'Always verify SEBI Reg 7(2) / exchange SAST filings directly for authoritative insider disclosures.',
    ],
    formulaOrFramework: 'Public Float % = 100% − (Promoter % + Non-Public Holdings)',
    quiz: {
      question: 'Why do long-term institutional investors treat rising promoter share pledging as a governance risk flag?',
      options: [
        'It reduces the company’s cash taxes',
        'Price declines can trigger lender margin calls and forced open-market selling',
        'It increases ROE automatically',
        'It turns equity into mutual fund units',
      ],
      correctIndex: 1,
      explanation: 'Pledged promoter equity serves as collateral; sharp drawdowns can cause lenders to dump shares on the exchange.',
    },
  },
  {
    id: 'ac-10',
    number: '10',
    track: 'Case Study',
    title: 'Case Study: Pre-Mortem Checklists & Avoiding Value Traps',
    readMinutes: 8,
    summary: 'Apply a disciplined pre-buy checklist before committing capital, defining thesis invalidation criteria in advance.',
    keyTakeaways: [
      'Separate temporary cyclical slowdown from structural technological obsolescence.',
      'Write explicit thesis invalidation triggers (e.g. ROCE < 12% for 4 quarters, leverage > 1.5x) before buying.',
      'Review past mistakes objectively inside an Investment Journal to counter confirmation bias.',
    ],
    formulaOrFramework: 'Thesis = Core Edge + Financial KPI + Valuation Guardrail + Invalidation Trigger',
    quiz: {
      question: 'What is the primary purpose of writing thesis invalidation conditions before purchasing a stock?',
      options: [
        'To predict exact tomorrow closing price',
        'To prevent emotional rationalization when fundamentals deteriorate',
        'To eliminate market volatility',
        'To guarantee dividend increases',
      ],
      correctIndex: 1,
      explanation: 'Pre-committed objective invalidation thresholds force disciplined review instead of thesis creep during drawdowns.',
    },
  },
];
