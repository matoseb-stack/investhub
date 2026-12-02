import type {
  AssetClass,
  AssetHistory,
  Benchmarks,
  ClassKey,
  Currency,
  DatedValue,
  FixedIncome,
  LiveQuote,
  ManualIncome,
  Target,
  Trade,
} from "./types";
import { addDays, monthKey, todayBrt, valueAt, weekdays } from "./dates";

/**
 * Cálculos da carteira, puros (sem rede nem React), para rodar no navegador
 * e nos testes. Convenções:
 *  - quantidades e preços são ajustados por desdobramentos/bonificações para a
 *    base atual, igual aos preços e proventos do Yahoo;
 *  - valores em R$; ativos em US$ convertem pelo dólar do dia;
 *  - rentabilidade por cotas (TWR): aportes e resgates não distorcem o retorno.
 */

// ---------- Desdobramentos ----------

/** Aplica os eventos posteriores à operação: quantidade × fator, preço ÷ fator. */
export function adjustForSplits(trades: Trade[], histories: Record<string, AssetHistory | undefined>): Trade[] {
  return trades.map((t) => {
    const splits = histories[t.symbol]?.splits ?? [];
    const factor = splits.filter((s) => s.date > t.trade_date).reduce((f, s) => f * s.value, 1);
    return factor === 1 ? t : { ...t, quantity: t.quantity * factor, price: t.price / factor };
  });
}

const byDate = <T extends { trade_date: string }>(a: T, b: T) => (a.trade_date < b.trade_date ? -1 : a.trade_date > b.trade_date ? 1 : 0);

// ---------- Posições ----------

export interface Position {
  symbol: string;
  ticker: string;
  name: string;
  assetClass: AssetClass;
  currency: Currency;
  quantity: number;
  /** Preço médio na moeda do ativo (com taxas). */
  avgPrice: number;
  /** Custo da posição aberta, em R$ (dólar de cada compra). */
  costBrl: number;
  price: number;
  previousClose: number;
  changePct: number;
  valueBrl: number;
  dayChangeBrl: number;
  /** Lucro não realizado (R$), incluindo variação cambial. */
  pnlBrl: number;
  pnlPct: number;
  /** Lucro já realizado nas vendas (R$). */
  realizedBrl: number;
  hasQuote: boolean;
}

/** Preço médio, custo e lucro realizado por ativo, a partir das operações. */
export function positionsFrom(trades: Trade[], quotes: Record<string, LiveQuote | undefined>, fxNow: number): Position[] {
  const groups = new Map<string, Trade[]>();
  for (const t of [...trades].sort(byDate)) groups.set(t.symbol, [...(groups.get(t.symbol) ?? []), t]);

  const out: Position[] = [];
  for (const [symbol, list] of groups) {
    let qty = 0;
    let cost = 0; // moeda do ativo
    let costBrl = 0;
    let realizedBrl = 0;
    for (const t of list) {
      if (t.side === "buy") {
        qty += t.quantity;
        cost += t.quantity * t.price + t.fees;
        costBrl += (t.quantity * t.price + t.fees) * t.fx_rate;
      } else {
        const q = Math.min(t.quantity, qty);
        if (q <= 0) continue;
        const avg = cost / qty;
        const avgBrl = costBrl / qty;
        realizedBrl += (q * t.price - t.fees) * t.fx_rate - q * avgBrl;
        qty -= q;
        cost -= q * avg;
        costBrl -= q * avgBrl;
        if (qty < 1e-9) qty = cost = costBrl = 0;
      }
    }
    const last = list[list.length - 1];
    const quote = quotes[symbol];
    const fx = last.currency === "USD" ? fxNow : 1;
    const price = quote?.price ?? (qty ? cost / qty : 0);
    const previousClose = quote?.previousClose ?? price;
    const valueBrl = qty * price * fx;
    const pnlBrl = valueBrl - costBrl;
    out.push({
      symbol,
      ticker: last.ticker,
      name: last.name,
      assetClass: last.asset_class,
      currency: last.currency,
      quantity: qty,
      avgPrice: qty ? cost / qty : 0,
      costBrl,
      price,
      previousClose,
      changePct: quote?.changePct ?? 0,
      valueBrl,
      dayChangeBrl: qty * (price - previousClose) * fx,
      pnlBrl,
      pnlPct: costBrl ? (pnlBrl / costBrl) * 100 : 0,
      realizedBrl,
      hasQuote: Boolean(quote),
    });
  }
  return out.sort((a, b) => b.valueBrl - a.valueBrl);
}

