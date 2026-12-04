import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { AssetMetadata, MarketQuote, StockResearchBundle } from '../types/investment';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ADVISOR_MODEL = 'gemini-4-hydrogen';

export const AdvisorOutputSchema = z.object({
  answer: z.string(),
  dataSources: z.array(z.string()),
  reportingPeriod: z.string(),
  calculationMethod: z.string(),
  assumptions: z.array(z.string()),
  uncertainty: z.string(),
  missingData: z.array(z.string()),
});

export type AdvisorStructuredResponse = z.infer<typeof AdvisorOutputSchema>;

export const ScreenerFilterSchema = z.object({
  explanation: z.string(),
  searchQuery: z.string().optional().default(''),
  sectors: z.array(z.string()).optional().default([]),
  capTiers: z.array(z.enum(['Large Cap', 'Mid Cap', 'Small Cap'])).optional().default([]),
  indices: z.array(z.string()).optional().default([]),
  maxPe: z.number().nullable().optional().default(null),
  minPe: z.number().nullable().optional().default(null),
  minRoe: z.number().nullable().optional().default(null),
  maxDebtToEquity: z.number().nullable().optional().default(null),
  minDividendYield: z.number().nullable().optional().default(null),
  minRevenueGrowth: z.number().nullable().optional().default(null),
  sortBy: z
    .enum(['changePercent_desc', 'changePercent_asc', 'pe_asc', 'roe_desc', 'marketCap_desc', 'dividend_desc'])
    .optional()
    .default('marketCap_desc'),
  missingCriteriaNotes: z.array(z.string()).optional().default([]),
});

export type AiScreenerOutput = z.infer<typeof ScreenerFilterSchema>;

export const ResearchSummaryOutputSchema = z.object({
  executiveSummary: z.string(),
  keyStrengths: z.array(z.string()),
  keyRisks: z.array(z.string()),
  valuationPerspective: z.string(),
  dataSources: z.array(z.string()),
  reportingPeriod: z.string(),
  missingData: z.array(z.string()),
  uncertainty: z.string(),
});

export type AiResearchSummaryOutput = z.infer<typeof ResearchSummaryOutputSchema>;

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const cleaned = trimmed
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return JSON.parse(cleaned);
  }
}

export async function runAiInvestmentAdvisor(params: {
  question: string;
  portfolioSummary?: Record<string, unknown> | null;
  quotesContext?: MarketQuote[];
  researchContext?: StockResearchBundle | null;
  history?: { role: 'user' | 'assistant'; content: string }[];
}): Promise<AdvisorStructuredResponse> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY in Settings > Secrets to enable the AI Investment Advisor.');
  }

  const systemInstruction = `You are an institutional monochrome equity research & portfolio analytics assistant inside TradeVault Investment Intelligence Center.
STRICT GROUNDING RULES:
1. You must NEVER fabricate, guess, or invent live stock prices, historical returns, revenues, profits, P/E ratios, dividend payouts, or insider trades.
2. Rely ONLY on the verified context JSON attached in the prompt. If a required figure is absent or null, state "DATA UNAVAILABLE" explicitly and list it in "missingData".
3. Never issue personalized SEBI/SEC buy/sell commands. Present objective financial mathematics, risks, ratios, and educational analysis.
4. Always populate EVERY field in the required JSON schema:
   - answer: clear, concise analytical answer citing exact retrieved figures and dates
   - dataSources: list of actual data sources referenced (e.g. "Yahoo Finance Delayed", "Binance Spot WS", "User Firestore Portfolio", "NSE/BSE Master")
   - reportingPeriod: exact period/timestamp of retrieved data
   - calculationMethod: exact mathematical formulas or definitions used (e.g. FIFO cost basis, XIRR, Trailing 12M P/E, Annualized StdDev)
   - assumptions: key modeling or screening assumptions
   - uncertainty: limitations, survivorship bias, delayed quote caveats, or macro risks
   - missingData: any requested metrics not present in the context`;

  const sanitizedQuotes = (params.quotesContext || []).slice(0, 20).map((q) => ({
    id: q.id,
    symbol: q.symbol,
    name: q.name,
    exchange: q.exchange,
    sector: q.sector || null,
    capTier: q.marketCapTier || null,
    currency: q.currency,
    price: q.price,
    changePercent: q.changePercent,
    fiftyTwoWeekHigh: q.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: q.fiftyTwoWeekLow ?? null,
    marketCap: q.marketCap ?? null,
    dataStatus: q.dataStatus,
    provider: q.provider,
    timestamp: q.timestamp,
  }));

  const payloadContext = {
    serverTimestamp: new Date().toISOString(),
    userPortfolio: params.portfolioSummary || null,
    marketQuotes: sanitizedQuotes,
    companyResearch: params.researchContext
      ? {
          symbol: params.researchContext.symbol,
          name: params.researchContext.name,
          exchange: params.researchContext.exchange,
          currency: params.researchContext.currency,
          provider: params.researchContext.provider,
          fetchedAt: params.researchContext.fetchedAt,
          fundamentals: params.researchContext.fundamentals,
          growth: params.researchContext.growth,
          financials: {
            quarterly: params.researchContext.financials.quarterly.slice(0, 4),
            yearly: params.researchContext.financials.yearly.slice(0, 4),
          },
          shareholding: params.researchContext.shareholding,
        }
      : null,
  };

  const conversationNote = (params.history || [])
    .slice(-6)
    .map((h) => `${h.role.toUpperCase()}: ${h.content}`)
    .join('\n');

  const prompt = `VERIFIED DATA CONTEXT (ONLY SOURCE OF NUMERICAL TRUTH):
${JSON.stringify(payloadContext)}

RECENT CONVERSATION:
${conversationNote || 'None'}

USER QUESTION:
${params.question}

Respond ONLY as a JSON object matching:
{
  "answer": string,
  "dataSources": string[],
  "reportingPeriod": string,
  "calculationMethod": string,
  "assumptions": string[],
  "uncertainty": string,
  "missingData": string[]
}`;

  const response = await ai.models.generateContent({
    model: ADVISOR_MODEL,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      temperature: 0.15,
    },
  });

  const raw = response.text || '{}';
  const parsed = extractJsonObject(raw);
  return AdvisorOutputSchema.parse(parsed);
}

