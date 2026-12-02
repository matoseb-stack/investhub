import "server-only";
import type { AssetClass, AssetHistory, Currency, DatedValue, LiveQuote, SearchResult } from "../types";

/**
 * Yahoo Finance para a carteira: busca de ticker (qualquer ativo da B3, EUA
 * ou cripto), cotação atual e histórico diário com proventos e desdobramentos.
 */
const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; InvestHub/1.0)", Accept: "application/json" };

/** Símbolo aceito nas rotas: "PETR4.SA", "AAPL", "BTC-USD", "^BVSP", "BRL=X". */
export const SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;

async function yahooJson<T>(path: string, revalidate: number): Promise<T> {
  let lastError: unknown;
  for (const host of HOSTS) {
    try {
      const res = await fetch(`${host}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(10_000), next: { revalidate } });
      if (res.status === 404) throw new NotFound();
      if (!res.ok) throw new Error(`Yahoo respondeu ${res.status}`);
      return (await res.json()) as T;
    } catch (error) {
      if (error instanceof NotFound) throw error;
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Falha ao consultar o Yahoo Finance");
}

export class NotFound extends Error {
  constructor() {
    super("Ativo não encontrado");
  }
}

interface RawMeta {
  currency?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketTime?: number;
  gmtoffset?: number;
  longName?: string;
  shortName?: string;
  instrumentType?: string;
}

interface RawChartResult {
  meta: RawMeta;
  timestamp?: number[];
  indicators?: { quote?: Array<{ close?: (number | null)[] }> };
  events?: {
    dividends?: Record<string, { amount: number; date: number }>;
    splits?: Record<string, { date: number; numerator: number; denominator: number }>;
  };
}

interface RawChart {
  chart?: { result?: RawChartResult[] | null; error?: { code?: string; description?: string } | null };
}

async function chart(symbol: string, query: string, revalidate: number): Promise<RawChartResult> {
  const json = await yahooJson<RawChart>(`/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`, revalidate);
  const result = json.chart?.result?.[0];
  if (!result?.meta?.regularMarketPrice) throw new NotFound();
  return result;
}

const currencyOf = (c?: string): Currency => (c === "USD" ? "USD" : "BRL");

export async function fetchQuote(symbol: string): Promise<LiveQuote> {
  const r = await chart(symbol, "range=1d&interval=1d", 60);
  const price = r.meta.regularMarketPrice!;
  const previousClose = r.meta.chartPreviousClose ?? r.meta.previousClose ?? price;
  return {
    symbol,
    price,
    previousClose,
    changePct: previousClose ? (price / previousClose - 1) * 100 : 0,
    currency: currencyOf(r.meta.currency),
    name: r.meta.longName ?? r.meta.shortName,
    time: r.meta.regularMarketTime ? r.meta.regularMarketTime * 1000 : undefined,
  };
}

/** Faixa do Yahoo que cobre a data inicial (URL estável = cache eficiente). */
export function rangeFor(from: string, now = Date.now()): string {
  const years = (now - Date.parse(`${from}T00:00:00Z`)) / (365.25 * 86_400_000);
  if (years <= 0.9) return "1y";
  if (years <= 1.9) return "2y";
  if (years <= 4.9) return "5y";
  if (years <= 9.9) return "10y";
  return "max";
}

const isoAt = (t: number, offset: number) => new Date((t + offset) * 1000).toISOString().slice(0, 10);

export async function fetchHistory(symbol: string, from: string): Promise<AssetHistory> {
  const r = await chart(symbol, `range=${rangeFor(from)}&interval=1d&events=div%7Csplit`, 21_600);
  const offset = r.meta.gmtoffset ?? 0;
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const dates: string[] = [];
  const values: number[] = [];
  (r.timestamp ?? []).forEach((t, i) => {
    const c = closes[i];
    if (typeof c !== "number" || !Number.isFinite(c)) return;
    const d = isoAt(t, offset);
    if (dates.at(-1) === d) values[values.length - 1] = c;
    else {
      dates.push(d);
      values.push(c);
    }
  });
  const dividends: DatedValue[] = Object.values(r.events?.dividends ?? {})
    .map((d) => ({ date: isoAt(d.date, offset), value: d.amount }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const splits: DatedValue[] = Object.values(r.events?.splits ?? {})
    .filter((s) => s.denominator > 0 && s.numerator > 0)
    .map((s) => ({ date: isoAt(s.date, offset), value: s.numerator / s.denominator }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return { symbol, currency: currencyOf(r.meta.currency), dates, closes: values, dividends, splits };
}

/** Série de fechamentos (índices e câmbio). */
export async function fetchCloses(symbol: string, from: string): Promise<DatedValue[]> {
  const h = await fetchHistory(symbol, from);
  return h.dates.map((date, i) => ({ date, value: h.closes[i] })).filter((p) => p.date >= from);
}

// ---------- Busca ----------

interface RawSearch {
  quotes?: Array<{ symbol: string; quoteType?: string; exchange?: string; shortname?: string; longname?: string }>;
}

const US_EXCHANGES = new Set(["NYQ", "NMS", "NGM", "NCM", "ASE", "PCX", "BTS", "NYS", "NAS"]);
const B3_TICKER = /^[A-Z]{4}\d{1,2}$/;

/** Classe na B3 pelo ticker e pelo nome (FII, ETF, BDR ou ação/unit). */
export function classifyB3(ticker: string, name: string, quoteType?: string): AssetClass {
  const n = name.toUpperCase();
  if (/(32|33|34|35|39)$/.test(ticker)) return "bdr";
  if (quoteType === "ETF" || /ÍNDICE|INDICE|\bETF\b|ISHARES?\b/.test(n)) return "etf";
  if (/\bFII\b|IMOBILI|FIAGRO|\bFDO\b|FUNDO DE INVESTIMENTO/.test(n)) return "fii";
  return "acao";
}

function toResult(q: NonNullable<RawSearch["quotes"]>[number]): SearchResult | null {
  const name = q.longname || q.shortname || q.symbol;
  if (q.exchange === "SAO" && q.symbol.endsWith(".SA")) {
    const ticker = q.symbol.slice(0, -3);
    if (!B3_TICKER.test(ticker)) return null; // fracionário (F) e afins
    return { symbol: q.symbol, ticker, name, asset_class: classifyB3(ticker, `${q.shortname ?? ""} ${q.longname ?? ""}`, q.quoteType), currency: "BRL", exchange: "B3" };
  }
  if (q.quoteType === "CRYPTOCURRENCY" && q.symbol.endsWith("-USD")) {
    return { symbol: q.symbol, ticker: q.symbol.slice(0, -4), name: name.replace(/ USD$/, ""), asset_class: "cripto", currency: "USD", exchange: "Cripto" };
  }
  if (US_EXCHANGES.has(q.exchange ?? "") && (q.quoteType === "EQUITY" || q.quoteType === "ETF")) {
    return { symbol: q.symbol, ticker: q.symbol, name, asset_class: q.quoteType === "ETF" ? "us_etf" : "us_stock", currency: "USD", exchange: "EUA" };
  }
  return null;
}

export async function searchAssets(query: string): Promise<SearchResult[]> {
  const q = query.trim().toUpperCase();
  const json = await yahooJson<RawSearch>(
    `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&lang=pt-BR&region=BR`,
    86_400,
  );
  const results = (json.quotes ?? []).map(toResult).filter((r): r is SearchResult => r !== null);
  // Tickers da B3 fora da busca do Yahoo: o ticker digitado por inteiro ou,
  // para a raiz de 4 letras ("PETR"), as classes mais comuns (3, 4 e 11).
  const candidates = B3_TICKER.test(q) ? [q] : /^[A-Z]{4}$/.test(q) ? [`${q}3`, `${q}4`, `${q}11`] : [];
  const missing = candidates.filter((t) => !results.some((r) => r.ticker === t));
  const found = await Promise.all(
    missing.map(async (t): Promise<SearchResult | null> => {
      try {
        const quote = await fetchQuote(`${t}.SA`);
        return { symbol: `${t}.SA`, ticker: t, name: quote.name ?? t, asset_class: classifyB3(t, quote.name ?? ""), currency: "BRL", exchange: "B3" };
      } catch {
        return null; // não existe
      }
    }),
  );
  results.push(...found.filter((r): r is SearchResult => r !== null));
  // Ticker exato (ou da B3 começando pelo texto: "VALE" → VALE3), depois os que
  // começam pelo texto, depois o resto; em cada grupo, B3, cripto e EUA.
  const rank = (r: SearchResult) => {
    const b3 = r.exchange === "B3";
    const tier = r.ticker === q || (b3 && r.ticker.startsWith(q)) ? 0 : r.ticker.startsWith(q) ? 10 : 20;
    return tier + (b3 ? 0 : r.asset_class === "cripto" ? 1 : 2);
  };
  return results
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => r)
    .slice(0, 8);
}