/** Quantidade em carteira ao fim de `date` (operações até essa data). */
function quantityAt(trades: Trade[], date: string, inclusive = true): number {
  let qty = 0;
  for (const t of trades) {
    if (inclusive ? t.trade_date > date : t.trade_date >= date) continue;
    qty = t.side === "buy" ? qty + t.quantity : Math.max(0, qty - t.quantity);
  }
  return qty;
}

// ---------- Renda fixa ----------

const CDI_FALLBACK = 0.055; // % ao dia, usado só se a série do BC não vier

function lastValue(series: DatedValue[], fallback: number) {
  return series.length ? series[series.length - 1].value : fallback;
}

/**
 * Fator diário de um título para cada dia útil (`dates`). Feriados (dias úteis
 * sem CDI publicado até a última data da série) não rendem.
 */
function fixedIncomeFactors(fi: FixedIncome, dates: string[], bench: Benchmarks): number[] {
  const cdi = new Map(bench.cdi.map((p) => [p.date, p.value]));
  const selic = new Map(bench.selic.map((p) => [p.date, p.value]));
  const lastCdiDate = bench.cdi.at(-1)?.date ?? "";
  const lastCdi = lastValue(bench.cdi, CDI_FALLBACK);
  const lastSelic = lastValue(bench.selic, lastCdi);
  const ipca = new Map(bench.ipca.map((p) => [monthKey(p.date), p.value]));
  const lastIpca = lastValue(bench.ipca, 0.35);
  const bdInMonth = new Map<string, number>();
  for (const d of dates) bdInMonth.set(monthKey(d), (bdInMonth.get(monthKey(d)) ?? 0) + 1);

  return dates.map((d) => {
    if (d <= fi.start_date) return 1;
    if (fi.maturity_date && d > fi.maturity_date) return 1;
    if (fi.redeemed_at && d > fi.redeemed_at) return 1;
    const businessDay = d > lastCdiDate || cdi.has(d);
    if (!businessDay) return 1;
    switch (fi.indexer) {
      case "cdi":
        return 1 + ((cdi.get(d) ?? lastCdi) / 100) * (fi.rate / 100);
      case "selic":
        return 1 + ((selic.get(d) ?? lastSelic) / 100) * (fi.rate / 100);
      case "pre":
        return Math.pow(1 + fi.rate / 100, 1 / 252);
      case "ipca": {
        const m = ipca.get(monthKey(d)) ?? lastIpca;
        // Dias úteis do mês completo (a série pode começar no meio do mês).
        const bd = Math.max(bdInMonth.get(monthKey(d)) ?? 21, 19);
        return Math.pow(1 + fi.rate / 100, 1 / 252) * Math.pow(1 + m / 100, 1 / bd);
      }
    }
  });
}

/** Valor bruto (antes de IR) do título em cada data. Zero antes da aplicação e depois do resgate. */
export function fixedIncomeSeries(fi: FixedIncome, dates: string[], bench: Benchmarks): number[] {
  const factors = fixedIncomeFactors(fi, dates, bench);
  let value = fi.amount;
  return dates.map((d, i) => {
    value *= factors[i];
    if (d < fi.start_date) return 0;
    if (fi.redeemed_at && d >= fi.redeemed_at) return 0;
    return value;
  });
}

export interface FixedIncomePosition {
  fi: FixedIncome;
  valueBrl: number;
  pnlBrl: number;
  pnlPct: number;
  active: boolean;
}

export function fixedIncomePositions(list: FixedIncome[], bench: Benchmarks, today = todayBrt()): FixedIncomePosition[] {
  return list.map((fi) => {
    const start = fi.start_date;
    const dates = weekdays(start, today);
    const series = fixedIncomeSeries({ ...fi, redeemed_at: null }, dates.length ? dates : [start], bench);
    const gross = series.at(-1) ?? fi.amount;
    const active = !fi.redeemed_at;
    const valueBrl = active ? gross : 0;
    const finalValue = active ? gross : (fi.redeemed_amount ?? gross);
    return { fi, valueBrl, pnlBrl: finalValue - fi.amount, pnlPct: ((finalValue - fi.amount) / fi.amount) * 100, active };
  });
}

