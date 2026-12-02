"use client";

import { useMemo } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import {
  adjustForSplits,
  allocationByClass,
  fixedIncomePositions,
  incomeEvents,
  incomeProjection,
  performance,
  positionsFrom,
} from "@/lib/portfolio/calc";
import { addDays, todayBrt } from "@/lib/portfolio/dates";
import type { Benchmarks } from "@/lib/portfolio/types";

const NO_BENCH: Benchmarks = { cdi: [], selic: [], ipca: [], ibov: [], usdbrl: [] };

/** Tudo o que as telas da carteira mostram, derivado dos lançamentos e das cotações. */
export function usePortfolioView() {
  const data = usePortfolio((s) => s.data);
  const market = usePortfolio((s) => s.market);

  return useMemo(() => {
    const today = todayBrt();
    const bench = market.bench ?? NO_BENCH;
    const fx = market.fx ?? bench.usdbrl.at(-1)?.value ?? 5;
    const trades = adjustForSplits(data.trades, market.histories);
    const allPositions = positionsFrom(trades, market.quotes, fx);
    const positions = allPositions.filter((p) => p.quantity > 0);
    const fixed = fixedIncomePositions(data.fixedIncome, bench, today);
    const activeFixed = fixed.filter((f) => f.active);
    const incomes = incomeEvents(trades, market.histories, bench.usdbrl, data.incomes, today);
    const projection = incomeProjection(positions, market.histories, fx, today);
    const perf = performance(trades, data.fixedIncome, market.histories, bench, incomes, market.quotes, fx, today);
    const allocation = allocationByClass(positions, activeFixed, data.targets);

    const equity = positions.reduce((s, p) => s + p.valueBrl, 0);
    const rf = activeFixed.reduce((s, f) => s + f.valueBrl, 0);
    const total = equity + rf;
    const cost = positions.reduce((s, p) => s + p.costBrl, 0) + activeFixed.reduce((s, f) => s + f.fi.amount, 0);
    const realized =
      allPositions.reduce((s, p) => s + p.realizedBrl, 0) + fixed.filter((f) => !f.active).reduce((s, f) => s + f.pnlBrl, 0);
    const yearAgo = addDays(today, -365);
    const income12m = incomes.filter((e) => e.date > yearAgo).reduce((s, e) => s + e.amountBrl, 0);
    const incomeTotal = incomes.reduce((s, e) => s + e.amountBrl, 0);
    const dayChange = positions.reduce((s, p) => s + p.dayChangeBrl, 0);
    const dayBase = total - dayChange;

    return {
      today,
      fx,
      trades,
      positions,
      fixed,
      incomes,
      projection,
      perf,
      allocation,
      totals: {
        total,
        cost,
        unrealized: total - cost,
        unrealizedPct: cost ? ((total - cost) / cost) * 100 : 0,
        realized,
        income12m,
        incomeTotal,
        dayChange,
        dayChangePct: dayBase ? (dayChange / dayBase) * 100 : 0,
      },
      empty: !data.trades.length && !data.fixedIncome.length && !data.incomes.length,
      missingQuotes: positions.filter((p) => !p.hasQuote).map((p) => p.ticker),
    };
  }, [data, market]);
}

export type PortfolioView = ReturnType<typeof usePortfolioView>;
