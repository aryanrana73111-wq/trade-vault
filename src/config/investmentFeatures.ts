import { InvestmentCategoryDef, InvestmentFeatureDef } from '@/types/investment';

export const INVESTMENT_CATEGORIES_TREE: InvestmentCategoryDef[] = [
  {
    id: 'overview',
    title: '1. Investment Overview',
    shortLabel: 'Overview',
    description: 'Centralized multi-asset market summary, watchlists, recently viewed assets, and universal search.',
    iconName: 'LayoutDashboard',
    features: [
      { id: 'inv-dashboard', number: 1, categoryId: 'overview', title: 'Investment Dashboard', shortDesc: 'Cross-market summary with top movers, trending assets & freshness timestamps', dataRequirements: 'Live/delayed batch quotes across Indian, US, Forex, Metals, Crypto & AMFI NAV feeds' },
      { id: 'global-pulse', number: 2, categoryId: 'overview', title: 'Global Market Pulse', shortDesc: 'NIFTY 50, SENSEX, S&P 500, Nasdaq, Gold, Silver, BTC, ETH, USD/INR & EUR/USD', dataRequirements: 'Connected benchmark index, commodity, FX and crypto providers' },
      { id: 'recently-viewed', number: 3, categoryId: 'overview', title: 'Recently Viewed Assets', shortDesc: 'Persistent history of assets you inspected across classes', dataRequirements: 'Firestore UID-scoped history paired with latest quotes' },
      { id: 'watchlists', number: 4, categoryId: 'overview', title: 'Personal Investment Watchlists', shortDesc: 'Multiple custom watchlists with add, remove, reorder, rename & compare', dataRequirements: 'Firestore UID-scoped watchlists' },
      { id: 'universal-search', number: 5, categoryId: 'overview', title: 'Universal Asset Search', shortDesc: 'Unified search across Indian/US equities, ETFs, mutual funds, FX, metals & crypto', dataRequirements: 'Verified catalog + live exchange ticker search' },
      { id: 'price-alerts', number: 6, categoryId: 'overview', title: 'Price Alerts & Notifications', shortDesc: 'Rule-based price above/below, % move, high/low & volatility alerts', dataRequirements: 'Firestore alert rules evaluated against live provider quotes' },
    ],
  },
  {
    id: 'indian-markets',
    title: '2. Indian Markets',
    shortLabel: 'India',
    description: 'NSE & BSE stocks, Indian indices, top gainers/losers, sector heatmaps & 52-week ranges.',
    iconName: 'IndianRupee',
    features: [
      { id: 'in-indices', number: 7, categoryId: 'indian-markets', title: 'Indian Indices Dashboard', shortDesc: 'NIFTY 50, SENSEX, NIFTY Bank, NIFTY IT, Financial, Midcap & Smallcap', dataRequirements: 'Exchange index quotes & previous close' },
      { id: 'in-stocks', number: 8, categoryId: 'indian-markets', title: 'Indian Stocks Explorer', shortDesc: 'Discover NSE/BSE Large-cap, Mid-cap & Small-cap equities', dataRequirements: 'NSE/BSE equity quotes & company metadata' },
      { id: 'in-movers', number: 9, categoryId: 'indian-markets', title: 'Indian Top Gainers & Losers', shortDesc: 'Market movers ranked by % change, cap tier & traded value', dataRequirements: 'Session quotes & volume from Indian market feed' },
      { id: 'in-active', number: 10, categoryId: 'indian-markets', title: 'Most Active Indian Stocks', shortDesc: 'Sort Indian stocks by trading volume & estimated traded value', dataRequirements: 'Volume & last price data' },
      { id: 'in-sectors', number: 11, categoryId: 'indian-markets', title: 'Indian Sector Heatmap', shortDesc: 'Banking, IT, Energy, Pharma, Auto, FMCG, Metals & Infra sector moves', dataRequirements: 'Constituent stock price changes grouped by sector' },
      { id: 'in-52w', number: 12, categoryId: 'indian-markets', title: '52-Week High & Low Explorer', shortDesc: 'Distance from 52-week high & 52-week low across Indian equities', dataRequirements: 'Validated 52-week high/low metadata' },
    ],
  },
  {
    id: 'us-markets',
    title: '3. US Markets',
    shortLabel: 'US Markets',
    description: 'NASDAQ & NYSE equities, major US indices, ETFs, 11 GICS sectors & corporate events calendar.',
    iconName: 'Globe',
    features: [
      { id: 'us-stocks', number: 13, categoryId: 'us-markets', title: 'US Stocks Explorer', shortDesc: 'Explore NASDAQ & NYSE companies with market cap & sector filters', dataRequirements: 'US equity quotes & exchange metadata' },
      { id: 'us-indices', number: 14, categoryId: 'us-markets', title: 'US Indices Dashboard', shortDesc: 'S&P 500, Nasdaq Composite, Dow Jones & Russell 2000 benchmarks', dataRequirements: 'US benchmark index feed' },
      { id: 'us-movers', number: 15, categoryId: 'us-markets', title: 'US Market Movers', shortDesc: 'US top gainers, losers, most active & large-cap movers', dataRequirements: 'US session quotes & volume' },
      { id: 'us-etfs', number: 16, categoryId: 'us-markets', title: 'US ETF Explorer', shortDesc: 'Compare SPY, QQQ, VOO, VTI, GLD, SLV & sector ETFs', dataRequirements: 'US ETF prices, expense ratios & historical returns' },
      { id: 'us-sectors', number: 17, categoryId: 'us-markets', title: 'US Sector Performance', shortDesc: 'All 11 US equity sectors tracked via SPDR Select Sector ETFs', dataRequirements: 'Sector ETF quotes & calculation window' },
      { id: 'us-earnings', number: 18, categoryId: 'us-markets', title: 'US Earnings & Events Calendar', shortDesc: 'Earnings announcements, dividends & corporate actions calendar', dataRequirements: 'FMP/Exchange corporate calendar (confirmed vs estimated)' },
    ],
  },
  {
    id: 'forex-markets',
    title: '4. Forex Markets',
    shortLabel: 'Forex',
    description: 'Global currency crosses, INR pairs, converter, currency strength basket, heatmap & ATR volatility.',
    iconName: 'ArrowLeftRight',
    features: [
      { id: 'fx-explorer', number: 19, categoryId: 'forex-markets', title: 'Forex Pair Explorer', shortDesc: 'Major, minor & INR crosses (EUR/USD, GBP/USD, USD/INR, EUR/INR)', dataRequirements: 'Interbank FX spot quotes' },
      { id: 'fx-converter', number: 20, categoryId: 'forex-markets', title: 'Cross Rates & Currency Converter', shortDesc: 'Indicative currency converter & live cross-rate matrix', dataRequirements: 'Real FX quotes with indicative rate disclaimer' },
      { id: 'fx-strength', number: 21, categoryId: 'forex-markets', title: 'Currency Strength Dashboard', shortDesc: 'Normalized strength index across USD, EUR, GBP, JPY, CHF, AUD, CAD, NZD, INR', dataRequirements: 'Documented basket of live FX pair % changes' },
      { id: 'fx-heatmap', number: 22, categoryId: 'forex-markets', title: 'Forex Heatmap', shortDesc: 'Color-coded currency pair heatmap across 1D, 1W & 1M windows', dataRequirements: 'Multi-timeframe historical FX closes' },
      { id: 'fx-charts', number: 23, categoryId: 'forex-markets', title: 'Forex Historical Charts', shortDesc: 'Candlestick & line charts from 1D to 5Y using real market history', dataRequirements: 'Historical FX OHLC bars' },
      { id: 'fx-volatility', number: 24, categoryId: 'forex-markets', title: 'Forex Volatility & Daily Range', shortDesc: 'Daily range, ADR, ATR-14 & annualized volatility per pair', dataRequirements: 'Historical daily OHLC series' },
    ],
  },
  {
    id: 'metals-commodities',
    title: '5. Metals & Commodities',
    shortLabel: 'Metals',
    description: 'Gold, Silver, Platinum, Palladium, Crude Oil, Natural Gas, Gold/Silver ratio & volatility.',
    iconName: 'Gem',
    features: [
      { id: 'met-gold-silver', number: 25, categoryId: 'metals-commodities', title: 'Gold & Silver Market Dashboard', shortDesc: 'Gold (GC=F/XAU), Silver (SI=F/XAG), ETFs & Gold/Silver ratio', dataRequirements: 'Commodity futures/spot & ETF quotes' },
      { id: 'met-plat-pall', number: 26, categoryId: 'metals-commodities', title: 'Platinum & Palladium Tracker', shortDesc: 'Industrial precious metals spot/futures quotes & 52W ranges', dataRequirements: 'COMEX/NYMEX futures quotes' },
      { id: 'met-energy', number: 27, categoryId: 'metals-commodities', title: 'Energy & Commodity Explorer', shortDesc: 'WTI Crude Oil, Brent Crude, Natural Gas & Copper', dataRequirements: 'Global commodity futures feed' },
      { id: 'met-summary', number: 28, categoryId: 'metals-commodities', title: 'Commodity Market Summary', shortDesc: 'Daily, weekly & monthly performance comparison across commodities', dataRequirements: 'Historical commodity closing series' },
      { id: 'met-compare', number: 29, categoryId: 'metals-commodities', title: 'Metal Comparison', shortDesc: 'Compare Gold, Silver, Platinum & Palladium returns, volatility & drawdown', dataRequirements: 'Synchronized historical price series' },
      { id: 'met-volatility', number: 30, categoryId: 'metals-commodities', title: 'Commodity Volatility Scanner', shortDesc: 'Rank commodities by annualized volatility, ATR-14, range & max drawdown', dataRequirements: 'Historical commodity OHLC bars' },
    ],
  },
  {
    id: 'cryptocurrency',
    title: '6. Cryptocurrency',
    shortLabel: 'Crypto',
    description: 'Bitcoin, Ethereum, Dogecoin (DOGE), Litecoin (LTC), Solana, XRP, liquidity & drawdown.',
    iconName: 'Coins',
    features: [
      { id: 'cr-majors', number: 31, categoryId: 'cryptocurrency', title: 'Major Cryptocurrency Dashboard', shortDesc: 'Bitcoin (BTC) & Ethereum (ETH) spot price, market cap, volume & supply', dataRequirements: 'Binance Spot + CoinGecko aggregated metadata' },
      { id: 'cr-altcoins', number: 32, categoryId: 'cryptocurrency', title: 'Altcoin Explorer (DOGE, LTC, SOL, XRP)', shortDesc: 'Live quotes & metrics including Dogecoin (DOGE) & Litecoin (LTC)', dataRequirements: 'Binance Spot + CoinGecko market feed' },
      { id: 'cr-movers', number: 33, categoryId: 'cryptocurrency', title: 'Crypto Gainers & Losers', shortDesc: '24h top gainers, losers & high-volume digital assets', dataRequirements: 'Binance 24hr ticker feed' },
      { id: 'cr-mcap', number: 34, categoryId: 'cryptocurrency', title: 'Crypto Market Cap Rankings', shortDesc: 'Sort coins by market cap, 24h volume, % change & volume/mcap ratio', dataRequirements: 'CoinGecko market cap + Binance volume' },
      { id: 'cr-liquidity', number: 35, categoryId: 'cryptocurrency', title: 'Crypto Liquidity & Volume Explorer', shortDesc: 'Live bid/ask spread (bps), orderbook depth proxy & exchange coverage', dataRequirements: 'Binance bookTicker spread & 24h quote volume' },
      { id: 'cr-drawdown', number: 36, categoryId: 'cryptocurrency', title: 'Crypto Performance & Drawdown', shortDesc: '1M, YTD, 1Y, 5Y returns, historical max drawdown & volatility', dataRequirements: 'Historical crypto daily/weekly OHLCV klines' },
    ],
  },
  {
    id: 'mutual-funds',
    title: '7. Mutual Funds & SIP',
    shortLabel: 'Mutual Funds',
    description: 'Official AMFI India daily NAVs, historical performance, 5Y rankings & SIP/Step-Up calculators.',
    iconName: 'PieChart',
    features: [
      { id: 'mf-explorer', number: 37, categoryId: 'mutual-funds', title: 'Indian Mutual Fund Explorer', shortDesc: 'Equity, Debt, Hybrid, Index, ELSS, Liquid, Gold & International schemes', dataRequirements: 'Official AMFI daily NAV & scheme metadata (EOD)' },
      { id: 'mf-nav-history', number: 38, categoryId: 'mutual-funds', title: 'Mutual Fund NAV & Performance', shortDesc: 'Daily EOD NAV chart & 1M, 6M, 1Y, 3Y, 5Y trailing returns', dataRequirements: 'MFAPI / AMFI historical daily NAV series' },
      { id: 'mf-compare', number: 39, categoryId: 'mutual-funds', title: 'Mutual Fund Comparison', shortDesc: 'Compare scheme CAGRs, expense ratios, categories & riskometers', dataRequirements: 'AMFI scheme history + category compatibility check' },
      { id: 'mf-5y-rank', number: 40, categoryId: 'mutual-funds', title: 'Five-Year MF Performance Rankings', shortDesc: 'Rank Direct Growth schemes with complete 5Y AMFI NAV history', dataRequirements: '5-year verified AMFI NAV series with exact date window' },
      { id: 'mf-sip-calc', number: 41, categoryId: 'mutual-funds', title: 'SIP Calculator', shortDesc: 'End-of-month compounding SIP planner with hypothetical chart & save', dataRequirements: 'Validated client/shared calculation module + Firestore' },
      { id: 'mf-stepup-calc', number: 42, categoryId: 'mutual-funds', title: 'Step-Up SIP Calculator', shortDesc: 'Annual contribution step-up SIP schedule & year-by-year breakdown', dataRequirements: 'Validated Step-Up SIP engine + Firestore scenarios' },
    ],
  },
  {
    id: 'screeners-rankings',
    title: '8. Stock Screener & Rankings',
    shortLabel: 'Screeners',
    description: 'Indian & US stock screeners, 5Y performance leaders/underperformers & volatility rankings.',
    iconName: 'SlidersHorizontal',
    features: [
      { id: 'scr-india', number: 43, categoryId: 'screeners-rankings', title: 'Indian Stock Screener', shortDesc: 'Filter Indian stocks by cap, sector, 52W range, P/E, dividend & volatility', dataRequirements: 'Live Indian quotes + analytics + saved screener configs' },
      { id: 'scr-us', number: 44, categoryId: 'screeners-rankings', title: 'US Stock Screener', shortDesc: 'Filter US stocks by cap, sector, valuation & historical volatility', dataRequirements: 'US equity quotes + analytics + saved screener configs' },
      { id: 'scr-5y-top', number: 45, categoryId: 'screeners-rankings', title: 'Five-Year High Performance Stocks', shortDesc: 'Verified 5Y historical CAGR, total return & max drawdown rankings', dataRequirements: '5Y adjusted daily close history from Yahoo Finance' },
      { id: 'scr-5y-under', number: 46, categoryId: 'screeners-rankings', title: 'Five-Year Underperformers', shortDesc: 'Stocks with weak 5Y historical return, benchmark lag & drawdown context', dataRequirements: '5Y adjusted history + benchmark relative return' },
      { id: 'scr-low-vol', number: 47, categoryId: 'screeners-rankings', title: 'Lower-Volatility Screener', shortDesc: 'Identify "Historically Lower Volatility" assets (never labeled risk-free)', dataRequirements: 'Historical annualized volatility & max drawdown' },
      { id: 'scr-high-vol', number: 48, categoryId: 'screeners-rankings', title: 'High-Volatility Investment Screener', shortDesc: 'Rank assets by volatility, ATR & drawdown with configurable thresholds', dataRequirements: 'Historical volatility, ATR & daily range' },
    ],
  },
  {
    id: 'research',
    title: '9. Investment Research',
    shortLabel: 'Research',
    description: 'Verified company profiles, statements, valuation ratios, technical charts & private thesis notes.',
    iconName: 'Microscope',
    features: [
      { id: 'res-profile', number: 49, categoryId: 'research', title: 'Company Profile & Real Logo', shortDesc: 'Legal name, exchange, sector, website, market cap & verified logo/initials', dataRequirements: 'Provider profile metadata + verified logo service' },
      { id: 'res-financials', number: 50, categoryId: 'research', title: 'Company Financial Statements', shortDesc: 'Income statement, balance sheet & cash flows with fiscal periods', dataRequirements: 'Financial Modeling Prep (when configured) or honest unavailable notice' },
      { id: 'res-valuation', number: 51, categoryId: 'research', title: 'Valuation & Financial Health', shortDesc: 'P/E, P/B, P/S, EV/EBITDA, ROE, D/E, margins & beginner explanations', dataRequirements: 'Verified fundamental metrics when supported' },
      { id: 'res-technicals', number: 52, categoryId: 'research', title: 'Technical Analysis Workspace', shortDesc: 'Real Candlestick charts, SMA 20/50/200, RSI-14, MACD, Bollinger & ATR', dataRequirements: 'Real historical OHLCV bars + Lightweight Charts' },
      { id: 'res-compare', number: 53, categoryId: 'research', title: 'Multi-Asset Comparison', shortDesc: 'Currency-normalized return, volatility & drawdown across asset classes', dataRequirements: 'Synchronized historical closes + comparison saves' },
      { id: 'res-notes', number: 54, categoryId: 'research', title: 'Research Notes & Investment Thesis', shortDesc: 'Private thesis, evidence, risks, invalidation triggers & review dates', dataRequirements: 'Firestore UID-scoped research notes' },
    ],
  },
  {
    id: 'calculators-planning',
    title: '10. Calculators & Planning',
    shortLabel: 'Planning',
    description: 'SWP, Lump-Sum, Asset Allocation, Risk Horizon Profile, CAGR scenarios & Education glossary.',
    iconName: 'Calculator',
    features: [
      { id: 'calc-swp', number: 55, categoryId: 'calculators-planning', title: 'SWP Calculator', shortDesc: 'Systematic withdrawal corpus longevity & total withdrawn simulator', dataRequirements: 'Validated SWP engine + Firestore scenario save' },
      { id: 'calc-lumpsum', number: 56, categoryId: 'calculators-planning', title: 'Lump-Sum Investment Calculator', shortDesc: 'One-time compounding calculator with growth chart', dataRequirements: 'Validated Lump-Sum engine + Firestore scenario save' },
      { id: 'calc-allocation', number: 57, categoryId: 'calculators-planning', title: 'Asset Allocation Planner', shortDesc: 'Hypothetical capital split across 8 asset classes with concentration warnings', dataRequirements: 'Interactive allocation planner (no order execution)' },
      { id: 'calc-risk-profile', number: 58, categoryId: 'calculators-planning', title: 'Investment Risk & Horizon Profile', shortDesc: 'Educational risk-tolerance & horizon questionnaire with clear disclaimers', dataRequirements: 'Educational self-assessment workflow' },
      { id: 'calc-cagr', number: 59, categoryId: 'calculators-planning', title: 'Return, CAGR & Scenario Calculator', shortDesc: 'Absolute return, CAGR, inflation-adjusted return & best/base/worst cases', dataRequirements: 'Validated CAGR & real-return math module' },
      { id: 'calc-glossary', number: 60, categoryId: 'calculators-planning', title: 'Investment Education & Glossary', shortDesc: 'Beginner explanations of 14 core terms & step-by-step How-To guides', dataRequirements: 'Curated educational knowledge base' },
    ],
  },
];