// ---------- Proventos ----------

export interface IncomeEvent {
  date: string;
  ticker: string;
  symbol?: string;
  kind: string;
  perShare?: number;
  quantity?: number;
  currency: Currency;
  amountBrl: number;
  source: "auto" | "manual";
}

/** Proventos recebidos: dividendos do Yahoo × quantidade na data-com, mais os lançados à mão. */
export function incomeEvents(
  trades: Trade[],
  histories: Record<string, AssetHistory | undefined>,
  usdbrl: DatedValue[],
  manual: ManualIncome[],
  today = todayBrt(),
): IncomeEvent[] {
  const out: IncomeEvent[] = [];
  const bySymbol = new Map<string, Trade[]>();
  for (const t of [...trades].sort(byDate)) bySymbol.set(t.symbol, [...(bySymbol.get(t.symbol) ?? []), t]);
  for (const [symbol, list] of bySymbol) {
    const h = histories[symbol];
    if (!h) continue;
    const first = list[0].trade_date;
    for (const div of h.dividends) {
      if (div.date <= first || div.date > today) continue;
      // Quem compra na data-ex não recebe: vale a posição do fim do dia anterior.
      const qty = quantityAt(list, addDays(div.date, -1));
      if (qty <= 0) continue;
      const fx = list[0].currency === "USD" ? (valueAt(usdbrl, div.date) ?? 1) : 1;
      out.push({
        date: div.date,
        ticker: list[0].ticker,
        symbol,
        kind: list[0].asset_class === "fii" ? "Rendimento" : list[0].currency === "USD" ? "Dividendo (US)" : "Dividendo/JCP",
        perShare: div.value,
        quantity: qty,
        currency: list[0].currency,
        amountBrl: div.value * qty * fx,
        source: "auto",
      });
    }
  }
  for (const m of manual) {
    out.push({ date: m.pay_date, ticker: m.ticker, kind: m.kind, currency: "BRL", amountBrl: m.amount, source: "manual" });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export interface IncomeProjection {
  ticker: string;
  symbol: string;
  /** Proventos por ação nos últimos 12 meses (moeda do ativo). */
  perShare12m: number;
  quantity: number;
  annualBrl: number;
  /** Yield sobre o preço atual e sobre o preço médio (yield on cost), em %. */
  yieldPct: number;
  yieldOnCostPct: number;
  /** Meses (1–12) em que o ativo pagou no último ano. */
  months: number[];
}

/** Estimativa dos próximos 12 meses: repete o que cada ativo pagou nos últimos 12. */
export function incomeProjection(positions: Position[], histories: Record<string, AssetHistory | undefined>, fxNow: number, today = todayBrt()): IncomeProjection[] {
  const from = addDays(today, -365);
  return positions
    .filter((p) => p.quantity > 0)
    .map((p) => {
      const divs = (histories[p.symbol]?.dividends ?? []).filter((d) => d.date > from && d.date <= today);
      const perShare12m = divs.reduce((s, d) => s + d.value, 0);
      const fx = p.currency === "USD" ? fxNow : 1;
      const annualBrl = perShare12m * p.quantity * fx;
      return {
        ticker: p.ticker,
        symbol: p.symbol,
        perShare12m,
        quantity: p.quantity,
        annualBrl,
        yieldPct: p.price ? (perShare12m / p.price) * 100 : 0,
        yieldOnCostPct: p.costBrl ? (annualBrl / p.costBrl) * 100 : 0,
        months: [...new Set(divs.map((d) => Number(d.date.slice(5, 7))))].sort((a, b) => a - b),
      };
    })
    .filter((p) => p.perShare12m > 0)
    .sort((a, b) => b.annualBrl - a.annualBrl);
}

// ---------- Rentabilidade ----------

export interface PerformancePoint {
  date: string;
  /** Patrimônio no fim do dia (R$). */
  value: number;
  /** Total aportado líquido acumulado (R$). */
  invested: number;
  /** Rentabilidade acumulada (%) da carteira e dos índices. */
  portfolio: number;
  cdi: number;
  ibov: number;
  ipca: number;
}

export interface MonthlyReturn {
  month: string; // AAAA-MM
  portfolio: number;
  cdi: number;
}

export interface Performance {
  points: PerformancePoint[];
  monthly: MonthlyReturn[];
  /** Rentabilidade total e dos últimos 12 meses (%). */
  total: number;
  last12m: number | null;
  cdiTotal: number;
  cdi12m: number | null;
}

/**
 * Rentabilidade diária por cotas: r = (V − V₋₁ − F + D) ÷ (V₋₁ + F⁺), onde F
 * é o aporte líquido do dia (compras − vendas) e D os proventos. Preços sem
 * cotação no dia repetem o último fechamento.
 */
export function performance(
  trades: Trade[],
  fixedIncome: FixedIncome[],
  histories: Record<string, AssetHistory | undefined>,
  bench: Benchmarks,
  incomes: IncomeEvent[],
  quotes: Record<string, LiveQuote | undefined>,
  fxNow: number,
  today = todayBrt(),
): Performance | null {
  const starts = [...trades.map((t) => t.trade_date), ...fixedIncome.map((f) => f.start_date)].sort();
  if (!starts.length) return null;
  const dates = weekdays(starts[0], today);
  if (dates.length < 1) return null;

  const symbols = [...new Set(trades.map((t) => t.symbol))];
  const closeSeries = new Map<string, DatedValue[]>();
  for (const s of symbols) {
    const h = histories[s];
    const series = h ? h.dates.map((date, i) => ({ date, value: h.closes[i] })) : [];
    const q = quotes[s];
    // O dia de hoje usa a cotação ao vivo.
    if (q && (!series.length || series[series.length - 1].date < today)) series.push({ date: today, value: q.price });
    else if (q && series.length) series[series.length - 1] = { date: today, value: q.price };
    closeSeries.set(s, series);
  }
  const usd = [...bench.usdbrl];
  if (!usd.length || usd[usd.length - 1].date < today) usd.push({ date: today, value: fxNow });

  const tradesBySymbol = new Map<string, Trade[]>();
  for (const t of [...trades].sort(byDate)) tradesBySymbol.set(t.symbol, [...(tradesBySymbol.get(t.symbol) ?? []), t]);
  const flowsByDate = new Map<string, number>();
  const axis = new Set(dates);
  const addFlow = (d: string, v: number) => {
    // Operações no fim de semana contam no próximo dia útil do eixo.
    let day = d;
    while (!axis.has(day) && day <= today) day = addDays(day, 1);
    flowsByDate.set(day, (flowsByDate.get(day) ?? 0) + v);
  };
  for (const t of trades) {
    const gross = t.quantity * t.price;
    addFlow(t.trade_date, (t.side === "buy" ? gross + t.fees : -(gross - t.fees)) * t.fx_rate);
  }
  for (const f of fixedIncome) {
    addFlow(f.start_date, f.amount);
    if (f.redeemed_at) addFlow(f.redeemed_at, -(f.redeemed_amount ?? 0));
  }
  const incomeByDate = new Map<string, number>();
  for (const e of incomes) incomeByDate.set(e.date, (incomeByDate.get(e.date) ?? 0) + e.amountBrl);

  const fiSeries = fixedIncome.map((f) => fixedIncomeSeries(f, dates, bench));

  const cdiMap = new Map(bench.cdi.map((p) => [p.date, p.value]));
  const lastCdiDate = bench.cdi.at(-1)?.date ?? "";
  const lastCdi = lastValue(bench.cdi, CDI_FALLBACK);
  const ipcaFactors = fixedIncomeFactors(
    { id: "", portfolio_id: "", name: "", kind: "outro", indexer: "ipca", rate: 0, start_date: dates[0], amount: 1 },
    dates,
    bench,
  );
  const ibov0 = valueAt(bench.ibov, dates[0]);

  const points: PerformancePoint[] = [];
  const daily: { date: string; r: number; cdi: number }[] = [];
  let prevValue = 0;
  let invested = 0;
  let cum = 1;
  let cdiCum = 1;
  let ipcaCum = 1;
  dates.forEach((d, i) => {
    let value = 0;
    for (const [s, list] of tradesBySymbol) {
      const qty = quantityAt(list, d);
      if (!qty) continue;
      const price = valueAt(closeSeries.get(s) ?? [], d) ?? list[0].price;
      const fx = list[0].currency === "USD" ? (valueAt(usd, d) ?? fxNow) : 1;
      value += qty * price * fx;
    }
    for (const s of fiSeries) value += s[i];
    const flow = flowsByDate.get(d) ?? 0;
    const income = incomeByDate.get(d) ?? 0;
    invested += flow;
    const base = prevValue + Math.max(flow, 0);
    const r = base > 0 ? (value - prevValue - flow + income) / base : 0;
    cum *= 1 + r;
    const cdiDay = i === 0 ? 0 : d > lastCdiDate ? lastCdi : (cdiMap.get(d) ?? 0);
    cdiCum *= 1 + cdiDay / 100;
    if (i > 0) ipcaCum *= ipcaFactors[i];
    const ibov = valueAt(bench.ibov, d);
    points.push({
      date: d,
      value,
      invested,
      portfolio: (cum - 1) * 100,
      cdi: (cdiCum - 1) * 100,
      ibov: ibov && ibov0 ? (ibov / ibov0 - 1) * 100 : 0,
      ipca: (ipcaCum - 1) * 100,
    });
    daily.push({ date: d, r, cdi: cdiDay / 100 });
    prevValue = value;
  });

  const monthly = new Map<string, { p: number; c: number }>();
  for (const x of daily) {
    const m = monthKey(x.date);
    const acc = monthly.get(m) ?? { p: 1, c: 1 };
    acc.p *= 1 + x.r;
    acc.c *= 1 + x.cdi;
    monthly.set(m, acc);
  }
  const yearAgo = addDays(today, -365);
  const window = daily.filter((x) => x.date > yearAgo);
  const has12m = dates[0] <= yearAgo;
  const prod = (xs: number[]) => (xs.reduce((a, r) => a * (1 + r), 1) - 1) * 100;

  return {
    points,
    monthly: [...monthly].map(([month, v]) => ({ month, portfolio: (v.p - 1) * 100, cdi: (v.c - 1) * 100 })),
    total: (cum - 1) * 100,
    last12m: has12m ? prod(window.map((x) => x.r)) : null,
    cdiTotal: (cdiCum - 1) * 100,
    cdi12m: has12m ? prod(window.map((x) => x.cdi)) : null,
  };
}

// ---------- Alocação e rebalanceamento ----------

export interface AllocationSlice {
  key: ClassKey;
  valueBrl: number;
  pct: number;
  targetPct: number | null;
}

export function allocationByClass(positions: Position[], fixed: FixedIncomePosition[], targets: Target[]): AllocationSlice[] {
  const totals = new Map<ClassKey, number>();
  for (const p of positions) totals.set(p.assetClass, (totals.get(p.assetClass) ?? 0) + p.valueBrl);
  const rf = fixed.reduce((s, f) => s + f.valueBrl, 0);
  if (rf) totals.set("renda_fixa", rf);
  const targetMap = new Map(targets.map((t) => [t.key as ClassKey, t.target_pct]));
  for (const k of targetMap.keys()) if (!totals.has(k)) totals.set(k, 0);
  const total = [...totals.values()].reduce((s, v) => s + v, 0);
  return [...totals]
    .map(([key, valueBrl]) => ({ key, valueBrl, pct: total ? (valueBrl / total) * 100 : 0, targetPct: targetMap.get(key) ?? null }))
    .sort((a, b) => b.valueBrl - a.valueBrl);
}

export interface RebalanceSuggestion {
  key: ClassKey;
  amountBrl: number;
}

/**
 * Divide o aporte entre as classes abaixo da meta, proporcionalmente ao que
 * falta para cada uma chegar lá (sem vender nada).
 */
export function rebalance(slices: AllocationSlice[], contribution: number): RebalanceSuggestion[] {
  const withTarget = slices.filter((s) => s.targetPct !== null);
  if (!withTarget.length || contribution <= 0) return [];
  const total = slices.reduce((s, x) => s + x.valueBrl, 0) + contribution;
  const gaps = withTarget.map((s) => ({ key: s.key, gap: Math.max(0, (total * (s.targetPct ?? 0)) / 100 - s.valueBrl) }));
  const sum = gaps.reduce((s, g) => s + g.gap, 0);
  if (sum <= 0) return [];
  // Metas somando 100% ⇒ as lacunas somam ao menos o aporte: divide na proporção.
  const scale = sum > contribution ? contribution / sum : 1;
  return gaps
    .filter((g) => g.gap > 0)
    .map((g) => ({ key: g.key, amountBrl: g.gap * scale }))
    .sort((a, b) => b.amountBrl - a.amountBrl);
}