export async function runAiStockScreener(params: {
  prompt: string;
  availableSectors: string[];
}): Promise<AiScreenerOutput> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY in Settings > Secrets to use the natural language AI Stock Screener.');
  }

  const systemInstruction = `You convert natural language equity screening requests into structured filter criteria for TradeVault's Indian NSE/BSE & Global stock screener.
Available Sectors: ${params.availableSectors.join(', ')}.
Available Cap Tiers: "Large Cap", "Mid Cap", "Small Cap".
Available Indices: "NIFTY 50", "NIFTY NEXT 50", "NIFTY 100", "NIFTY 200", "NIFTY 500".
Rules:
1. Do NOT invent stock prices or companies. Only translate the user's screening intent into structured thresholds.
2. If the user asks for something not reliably covered by live screener metrics (e.g. "insider buying last 7 days"), note that gap in "missingCriteriaNotes".
3. Return strict JSON matching the schema.`;

  const userPrompt = `Convert this screening query into structured filters: "${params.prompt}"

JSON Schema:
{
  "explanation": string,
  "searchQuery": string,
  "sectors": string[],
  "capTiers": ("Large Cap" | "Mid Cap" | "Small Cap")[],
  "indices": string[],
  "maxPe": number | null,
  "minPe": number | null,
  "minRoe": number | null,
  "maxDebtToEquity": number | null,
  "minDividendYield": number | null,
  "minRevenueGrowth": number | null,
  "sortBy": "changePercent_desc" | "changePercent_asc" | "pe_asc" | "roe_desc" | "marketCap_desc" | "dividend_desc",
  "missingCriteriaNotes": string[]
}`;

  const response = await ai.models.generateContent({
    model: ADVISOR_MODEL,
    contents: userPrompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  });

  const parsed = extractJsonObject(response.text || '{}');
  return ScreenerFilterSchema.parse(parsed);
}

export async function runAiResearchSummary(params: {
  asset: AssetMetadata;
  research: StockResearchBundle;
  quote?: MarketQuote | null;
}): Promise<AiResearchSummaryOutput> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY in Settings > Secrets to generate AI Research Summaries.');
  }

  const systemInstruction = `You are an institutional equity research analyst summarizing verified financial data for educational research.
NEVER fabricate numbers. Cite ONLY numbers present in the input JSON. If statements or ratios are missing/not_disclosed, explicitly mention them in missingData. Never issue Buy/Sell/Hold price targets.`;

  const context = {
    asset: {
      symbol: params.asset.symbol,
      name: params.asset.name,
      exchange: params.asset.exchange,
      sector: params.research.about.sector || params.asset.sector,
      industry: params.research.about.industry || params.asset.industry,
      currency: params.research.currency,
    },
    quote: params.quote
      ? {
          price: params.quote.price,
          changePercent: params.quote.changePercent,
          dataStatus: params.quote.dataStatus,
          provider: params.quote.provider,
          timestamp: params.quote.timestamp,
        }
      : null,
    fundamentals: params.research.fundamentals,
    growth: params.research.growth,
    quarterly: params.research.financials.quarterly.slice(0, 4),
    yearly: params.research.financials.yearly.slice(0, 4),
    shareholding: params.research.shareholding,
  };

  const prompt = `Generate a structured institutional research summary from this verified bundle:
${JSON.stringify(context)}

Return ONLY JSON:
{
  "executiveSummary": string,
  "keyStrengths": string[],
  "keyRisks": string[],
  "valuationPerspective": string,
  "dataSources": string[],
  "reportingPeriod": string,
  "missingData": string[],
  "uncertainty": string
}`;

  const response = await ai.models.generateContent({
    model: ADVISOR_MODEL,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      temperature: 0.15,
    },
  });

  const parsed = extractJsonObject(response.text || '{}');
  return ResearchSummaryOutputSchema.parse(parsed);
}
