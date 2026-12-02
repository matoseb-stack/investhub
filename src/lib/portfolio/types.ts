/**
 * Modelo da carteira. Datas no formato "AAAA-MM-DD"; valores em R$ salvo
 * quando indicado. Ativos de bolsa e cripto usam o símbolo do Yahoo
 * ("PETR4.SA", "AAPL", "BTC-USD") e o ticker de exibição ("PETR4", "BTC").
 */

export type AssetClass = "acao" | "fii" | "etf" | "bdr" | "us_stock" | "us_etf" | "cripto";
export type ClassKey = AssetClass | "renda_fixa";
export type Currency = "BRL" | "USD";

export const CLASS_LABEL: Record<ClassKey, string> = {
  acao: "Ações",
  fii: "FIIs",
  etf: "ETFs (B3)",
  bdr: "BDRs",
  us_stock: "Ações EUA",
  us_etf: "ETFs EUA",
  cripto: "Cripto",
  renda_fixa: "Renda fixa",
};

/** Série (1–8) de cada classe na paleta categórica, em ordem fixa = CLASS_ORDER. */
export const CLASS_SERIES: Record<ClassKey, number> = {
  acao: 1,
  fii: 2,
  etf: 3,
  bdr: 4,
  us_stock: 5,
  us_etf: 6,
  cripto: 7,
  renda_fixa: 8,
};

export const CLASS_ORDER: ClassKey[] = ["acao", "fii", "etf", "bdr", "us_stock", "us_etf", "cripto", "renda_fixa"];

export interface Portfolio {
  id: string;
  name: string;
  created_at?: string;
}

export interface Trade {
  id: string;
  portfolio_id: string;
  /** Símbolo no Yahoo, ex.: "PETR4.SA". */
  symbol: string;
  /** Ticker de exibição, ex.: "PETR4". */
  ticker: string;
  name: string;
  asset_class: AssetClass;
  side: "buy" | "sell";
  trade_date: string;
  quantity: number;
  /** Preço unitário na moeda do ativo. */
  price: number;
  /** Taxas e corretagem na moeda do ativo. */
  fees: number;
  currency: Currency;
  /** R$ por US$ na data da operação (1 para ativos em reais). */
  fx_rate: number;
  notes?: string | null;
}

export type FixedIncomeKind = "tesouro" | "cdb" | "lci" | "lca" | "lc" | "debenture" | "cri" | "cra" | "poupanca" | "outro";
export type Indexer = "cdi" | "selic" | "pre" | "ipca";

export const KIND_LABEL: Record<FixedIncomeKind, string> = {
  tesouro: "Tesouro Direto",
  cdb: "CDB",
  lci: "LCI",
  lca: "LCA",
  lc: "LC",
  debenture: "Debênture",
  cri: "CRI",
  cra: "CRA",
  poupanca: "Poupança",
  outro: "Outro",
};

export const INDEXER_LABEL: Record<Indexer, string> = {
  cdi: "% do CDI",
  selic: "% da Selic",
  pre: "Prefixado (% a.a.)",
  ipca: "IPCA + (% a.a.)",
};

export interface FixedIncome {
  id: string;
  portfolio_id: string;
  name: string;
  kind: FixedIncomeKind;
  indexer: Indexer;
  /** % do CDI/Selic (ex.: 110) ou taxa ao ano (ex.: 12,5 no pré; 6,2 no IPCA+). */
  rate: number;
  start_date: string;
  maturity_date?: string | null;
  /** Valor aplicado, em R$. */
  amount: number;
  /** Resgate total: data e valor recebido (R$). */
  redeemed_at?: string | null;
  redeemed_amount?: number | null;
  notes?: string | null;
}

export type IncomeKind = "dividendo" | "jcp" | "rendimento" | "juros" | "outro";

export const INCOME_LABEL: Record<IncomeKind, string> = {
  dividendo: "Dividendo",
  jcp: "JCP",
  rendimento: "Rendimento",
  juros: "Juros",
  outro: "Outro",
};

/** Provento lançado à mão (o painel já calcula sozinho os da bolsa). */
export interface ManualIncome {
  id: string;
  portfolio_id: string;
  ticker: string;
  kind: IncomeKind;
  pay_date: string;
  /** Valor total recebido, em R$. */
  amount: number;
  notes?: string | null;
}

export interface Target {
  portfolio_id: string;
  /** Classe de ativo (ClassKey). */
  key: string;
  target_pct: number;
}

export interface PortfolioData {
  trades: Trade[];
  fixedIncome: FixedIncome[];
  incomes: ManualIncome[];
  targets: Target[];
}

// ---------- Dados de mercado ----------

export interface LiveQuote {
  symbol: string;
  price: number;
  previousClose: number;
  changePct: number;
  currency: Currency;
  name?: string;
  time?: number;
}

export interface DatedValue {
  date: string;
  value: number;
}

export interface AssetHistory {
  symbol: string;
  currency: Currency;
  dates: string[];
  closes: number[];
  /** Por ação, na base atual (já ajustado por desdobramentos), na data-com/ex. */
  dividends: DatedValue[];
  /** Fator do evento (2 = desdobramento 1:2; 1,1 = bonificação de 10%). */
  splits: DatedValue[];
}

export interface Benchmarks {
  /** CDI diário (% ao dia), só dias úteis. */
  cdi: DatedValue[];
  /** Selic diária (% ao dia). */
  selic: DatedValue[];
  /** IPCA mensal (% ao mês), date = "AAAA-MM-01". */
  ipca: DatedValue[];
  ibov: DatedValue[];
  usdbrl: DatedValue[];
}

export interface SearchResult {
  symbol: string;
  ticker: string;
  name: string;
  asset_class: AssetClass;
  currency: Currency;
  exchange: string;
}