export const ALL_60_FEATURES: InvestmentFeatureDef[] = INVESTMENT_CATEGORIES_TREE.flatMap(
  (c) => c.features
);

export interface HowToGuide {
  id: string;
  title: string;
  whatItDoes: string;
  requiredData: string;
  steps: string[];
  metricInterpretation: string;
  limitations: string;
}

export const HOW_TO_USE_GUIDES: HowToGuide[] = [
  {
    id: 'indian-stocks',
    title: 'Indian Stock Analysis',
    whatItDoes: 'Inspects NSE/BSE listed equities, sector heatmaps, market cap tiers, and 52-week price ranges.',
    requiredData: 'Exchange quotes via Upstox API (when authenticated) or Yahoo Finance NSE feed (15-min delayed).',
    steps: [
      'Open Category 2 (Indian Markets) and pick Indian Stocks Explorer or Top Gainers & Losers.',
      'Filter by Large Cap, Mid Cap, Small Cap, or Sector.',
      'Click any stock card to view its 52-week range, historical chart, and add it to a Watchlist.',
    ],
    metricInterpretation: 'Percentage change compares the latest price to the previous session close. Distance from 52W High shows how far the price sits below its 1-year peak.',
    limitations: 'Delayed feeds reflect a 15-minute exchange delay during NSE market hours (09:15–15:30 IST). Cannot execute broker orders.',
  },
  {
    id: 'us-stocks',
    title: 'US Stock & ETF Analysis',
    whatItDoes: 'Explores NASDAQ/NYSE stocks, major US indices, 11 SPDR sectors, and index ETFs.',
    requiredData: 'US exchange quotes via Yahoo Finance / Twelve Data / FMP (when configured).',
    steps: [
      'Select Category 3 (US Markets) and switch between Stocks, Indices, ETFs, or 11 Sectors.',
      'Click any ticker to open its Profile, Technicals, or 5-Year Historical Performance.',
    ],
    metricInterpretation: 'US equities quote in USD ($). Compare returns within matching currency windows before comparing to Indian stocks.',
    limitations: 'Financial statements require an FMP API key; otherwise only price, volume, and technical history are shown.',
  },
  {
    id: 'forex',
    title: 'Forex Pairs & Currency Strength',
    whatItDoes: 'Monitors major currency pairs, INR crosses, indicative conversion rates, and currency strength.',
    requiredData: 'Interbank FX spot rates and historical daily OHLC bars.',
    steps: [
      'Open Category 4 (Forex Markets) to browse EUR/USD, GBP/USD, USD/JPY, USD/INR, and crosses.',
      'Use Cross Rates & Converter for quick conversions, or Currency Strength to see relative 24h momentum across 9 currencies.',
    ],
    metricInterpretation: 'Currency Strength aggregates equal-weighted daily % movements of each currency across major USD and EUR pairs.',
    limitations: 'Rates are indicative market mid-rates, not guaranteed retail bank or broker execution spreads.',
  },
  {
    id: 'metals',
    title: 'Gold, Silver & Commodities',
    whatItDoes: 'Tracks Gold, Silver, Platinum, Palladium, Crude Oil, Natural Gas, and the Gold/Silver ratio.',
    requiredData: 'COMEX/NYMEX futures quotes (GC=F, SI=F, PL=F, PA=F, CL=F) and commodity ETFs (GLD, SLV).',
    steps: [
      'Open Category 5 (Metals & Commodities).',
      'Check Gold & Silver Dashboard for the live Gold/Silver ratio and Metal Comparison for multi-year volatility vs return.',
    ],
    metricInterpretation: 'Gold/Silver Ratio = Gold Price ÷ Silver Price. A higher ratio means Gold is priced higher per ounce relative to Silver.',
    limitations: 'Futures contracts reflect active front-month pricing and may differ slightly from physical spot bullion premiums or MCX INR rates.',
  },
  {
    id: 'crypto',
    title: 'Cryptocurrency (BTC, ETH, DOGE, LTC, SOL)',
    whatItDoes: 'Streams 24/7 live spot quotes, bid/ask spreads, market cap rankings, and historical drawdowns for major coins and altcoins including DOGE and LTC.',
    requiredData: 'Binance Public Spot API (live prices & orderbook spread) + CoinGecko market cap metadata.',
    steps: [
      'Select Category 6 (Cryptocurrency) -> Major Coins or Altcoin Explorer.',
      'Inspect Liquidity & Volume Explorer to see live bid/ask spreads in basis points (bps).',
      'Open Performance & Drawdown to examine historical max drawdowns before sizing exposure.',
    ],
    metricInterpretation: 'High trading volume alone does not guarantee deep orderbooks; check bid/ask spread bps alongside volume.',
    limitations: 'Crypto trades 24/7 with extreme historical volatility (60%–85%+ drawdowns observed historically). Past rallies do not predict future returns.',
  },
  {
    id: 'mutual-funds',
    title: 'Mutual Fund Comparison & 5Y Rankings',
    whatItDoes: 'Fetches official AMFI India daily Net Asset Values (NAV) and calculates true 1M–5Y trailing CAGRs.',
    requiredData: 'AMFI India published NAVAll.txt & MFAPI historical NAV dataset (Daily EOD data).',
    steps: [
      'Open Category 7 (Mutual Funds & SIP) -> Indian Mutual Fund Explorer.',
      'Check the NAV Date badge—mutual fund NAV updates once daily at End of Day (EOD), never intraday.',
      'Use Mutual Fund Comparison to compare schemes in the same category and review riskometer labels.',
    ],
    metricInterpretation: '5Y Rankings evaluate Direct Plan · Growth schemes strictly over an explicit 5-year window using CAGR and max drawdown.',
    limitations: 'Direct vs Regular plans and Growth vs IDCW options behave differently. Top 5-year historical performers are not guaranteed to lead the next 5 years.',
  },
  {
    id: 'sip-calculators',
    title: 'SIP, Step-Up SIP & SWP Calculators',
    whatItDoes: 'Models hypothetical wealth accumulation (SIP / Step-Up SIP / Lump-Sum) or systematic withdrawals (SWP) over time.',
    requiredData: 'User inputs (monthly amount, step-up %, expected hypothetical annual return %, duration).',
    steps: [
      'Enter your monthly contribution, duration in years, and a conservative hypothetical annual return.',
      'Review Total Invested vs Estimated Value, inspect the year-by-year growth chart, and save the scenario to your account.',
    ],
    metricInterpretation: 'Uses end-of-month compounding. The expected return % is a mathematical assumption, not a promised market yield.',
    limitations: 'Actual market investments fluctuate daily and may experience prolonged negative periods or sequence-of-returns risk.',
  },
  {
    id: 'five-year-performance',
    title: 'Five-Year Performance & Volatility Analysis',
    whatItDoes: 'Ranks assets using 5 years of adjusted historical closing prices for CAGR, total return, volatility, and maximum drawdown.',
    requiredData: '5Y daily closing price series (excluding any ticker with insufficient history).',
    steps: [
      'Open Category 8 (Stock Screener & Rankings) -> Five-Year High Performance or Lower-Volatility Screener.',
      'Verify the exact start/end date range and data completeness column on every row.',
    ],
    metricInterpretation: 'Maximum Drawdown measures the largest peak-to-trough percentage drop during the 5-year period.',
    limitations: 'Subject to survivorship bias—delisted or merged companies do not appear in standard active catalogs. Historical performance is never a guarantee of future returns.',
  },
];

export const INVESTMENT_GLOSSARY_TERMS = [
  { term: 'Equity (Stock)', explanation: 'Partial ownership share in a publicly traded company. Shareholders participate in corporate profits via price appreciation and dividends, while bearing full downside risk.', example: 'Owning 10 shares of TCS gives proportional ownership in Tata Consultancy Services.' },
  { term: 'Market Capitalization', explanation: 'Total market value of a company’s outstanding shares (Share Price × Total Shares). Commonly segmented into Large Cap, Mid Cap, and Small Cap.', example: 'A company with 10 crore shares trading at ₹500 has a market cap of ₹5,000 crore.' },
  { term: 'Dividend & Dividend Yield', explanation: 'A portion of company earnings distributed to shareholders. Dividend Yield (%) = (Annual Dividend per Share ÷ Current Share Price) × 100.', example: 'A ₹20 annual dividend on a ₹1,000 stock equals a 2.0% dividend yield.' },
  { term: 'CAGR (Compound Annual Growth Rate)', explanation: 'The smoothed annualized rate at which an investment would have grown if it compounded steadily each year between start and end dates.', example: 'Doubling from ₹1,00,000 to ₹2,00,000 over 5 years equals a 14.87% CAGR.' },
  { term: 'P/E Ratio (Price-to-Earnings)', explanation: 'Share price divided by Earnings Per Share (EPS). Shows how many units of currency investors pay per unit of annual profit.', example: 'A stock at ₹300 earning ₹15/share has a P/E of 20x. A low P/E alone does not guarantee undervaluation.' },
  { term: 'Mutual Fund NAV (Net Asset Value)', explanation: 'The per-unit market value of all securities held by a mutual fund minus liabilities, divided by total units. Updated once daily at End of Day (EOD).', example: 'Investing ₹10,000 at an EOD NAV of ₹50 allocates 200 mutual fund units.' },
  { term: 'SIP (Systematic Investment Plan)', explanation: 'Investing a fixed amount at regular intervals (e.g., monthly) regardless of market price, averaging purchase cost over cycles.', example: 'Investing ₹5,000 every month buys more units when prices fall and fewer when prices rise.' },
  { term: 'SWP (Systematic Withdrawal Plan)', explanation: 'Withdrawing a fixed amount periodically from an existing mutual fund or investment corpus while remaining units stay invested.', example: 'Withdrawing ₹30,000/month from a ₹50,00,000 corpus for retirement cash flow.' },
  { term: 'Volatility (Annualized)', explanation: 'Statistical measure of how widely daily returns fluctuate around their average, annualized by multiplying daily standard deviation by √252.', example: 'Crypto typically exhibits 50%–85% annualized volatility vs 12%–18% for diversified large-cap indices.' },
  { term: 'Maximum Drawdown', explanation: 'The largest percentage decline from a historical price peak to a subsequent trough before a new high is reached.', example: 'If an asset rises to ₹1,000, drops to ₹600, then recovers, its maximum drawdown was -40%.' },
  { term: 'Liquidity & Bid-Ask Spread', explanation: 'How easily an asset can be bought or sold without moving the market price. Narrow bid-ask spreads and deep orderbooks indicate high liquidity.', example: 'BTC/USDT often trades with a 0.01% spread, whereas illiquid small-caps may have 1%–3% spreads.' },
  { term: 'Asset Allocation', explanation: 'Dividing capital across distinct asset classes (equities, fixed income, gold, cash, alternatives) aligned to horizon and risk tolerance.', example: 'Allocating 60% equities, 25% debt funds, 10% gold, and 5% cash.' },
  { term: 'Diversification', explanation: 'Spreading exposure across uncorrelated sectors, geographies, and asset classes so a single downturn does not derail the entire portfolio.', example: 'Holding US tech, Indian banking, and Gold lowers single-country concentration risk.' },
  { term: 'Risk-Adjusted Return', explanation: 'Evaluating returns relative to the volatility and drawdown endured to earn them (such as Return ÷ Volatility or Sharpe concepts).', example: 'A steady 12% CAGR with 10% drawdown may offer superior risk-adjusted outcomes over a chaotic 14% with 60% drawdown.' },
];
